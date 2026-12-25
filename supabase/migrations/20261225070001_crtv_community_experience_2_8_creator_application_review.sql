create or replace function public.crtv_admin_review_creator_application(p_application_id uuid,p_decision text,p_admin_notes text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.crtv_creator_applications%rowtype; p public.crtv_creator_profiles%rowtype; base_slug text; final_slug text; suffix integer:=1;
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') not in ('network_admin','network_owner') then raise exception 'Not authorized' using errcode='42501'; end if;
 if p_decision not in ('approved','declined','under_review') then raise exception 'Invalid decision' using errcode='22023'; end if;
 select * into a from public.crtv_creator_applications where id=p_application_id for update;
 if not found then raise exception 'Application not found' using errcode='P0002'; end if;
 update public.crtv_creator_applications set status=p_decision,admin_notes=left(coalesce(p_admin_notes,''),2000),reviewed_by=auth.uid(),reviewed_at=now() where id=p_application_id;
 if p_decision='approved' then
  select * into p from public.crtv_creator_profiles where owner_user_id=a.user_id limit 1;
  if not found then
   base_slug:=trim(both '-' from regexp_replace(lower(a.creator_name),'[^a-z0-9]+','-','g'));
   if length(base_slug)<2 then base_slug:='creator-'||substr(a.user_id::text,1,8); end if;
   base_slug:=left(base_slug,70); final_slug:=base_slug;
   while exists(select 1 from public.crtv_creator_profiles where slug=final_slug) loop
    suffix:=suffix+1; final_slug:=left(base_slug,70-length(suffix::text)-1)||'-'||suffix::text;
   end loop;
   insert into public.crtv_creator_profiles(owner_user_id,slug,display_name,bio,website_url,youtube_channel_url,approval_status,is_published,approved_at)
   values(a.user_id,final_slug,a.creator_name,a.bio,a.portfolio_url,a.youtube_channel_url,'approved',true,now())
   returning * into p;
  else
   update public.crtv_creator_profiles set approval_status='approved',is_published=true,approved_at=coalesce(approved_at,now()),display_name=a.creator_name,bio=a.bio,youtube_channel_url=coalesce(a.youtube_channel_url,youtube_channel_url),website_url=coalesce(a.portfolio_url,website_url) where id=p.id returning * into p;
  end if;
  return jsonb_build_object('status','approved','creator_profile_id',p.id,'slug',p.slug);
 end if;
 return jsonb_build_object('status',p_decision);
end $$;
revoke all on function public.crtv_admin_review_creator_application(uuid,text,text) from public,anon;
grant execute on function public.crtv_admin_review_creator_application(uuid,text,text) to authenticated;
