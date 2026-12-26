-- CrowRules TV: replace the SECURITY DEFINER award-results view with
-- a non-identifying aggregate table and a SECURITY INVOKER compatibility view.
-- Apply only in an isolated validation database before any production rollout.
begin;

-- The award tables pre-date the repository's checked-in migration history.
-- Fail closed rather than creating a partial replacement against an unknown schema.
do $$
begin
  if to_regclass('public.crtv_award_votes') is null
     or to_regclass('public.crtv_award_seasons') is null
     or to_regclass('public.crtv_award_categories') is null
     or to_regclass('public.crtv_award_nominees') is null then
    raise exception 'Required CrowRules TV award tables are missing; refusing partial award-results migration';
  end if;
  if (select c.relkind from pg_class c where c.oid = to_regclass('public.crtv_public_award_results')) is distinct from 'v' then
    raise exception 'Expected public.crtv_public_award_results to be the existing view; refusing to replace an unknown relation';
  end if;
end
$$;

-- Block vote writes during the initial snapshot and trigger installation so
-- no ballot can land between the backfill and the trigger becoming active.
lock table public.crtv_award_votes in share row exclusive mode;

create table public.crtv_award_result_totals (
  season_id uuid not null,
  category_id uuid not null,
  nominee_id uuid not null,
  vote_count bigint not null check (vote_count >= 0),
  constraint crtv_award_result_totals_key
    primary key (season_id, category_id, nominee_id)
);

comment on table public.crtv_award_result_totals is
  'Non-identifying CrowRules TV award vote aggregates. Contains no voter, ballot, or timestamp fields.';

alter table public.crtv_award_result_totals enable row level security;
revoke all on table public.crtv_award_result_totals from public, anon, authenticated;
grant select on table public.crtv_award_result_totals to anon, authenticated;

-- The existing public season policy includes voting_closed but not archived.
-- Add only the archived-season read needed for archived results; do not alter
-- any existing season policy or the private vote-table policies.
drop policy if exists "Public reads archived award seasons" on public.crtv_award_seasons;
create policy "Public reads archived award seasons"
  on public.crtv_award_seasons
  for select
  to anon, authenticated
  using (status = 'archived');

drop policy if exists "Public reads closed award result totals" on public.crtv_award_result_totals;
create policy "Public reads closed award result totals"
  on public.crtv_award_result_totals
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.crtv_award_seasons s
      where s.id = crtv_award_result_totals.season_id
        and s.status in ('voting_closed', 'archived')
    )
  );

-- Keep this SECURITY DEFINER routine private and trigger-only. All object names
-- are schema-qualified and the search_path is empty. UPSERT row locking makes
-- concurrent increments safe; decrement locks/removes the last-count row.
create or replace function private.crtv_sync_award_result_totals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.crtv_award_result_totals as current_total
      (season_id, category_id, nominee_id, vote_count)
    values (new.season_id, new.category_id, new.nominee_id, 1)
    on conflict (season_id, category_id, nominee_id)
    do update set vote_count = current_total.vote_count + 1;
    return new;
  elsif tg_op = 'DELETE' then
    delete from public.crtv_award_result_totals t
    where t.season_id = old.season_id
      and t.category_id = old.category_id
      and t.nominee_id = old.nominee_id
      and t.vote_count = 1;

    if not found then
      update public.crtv_award_result_totals t
        set vote_count = t.vote_count - 1
      where t.season_id = old.season_id
        and t.category_id = old.category_id
        and t.nominee_id = old.nominee_id
        and t.vote_count > 1;

      if not found then
        raise exception 'Award result aggregate missing while removing vote for season %, category %, nominee %',
          old.season_id, old.category_id, old.nominee_id;
      end if;
    end if;
    return old;
  else
    if (old.season_id, old.category_id, old.nominee_id)
       is distinct from
       (new.season_id, new.category_id, new.nominee_id) then
      -- Lock both existing aggregate keys in a stable order before moving
      -- the count. Opposite-direction concurrent moves then take locks in
      -- the same order instead of deadlocking on A->B versus B->A.
      perform 1
      from public.crtv_award_result_totals t
      where (t.season_id, t.category_id, t.nominee_id)
              in ((old.season_id, old.category_id, old.nominee_id),
                  (new.season_id, new.category_id, new.nominee_id))
      order by t.season_id, t.category_id, t.nominee_id
      for update;

      delete from public.crtv_award_result_totals t
      where t.season_id = old.season_id
        and t.category_id = old.category_id
        and t.nominee_id = old.nominee_id
        and t.vote_count = 1;

      if not found then
        update public.crtv_award_result_totals t
          set vote_count = t.vote_count - 1
        where t.season_id = old.season_id
          and t.category_id = old.category_id
          and t.nominee_id = old.nominee_id
          and t.vote_count > 1;

        if not found then
          raise exception 'Award result aggregate missing while moving vote from season %, category %, nominee %',
            old.season_id, old.category_id, old.nominee_id;
        end if;
      end if;

      insert into public.crtv_award_result_totals as current_total
        (season_id, category_id, nominee_id, vote_count)
      values (new.season_id, new.category_id, new.nominee_id, 1)
      on conflict (season_id, category_id, nominee_id)
      do update set vote_count = current_total.vote_count + 1;
    end if;
    return new;
  end if;
end
$$;
revoke all on function private.crtv_sync_award_result_totals() from public, anon, authenticated;

-- A season can be deleted with cascading vote deletes. Remove any remaining
-- aggregate rows after those cascades have completed.
create or replace function private.crtv_cleanup_award_result_totals_for_season()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.crtv_award_result_totals t where t.season_id = old.id;
  return old;
end
$$;

revoke all on function private.crtv_cleanup_award_result_totals_for_season() from public, anon, authenticated;

-- Backfill every season, not just currently closed seasons. This ensures
-- votes cast before migration are already counted if a season closes later.
-- RLS below is the only mechanism that controls when results become visible.
insert into public.crtv_award_result_totals
  (season_id, category_id, nominee_id, vote_count)
select v.season_id, v.category_id, v.nominee_id, count(*)::bigint
from public.crtv_award_votes v
group by v.season_id, v.category_id, v.nominee_id;

create trigger crtv_award_votes_sync_result_totals
after insert or update or delete
on public.crtv_award_votes
for each row execute function private.crtv_sync_award_result_totals();

drop trigger if exists crtv_award_seasons_cleanup_result_totals on public.crtv_award_seasons;
create trigger crtv_award_seasons_cleanup_result_totals
after delete on public.crtv_award_seasons
for each row execute function private.crtv_cleanup_award_result_totals_for_season();

-- Preserve the existing API relation and column names for current clients,
-- but make it a SECURITY INVOKER view over the aggregate-only table.
drop view public.crtv_public_award_results;
create view public.crtv_public_award_results
with (security_invoker = true)
as
select season_id, category_id, nominee_id, vote_count
from public.crtv_award_result_totals;

revoke all on table public.crtv_public_award_results from public, anon, authenticated;
grant select on table public.crtv_public_award_results to anon, authenticated;

comment on view public.crtv_public_award_results is
  'SECURITY INVOKER compatibility endpoint backed only by non-identifying aggregates. Results are visible only for voting_closed and archived seasons.';

commit;
