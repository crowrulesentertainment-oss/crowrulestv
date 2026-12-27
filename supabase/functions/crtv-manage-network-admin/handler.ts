export type AuthUser = { id: string; app_metadata?: Record<string, unknown> };
type ClientFactory = (...args: any[]) => any;
type EnvReader = { get(name: string): string | undefined };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

export function createNetworkAdminHandler(createClient: ClientFactory, env: EnvReader) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

    const url = env.get("SUPABASE_URL");
    const anonKey = env.get("SUPABASE_ANON_KEY");
    const serviceKey = env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return json({ error: "Server configuration is incomplete." }, 500);

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return json({ error: "Authentication required." }, 401);
    const callerClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData, error: callerError } = await callerClient.auth.getUser();
    if (callerError || !callerData.user) return json({ error: "Authentication could not be verified." }, 401);

    const caller = callerData.user as AuthUser;
    if (caller.app_metadata?.role !== "network_owner") {
      return json({ error: "Only the Network Owner can manage network administrator appointments." }, 403);
    }

    let body: { action?: string; target_user_id?: string };
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "A JSON object is required." }, 400);
      body = parsed;
    } catch { return json({ error: "A valid JSON request is required." }, 400); }

    const action = body.action;
    const targetId = String(body.target_user_id || "").trim();
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!["grant_admin", "revoke_admin"].includes(action || "") || !uuidPattern.test(targetId)) {
      return json({ error: "Choose a valid action and user UUID." }, 400);
    }
    if (targetId === caller.id) return json({ error: "You cannot remove or change your own owner account through this workflow." }, 400);

    const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: targetData, error: targetError } = await service.auth.admin.getUserById(targetId);
    if (targetError || !targetData.user) {
      await service.from("crtv_network_governance_audit").insert({
        actor_user_id: caller.id, target_user_id: null, action, outcome: "failed",
        details: { reason: "target_user_not_found", attempted_target_user_id: targetId },
      });
      return json({ error: "The target account could not be found." }, 404);
    }

    const target = targetData.user;
    const currentRole = target.app_metadata?.role || null;
    if (currentRole && !["network_admin", "network_owner"].includes(String(currentRole))) {
      await service.from("crtv_network_governance_audit").insert({
        actor_user_id: caller.id, target_user_id: target.id, action, outcome: "denied",
        details: { reason: "existing_app_metadata_role_not_overwritten", existing_role: currentRole },
      });
      return json({ error: "This account already has a different trusted app_metadata role. It was left unchanged to avoid affecting another CrowRules division." }, 409);
    }
    if (currentRole === "network_owner") {
      await service.from("crtv_network_governance_audit").insert({
        actor_user_id: caller.id, target_user_id: target.id, action, outcome: "denied",
        details: { reason: "owner_role_is_not_managed_by_admin_appointment" },
      });
      return json({ error: "Owner accounts cannot be changed through administrator appointment. Ownership transfer requires a separate recovery-safe workflow." }, 409);
    }

    const nextMetadata = { ...(target.app_metadata || {}) };
    if (action === "grant_admin") nextMetadata.role = "network_admin";
    else if (currentRole === "network_admin") {
      // GoTrue merges app_metadata updates; an omitted key is not a reliable deletion.
      // Explicit null clears the trusted role while preserving unrelated metadata.
      nextMetadata.role = null;
    }
    const { data: updated, error: updateError } = await service.auth.admin.updateUserById(target.id, { app_metadata: nextMetadata });
    if (updateError || !updated.user) {
      await service.from("crtv_network_governance_audit").insert({
        actor_user_id: caller.id, target_user_id: target.id, action, outcome: "failed",
        details: { reason: "auth_admin_update_failed" },
      });
      return json({ error: "The administrator role update failed." }, 500);
    }
    const { error: auditError } = await service.from("crtv_network_governance_audit").insert({
      actor_user_id: caller.id, target_user_id: target.id, action, outcome: "success",
      details: { previous_role: currentRole, next_role: updated.user.app_metadata?.role || null },
    });
    if (auditError) return json({ error: "The role was updated, but the governance audit write failed. Stop further changes and investigate immediately." }, 500);
    return json({
      ok: true, target_user_id: target.id, role: updated.user.app_metadata?.role || null,
      message: action === "grant_admin" ? "Network administrator access granted." : "Network administrator access revoked.",
    });
  };
}
