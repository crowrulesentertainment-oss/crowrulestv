/* Public browser configuration only.
   Uses the Supabase publishable key (safe for browser use with RLS).
   NEVER put a service_role or secret key in this file. */
window.CR_SUPABASE_CONFIG = {
  url: "https://cevylpnoexugwgygvtgu.supabase.co",
  anonKey: "sb_publishable_AdfM5y6RqvF3tbvEVzDZSg_JuGTQLD-"
};

// One browser client per page context. All CrowRules TV scripts reuse this instance.
window.crtvGetSupabaseClient = function(){
  if(window.crtvSupabaseClient)return window.crtvSupabaseClient;
  const cfg=window.CR_SUPABASE_CONFIG||{};
  if(!window.supabase?.createClient||!cfg.url||!cfg.anonKey)return null;
  window.crtvSupabaseClient=window.crtvMembershipClient||window.supabase.createClient(cfg.url,cfg.anonKey);
  window.crtvMembershipClient=window.crtvSupabaseClient;
  return window.crtvSupabaseClient;
};