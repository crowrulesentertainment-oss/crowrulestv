import {assertEquals} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {createViewerSessionHandler} from "./handler.ts";
Deno.test("rejects non-allowlisted origins and methods",async()=>{
 const handler=createViewerSessionHandler(()=>({rpc:async()=>({data:true,error:null})}),{get:()=>undefined});
 const response=await handler(new Request("https://local/functions/v1/crtv-viewer-session",{method:"POST",headers:{Origin:"https://evil.example","Content-Type":"application/json"},body:JSON.stringify({action:"start",channel_id:"test"})}));
 assertEquals(response.status,403);
});
Deno.test("issues an opaque credential and never sends its hash to the caller",async()=>{
 let args:Record<string,unknown>={};
 const handler=createViewerSessionHandler((_u,_k)=>({rpc:async(_name,a)=>{args=a;return {data:true,error:null};}}),{get:(k)=>k==="SUPABASE_URL"?"http://localhost":k==="SUPABASE_SERVICE_ROLE_KEY"?"service":undefined});
 const response=await handler(new Request("https://local/functions/v1/crtv-viewer-session",{method:"POST",headers:{Origin:"https://crowrulesentertainment-oss.github.io","Content-Type":"application/json"},body:JSON.stringify({action:"start",channel_id:"tacoma-nights"})}));
 const data=await response.json();
 assertEquals(response.status,201);
 assertEquals(typeof data.credential,"string");
 assertEquals(data.credential.length>=40,true);
 assertEquals("p_token_hash" in args,true);
 assertEquals("credential" in args,false);
 assertEquals(args.p_token_hash===data.credential,false);
});
Deno.test("heartbeat requires a session credential",async()=>{
 let called=false;
 const handler=createViewerSessionHandler(()=>({rpc:async()=>{called=true;return {data:true,error:null};}}),{get:(k)=>k==="SUPABASE_URL"?"http://localhost":k==="SUPABASE_SERVICE_ROLE_KEY"?"service":undefined});
 const response=await handler(new Request("https://local/functions/v1/crtv-viewer-session",{method:"POST",headers:{Origin:"https://crowrulesentertainment-oss.github.io","Content-Type":"application/json"},body:JSON.stringify({action:"heartbeat",channel_id:"tacoma-nights",session_id:crypto.randomUUID()})}));
 assertEquals(response.status,403); assertEquals(called,false);
});
