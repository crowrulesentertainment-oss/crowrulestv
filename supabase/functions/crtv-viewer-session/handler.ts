const ALLOWED_DEFAULT = ["https://crowrulesentertainment-oss.github.io"];
const json = (body: unknown, status=200, origin="") => new Response(JSON.stringify(body), {
  status, headers: {"Content-Type":"application/json","Cache-Control":"no-store",
    "Access-Control-Allow-Origin":origin,"Vary":"Origin"}
});
const hex = (bytes: Uint8Array) => [...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
const uuid = () => crypto.randomUUID();
const token = () => {
  const bytes=new Uint8Array(32); crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
};
const sha256 = async (value:string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));
type Env = {get(name:string):string|undefined};
type Client = {rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown,error:unknown}>};
type Factory = (url:string,key:string,options?:unknown)=>Client;

export function createViewerSessionHandler(createClient:Factory, env:Env) {
  return async (req:Request):Promise<Response> => {
    const origins=(env.get("CRTV_ALLOWED_ORIGINS")||ALLOWED_DEFAULT.join(",")).split(",").map(x=>x.trim()).filter(Boolean);
    const origin=req.headers.get("Origin")||"";
    const corsOrigin=origins.includes(origin)?origin:"";
    if(req.method==="OPTIONS") return new Response(null,{status:204,headers:{
      "Access-Control-Allow-Origin":corsOrigin,"Access-Control-Allow-Headers":"authorization, apikey, content-type",
      "Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"600","Vary":"Origin"}});
    if(req.method!=="POST"||!corsOrigin) return json({error:"Request not permitted."},403,corsOrigin);
    if(!(req.headers.get("content-type")||"").toLowerCase().startsWith("application/json"))
      return json({error:"JSON required."},415,corsOrigin);
    const length=Number(req.headers.get("content-length")||0);
    if(length>2048) return json({error:"Request too large."},413,corsOrigin);
    const url=env.get("SUPABASE_URL"),key=env.get("SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!key) return json({error:"Service unavailable."},503,corsOrigin);
    let body:Record<string,unknown>;
    try { const raw=await req.text(); if(raw.length>2048) return json({error:"Request too large."},413,corsOrigin);
      body=JSON.parse(raw); if(!body||typeof body!=="object"||Array.isArray(body)) throw new Error(); }
    catch { return json({error:"Invalid request."},400,corsOrigin); }
    const action=body.action;
    const channelId=typeof body.channel_id==="string"?body.channel_id.trim():"";
    if(!["start","heartbeat","close"].includes(String(action))||! /^[a-z0-9][a-z0-9-]{0,79}$/.test(channelId))
      return json({error:"Invalid request."},400,corsOrigin);
    const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    if(action==="start") {
      const bearer=token(),sessionId=uuid(),hash=await sha256(bearer);
      const {data,error}=await db.rpc("crtv_viewer_start_session",{p_session_id:sessionId,p_channel_id:channelId,p_token_hash:hash});
      if(error||data!==true) return json({error:"Unable to start viewing session."},400,corsOrigin);
      return json({session_id:sessionId,channel_id:channelId,credential:bearer},201,corsOrigin);
    }
    const sessionId=typeof body.session_id==="string"?body.session_id:"";
    const bearer=typeof body.credential==="string"?body.credential:"";
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)||bearer.length<40||bearer.length>100)
      return json({error:"Session not authorized."},403,corsOrigin);
    const hash=await sha256(bearer);
    const rpc=action==="heartbeat"?"crtv_viewer_heartbeat":"crtv_viewer_close_session";
    const {data,error}=await db.rpc(rpc,{p_session_id:sessionId,p_channel_id:channelId,p_token_hash:hash});
    if(error||data!==true) return json({error:"Session not authorized."},403,corsOrigin);
    return json({ok:true},200,corsOrigin);
  };
}
