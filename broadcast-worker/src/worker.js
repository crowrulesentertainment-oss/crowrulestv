import { createClient } from "@supabase/supabase-js";
import { S3Client, PutObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { preflightSchedules } from "./preflight.js";
import { fallbackRecoveryAction } from "./recovery.js";

const required = ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","R2_ACCOUNT_ID","R2_ACCESS_KEY_ID","R2_SECRET_ACCESS_KEY","R2_BUCKET","R2_PUBLIC_BASE_URL"];
for (const name of required) if (!process.env[name]) throw new Error(`Missing required environment variable: ${name}`);

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY }
});
const workerId = process.env.RENDER_INSTANCE_ID || `crtv-${os.hostname()}-${crypto.randomUUID().slice(0,8)}`;
const version = "3.4.0";
const root = process.env.PLAYOUT_DIR || "/tmp/crtv-playout";
const pollMs = Number(process.env.POLL_INTERVAL_MS || 10000);
const states = new Map();
const uploadedSegments = new Map();
const readinessCache = new Map();
const channelFailures = new Map();
let lastPreflightFingerprint = "";
let lastPreflightAt = 0;
let stopping = false;

const log = (level, message, details={}) => console[level === "error" ? "error" : "log"](JSON.stringify({at:new Date().toISOString(),level,message,...details}));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const safe = value => String(value).replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,80);
const publicUrl = channelId => `${process.env.R2_PUBLIC_BASE_URL.replace(/\/$/,"")}/channels/${channelId}/index.m3u8`;

function youtubeKey(channelId) {
  const envName = `YOUTUBE_STREAM_KEY_${channelId.toUpperCase().replace(/[^A-Z0-9]/g,"_")}`;
  return process.env[envName] || "";
}
function sourceUrl(item) {
  if (item.source_type === "direct_media" || item.source_type === "live_input") {
    if (!/^https:\/\//i.test(item.source_id)) throw new Error("Source must be an authorized HTTPS media or live-input URL.");
    return item.source_id;
  }
  throw new Error(`Source type ${item.source_type} is not a supported ingest source. Use an authorized direct_media URL or live_input URL; YouTube IDs/playlists are not downloadable playout inputs.`);
}

async function reportOutput(channelId, outputType, status, message) {
  const fingerprint = status + "|" + message;
  const cacheKey = channelId + "|" + outputType;
  if (readinessCache.get(cacheKey) === fingerprint) return;
  const { error } = await supabase.from("crtv_output_readiness").upsert({
    channel_id: channelId, output_type: outputType, readiness_status: status,
    diagnostic_message: message, checked_at: new Date().toISOString(),
    updated_at: new Date().toISOString(), updated_by: null
  }, { onConflict: "channel_id,output_type" });
  if (error) throw error;
  readinessCache.set(cacheKey, fingerprint);
}
async function reportChannelReadiness(channel, state, playlistCount) {
  const key = youtubeKey(channel.id);
  const youtubeAlive = !!state && !!state.rtmp && state.rtmp.exitCode === null;
  const hlsAlive = !!state && !!state.hls && state.hls.exitCode === null;
  const manifest = !!state && await fs.access(path.join(state.dir, "index.m3u8")).then(() => true).catch(() => false);
  const r2Ready = !!state && !state.r2Error && !!state.lastR2Probe;
  await reportOutput(channel.id, "youtube_live",
    !key ? "awaiting_credentials" : youtubeAlive ? "starting" : "offline",
    !key ? "Missing server secret YOUTUBE_STREAM_KEY_" + channel.id.toUpperCase().replace(/[^A-Z0-9]/g, "_") + ". Configure it privately in the worker environment."
      : youtubeAlive ? "FFmpeg RTMP process is running. YouTube ingest acceptance is not independently confirmed by this process check."
      : "YouTube RTMP process is not running. Check the channel schedule, source URL, worker logs, and stream key.");
  await reportOutput(channel.id, "website_hls",
    hlsAlive && manifest ? "live" : "offline",
    hlsAlive && manifest ? "FFmpeg HLS process is running and the local manifest is present."
      : "HLS output is not ready. Check the active playout item, FFmpeg process, and manifest generation.");
  await reportOutput(channel.id, "cloudflare_r2",
    r2Ready ? "live" : state?.r2Error ? "error" : "offline",
    r2Ready ? "Public HLS manifest and media segment passed the latest R2 probe."
      : state?.r2Error || "R2 output has not passed a public manifest and media-segment probe.");
  await reportOutput(channel.id, "youtube_playlist",
    playlistCount > 0 ? "ready_to_start" : "not_configured",
    playlistCount > 0 ? playlistCount + " YouTube playlist(s) assigned. The public CrowRules TV player can embed these playlists; YouTube playlist embeds are browser playback and are not converted into RTMP/HLS by this worker."
      : "No YouTube playlists are assigned to this channel. Add playlist IDs in Mission Control.");
}

async function record(channelId, patch, event) {
  const { error } = await supabase.from("crtv_broadcast_state").upsert({
    channel_id:channelId, worker_id:workerId, worker_version:version, heartbeat_at:new Date().toISOString(),
    updated_at:new Date().toISOString(), ...patch
  }, { onConflict:"channel_id" });
  if (error) throw error;
  if (event) await supabase.from("crtv_broadcast_events").insert({
    channel_id:channelId,event_type:event.type,severity:event.severity || "info",message:event.message,details:event.details || {}
  });
}
function ffmpegArgs(input, output, hls=false, loop=false) {
  const segmentPrefix=path.basename(output);
  const args=["-hide_banner","-loglevel","warning","-re",...(loop?["-stream_loop","-1"]:[]),"-i",input,"-map","0:v:0?","-map","0:a:0?","-c:v","libx264","-preset",process.env.X264_PRESET || "veryfast","-tune","zerolatency","-pix_fmt","yuv420p","-g","120","-keyint_min","120","-sc_threshold","0","-c:a","aac","-b:a","128k","-ar","48000","-f",hls?"hls":"flv"];
  if (hls) args.push("-hls_time","6","-hls_list_size","10","-hls_flags","delete_segments+append_list+independent_segments","-hls_segment_filename",path.join(output,`${segmentPrefix}_%06d.ts`),path.join(output,"index.m3u8"));
  else args.push(output);
  return args;
}
function startFfmpeg(input, output, hls=false, loop=false) {
  const args=ffmpegArgs(input,output,hls,loop);
  const child=spawn("ffmpeg",args,{stdio:["ignore","ignore","pipe"]});
  child.on("error",error=>log("error","ffmpeg spawn failed",{error:error.message,output:hls?"hls":"youtube"}));
  child.stderr.on("data",b=>{const tail=b.toString().trim().slice(-500);if(tail)log("warn","ffmpeg",{output:hls?"hls":"youtube",tail});});
  return child;
}
async function uploadFile(file,key,contentType,cacheControl) {
  const body=await fs.readFile(file);
  await s3.send(new PutObjectCommand({Bucket:process.env.R2_BUCKET,Key:key,Body:body,ContentType:contentType,CacheControl:cacheControl}));
}
async function publishHls(channelId, dir) {
  const names=(await fs.readdir(dir)).filter(n=>n.endsWith(".ts")).sort();
  const uploaded=uploadedSegments.get(dir)||new Set();
  for (const name of names) {
    if (uploaded.has(name)) continue;
    await uploadFile(path.join(dir,name),`channels/${channelId}/${name}`,"video/mp2t","public, max-age=31536000, immutable");
    uploaded.add(name);
  }
  uploadedSegments.set(dir,uploaded);
  const manifest=path.join(dir,"index.m3u8");
  try { await fs.access(manifest); } catch { return false; }
  await uploadFile(manifest,`channels/${channelId}/index.m3u8`,"application/vnd.apple.mpegurl","public, max-age=2, s-maxage=2");
  return true;
}
async function probeHls(channelId) {
  const response=await fetch(publicUrl(channelId),{method:"GET",headers:{Range:"bytes=0-8191"},signal:AbortSignal.timeout(5000),cache:"no-store"});
  if (!response.ok) throw new Error(`R2 HLS manifest probe failed: HTTP ${response.status}`);
  const manifest=(await response.text()).slice(0,8192);
  if (!manifest.includes("#EXTM3U")) throw new Error("R2 HLS manifest is not a valid playlist.");
  const segment=manifest.split("\n").map(x=>x.trim()).find(x=>x.endsWith(".ts"));
  if (!segment) throw new Error("R2 HLS playlist has no media segment yet.");
  const segmentUrl=new URL(segment,publicUrl(channelId)).toString();
  const segmentResponse=await fetch(segmentUrl,{method:"HEAD",signal:AbortSignal.timeout(5000),cache:"no-store"});
  if (!segmentResponse.ok) throw new Error(`R2 HLS segment probe failed: HTTP ${segmentResponse.status}`);
  return {manifest:"reachable",segment:"reachable"};
}
async function stopProcess(proc) {
  if (!proc || proc.exitCode !== null) return;
  proc.kill("SIGTERM");
  await Promise.race([new Promise(resolve=>proc.once("exit",resolve)),sleep(8000)]);
  if (proc.exitCode === null) proc.kill("SIGKILL");
}
async function clearChannel(channelId) {
  const state=states.get(channelId);
  if (!state) return;
  state.active=false;
  await stopProcess(state.hls);
  await stopProcess(state.rtmp);
  if (state.publisher) clearInterval(state.publisher);
  states.delete(channelId);
  uploadedSegments.delete(state.dir);
}
function waitForSpawn(child, label, timeoutMs=12000) {
  return new Promise((resolve,reject)=>{
    if (child.pid) return resolve();
    const timer=setTimeout(()=>finish(new Error(label+" did not start within "+timeoutMs+"ms")),timeoutMs);
    const onSpawn=()=>finish();
    const onError=error=>finish(new Error(label+" failed to spawn: "+error.message));
    const onExit=(code,signal)=>finish(new Error(label+" exited before startup (code="+code+", signal="+signal+")"));
    function finish(error) {
      clearTimeout(timer);
      child.off("spawn",onSpawn);child.off("error",onError);child.off("exit",onExit);
      error?reject(error):resolve();
    }
    child.once("spawn",onSpawn);child.once("error",onError);child.once("exit",onExit);
  });
}

async function launch(channel, item, isFallback=false) {
  const channelId=channel.id;
  await clearChannel(channelId);
  const input=sourceUrl(item);
  const key=youtubeKey(channelId);
  if (!key) throw new Error(`Missing authorized YouTube Live key: YOUTUBE_STREAM_KEY_${channelId.toUpperCase().replace(/[^A-Z0-9]/g,"_")}`);
  const dir=path.join(root,`${safe(channelId)}-${Date.now()}`);
  await fs.rm(dir,{recursive:true,force:true});
  await fs.mkdir(dir,{recursive:true});
  const loop=item.source_type==="direct_media";
  const hls=startFfmpeg(input,dir,true,loop);
  const rtmp=startFfmpeg(input,`rtmp://a.rtmp.youtube.com/live2/${key}`,false,loop);
  const current={itemId:item.id,title:item.title,sourceType:item.source_type,isLiveInput:item.source_type==="live_input",hls,rtmp,dir,active:true,isFallback};
  states.set(channelId,current);
  try { await Promise.all([waitForSpawn(hls,"HLS FFmpeg"),waitForSpawn(rtmp,"YouTube FFmpeg")]); }
  catch(error) { await clearChannel(channelId); throw error; }
  const onExit=(name)=>code=>{
    if(current.active && !stopping) log("error","ffmpeg process exited",{channelId,name,code});
  };
  hls.once("exit",onExit("hls")); rtmp.once("exit",onExit("youtube"));
  current.publishBusy=false;
  current.r2Error=null;
  current.publish=async()=>{if(current.publishBusy)return;current.publishBusy=true;try{await publishHls(channelId,dir);current.r2Error=null;}catch(e){current.r2Error=e.message;log("error","R2 upload failed",{channelId,error:e.message});}finally{current.publishBusy=false;}};
  await current.publish();
  current.publisher=setInterval(current.publish,4000);
  await record(channelId,{
    status:"starting",current_playout_id:item.id || null,current_title:item.title,
    stream_checked_at:new Date().toISOString(),stream_ok:null,
    stream_detail:JSON.stringify({youtube:"starting",youtube_key_configured:true,hls:"starting",hls_url:publicUrl(channelId),fallback:isFallback,source_type:item.source_type,is_live_input:item.source_type==="live_input"}),
    last_error:null
  },{type:"playout_started",message:`Starting ${isFallback?"fallback":"scheduled"} item: ${item.title}`,details:{source_type:item.source_type}});
}
async function syncChannel(channel) {
  const channelId=channel.id;
  const now=new Date().toISOString();
  const {data:items,error}=await supabase.from("crtv_playout_schedule").select("*")
    .eq("channel_id",channelId).eq("enabled",true).lte("starts_at",now).gt("ends_at",now)
    .order("priority",{ascending:true}).order("starts_at",{ascending:true}).limit(1);
  if (error) throw error;
  const item=items?.[0] || null;
  const existing=states.get(channelId);

  // A fallback is temporary: periodically retry the scheduled primary source.
  if (existing?.isFallback && existing.failedItemId===item?.id && item) {
    const fallbackAlive=existing.hls?.exitCode===null && existing.rtmp?.exitCode===null;
    const action=fallbackRecoveryAction({
      now:Date.now(),fallbackAlive,
      primaryRetryAt:existing.nextPrimaryRetryAt||0,
      fallbackRetryAt:existing.nextFallbackRetryAt||0
    });
    if(action==="wait") return;
    if(action==="restart_fallback") {
      const fallback={id:null,title:channel.name+" · Emergency Fallback",source_type:channel.fallback_source_type,source_id:channel.fallback_source_id};
      await launch(channel,fallback,true);
      const restarted=states.get(channelId);
      if(restarted){restarted.failedItemId=item.id;restarted.nextPrimaryRetryAt=Date.now()+60000;restarted.nextFallbackRetryAt=Date.now()+30000;}
      await record(channelId,{status:"fallback",last_error:"Fallback output interrupted; backup source restarted."},
        {type:"fallback_restarted",severity:"warning",message:"Fallback output interrupted; backup source restarted.",details:{failed_item_id:item.id}});
      return;
    }
    if(action==="retry_primary") {
      existing.nextPrimaryRetryAt=Date.now()+60000;
      let primaryError=null;
      try { await launch(channel,item,false); }
      catch(error) { primaryError=error; }
      if(!primaryError) {
        const primary=states.get(channelId);
        if(primary){primary.recoveryAttempt=true;primary.failedItemId=item.id;}
        await record(channelId,{status:"starting",last_error:null},
          {type:"primary_recovery_attempt",severity:"info",message:"Scheduled episode source is being retried after fallback playback.",details:{scheduled_item_id:item.id}});
      } else {
        log("warn","primary source recovery attempt failed",{channelId,error:primaryError.message});
        const fallback={id:null,title:channel.name+" · Emergency Fallback",source_type:channel.fallback_source_type,source_id:channel.fallback_source_id};
        await launch(channel,fallback,true);
        const recovered=states.get(channelId);
        if(recovered){recovered.failedItemId=item.id;recovered.nextPrimaryRetryAt=Date.now()+60000;recovered.nextFallbackRetryAt=Date.now()+30000;}
        await record(channelId,{status:"fallback",last_error:primaryError.message},
          {type:"primary_recovery_failed",severity:"warning",message:"Scheduled source is still unavailable; fallback remains on air.",details:{scheduled_item_id:item.id,error:primaryError.message}});
      }
      return;
    }
  }

  if (existing && !existing.isFallback &&
      (existing.hls?.exitCode!==null || existing.rtmp?.exitCode!==null) &&
      channel.fallback_enabled && channel.fallback_source_type && channel.fallback_source_id) {
    const failedItemId=existing.itemId;
    const fallback={id:null,title:channel.name+" · Emergency Fallback",source_type:channel.fallback_source_type,source_id:channel.fallback_source_id};
    await launch(channel,fallback,true);
    const recovered=states.get(channelId);
    if(recovered){recovered.failedItemId=failedItemId;recovered.nextPrimaryRetryAt=Date.now()+60000;recovered.nextFallbackRetryAt=Date.now()+30000;}
    await record(channelId,{status:"fallback",last_error:"A broadcast output process exited; emergency fallback started."},
      {type:"fallback_recovery",severity:"warning",message:"Broadcast output process exited; emergency fallback started.",details:{failed_item_id:failedItemId}});
    return;
  }
  if (existing?.isFallback && !item && channel.fallback_enabled && channel.fallback_source_type && channel.fallback_source_id) {
    const fallbackAlive=existing.hls?.exitCode===null && existing.rtmp?.exitCode===null;
    const action=fallbackRecoveryAction({now:Date.now(),fallbackAlive,primaryRetryAt:Number.POSITIVE_INFINITY,fallbackRetryAt:existing.nextFallbackRetryAt||0});
    if(action==="wait") return;
    if(action==="restart_fallback") {
      const fallback={id:null,title:channel.name+" · Network Fallback",source_type:channel.fallback_source_type,source_id:channel.fallback_source_id};
      await launch(channel,fallback,true);
      const restarted=states.get(channelId);
      if(restarted)restarted.nextFallbackRetryAt=Date.now()+30000;
      await record(channelId,{status:"fallback",last_error:"Network fallback output interrupted; backup source restarted."},
        {type:"fallback_restarted",severity:"warning",message:"Network fallback output interrupted; backup source restarted."});
    }
    return;
  }
  if (!item) {
    if (channel.fallback_enabled && channel.fallback_source_type && channel.fallback_source_id) {
      const fallback={id:null,title:channel.name+" · Network Fallback",source_type:channel.fallback_source_type,source_id:channel.fallback_source_id};
      if (!existing?.isFallback || existing.hls?.exitCode!==null || existing.rtmp?.exitCode!==null) {
        await launch(channel,fallback,true);
        const gapState=states.get(channelId);
        if(gapState)gapState.nextFallbackRetryAt=Date.now()+30000;
      }
      return;
    }
    if (existing) await clearChannel(channelId);
    await record(channelId,{status:"offline",current_playout_id:null,current_title:null,stream_checked_at:now,stream_ok:false,stream_detail:JSON.stringify({youtube_key_configured:!!youtubeKey(channelId),fallback_configured:false,reason:"No active schedule item or enabled fallback."}),last_error:null});
    return;
  }
  if (existing?.itemId===item.id && existing.hls?.exitCode===null && existing.rtmp?.exitCode===null) return;
  try {
    await launch(channel,item,false);
  } catch (scheduledError) {
    if (channel.fallback_enabled && channel.fallback_source_type && channel.fallback_source_id) {
      const fallback={id:null,title:channel.name+" · Emergency Fallback",source_type:channel.fallback_source_type,source_id:channel.fallback_source_id};
      log("error","scheduled playout failed; attempting fallback",{channelId,error:scheduledError.message});
      await launch(channel,fallback,true);
      const recovered=states.get(channelId);
      if(recovered){recovered.failedItemId=item.id;recovered.nextPrimaryRetryAt=Date.now()+60000;recovered.nextFallbackRetryAt=Date.now()+30000;}
      await record(channelId,{status:"fallback",last_error:scheduledError.message,stream_detail:JSON.stringify({youtube:"starting",hls:"starting",fallback:true,recovery_reason:scheduledError.message})},
        {type:"fallback_recovery",severity:"warning",message:"Scheduled item failed; emergency fallback started.",details:{scheduled_item_id:item.id,error:scheduledError.message}});
      return;
    }
    throw scheduledError;
  }
}
async function runPreflight(channels, fallbackById) {
  const now=Date.now();
  if (now-lastPreflightAt < 5*60*1000) return;
  lastPreflightAt=now;
  const {data:schedules,error}=await supabase.from("crtv_playout_schedule").select("id,channel_id,title,source_type,source_id,starts_at,ends_at,enabled,priority").eq("enabled",true).lt("starts_at",new Date(now+24*60*60*1000).toISOString()).gt("ends_at",new Date(now).toISOString());
  if(error) throw error;
  const prepared=(channels||[]).map(channel=>{
    const fallback=fallbackById.get(channel.id);
    return {...channel,fallback_enabled:!!fallback,fallback_source_type:fallback?.source_type,fallback_source_id:fallback?.source_url};
  });
  const configured=new Set(prepared.filter(ch=>!!youtubeKey(ch.id)).map(ch=>ch.id));
  const report=preflightSchedules(prepared,schedules||[],new Date(now),configured);
  const fingerprint=crypto.createHash("sha256").update(JSON.stringify(report.issues)).digest("hex");
  if(fingerprint!==lastPreflightFingerprint){
    lastPreflightFingerprint=fingerprint;
    await supabase.from("crtv_broadcast_events").insert({
      event_type:"schedule_preflight",severity:report.error_count?"error":report.warning_count?"warning":"info",
      message:"24-hour schedule preflight: "+report.error_count+" errors, "+report.warning_count+" warnings.",
      details:report
    });
    log(report.error_count?"error":"info","schedule preflight completed",report);
  }
}
async function heartbeat() {
  const {data:channels,error}=await supabase.from("crtv_channels").select("id,name,is_active");
  if (error) throw error;
  const {data:playlistRows,error:playlistError}=await supabase.from("crtv_channel_playlists").select("channel_id,playlist_id").order("sort_order");
  if (playlistError) throw playlistError;
  const playlistCounts = new Map();
  for (const row of playlistRows || []) playlistCounts.set(row.channel_id, (playlistCounts.get(row.channel_id) || 0) + 1);
  const {data:fallbackRows,error:fallbackError}=await supabase.from("crtv_channel_fallbacks").select("channel_id,source_type,source_url,enabled").eq("enabled",true);
  if (fallbackError) throw fallbackError;
  const fallbackById=new Map((fallbackRows||[]).map(row=>[row.channel_id,row]));
  await runPreflight(channels||[],fallbackById);
  for (const rawChannel of channels || []) {
    if(!rawChannel.is_active){if(states.has(rawChannel.id))await clearChannel(rawChannel.id);await record(rawChannel.id,{status:"offline",current_playout_id:null,current_title:null,stream_checked_at:new Date().toISOString(),stream_ok:false,stream_detail:"Channel disabled in Mission Control.",last_error:null});await reportChannelReadiness(rawChannel,null,playlistCounts.get(rawChannel.id)||0);continue;}
    const fallback=fallbackById.get(rawChannel.id);
    const channel={...rawChannel,fallback_enabled:!!fallback,fallback_source_type:fallback?.source_type,fallback_source_id:fallback?.source_url};
    const failure=channelFailures.get(channel.id);
    if(failure && Date.now()<failure.retryAt) continue;
    try {
      await syncChannel(channel);
      channelFailures.delete(channel.id);
      const state=states.get(channel.id);
      if (state) {
        const hlsOk=state.hls.exitCode===null, youtubeOk=state.rtmp.exitCode===null;
        const manifest=await fs.access(path.join(state.dir,"index.m3u8")).then(()=>true).catch(()=>false);
        let r2Probe=null;
        if(hlsOk&&manifest&&!state.r2Error){try{r2Probe=await probeHls(channel.id);state.lastR2Probe=r2Probe;}catch(e){state.r2Error=e.message;state.lastR2Probe=null;}}
        const ok=hlsOk && youtubeOk && manifest && !!r2Probe && !state.r2Error;
        await record(channel.id,{
          status:ok?(state.isFallback?"fallback":"on_air"):"degraded",
          stream_checked_at:new Date().toISOString(),stream_ok:ok,
          stream_detail:JSON.stringify({youtube:youtubeOk?"ffmpeg_process_running":"process_stopped",youtube_process:youtubeOk?"running":"stopped",youtube_key_configured:!!youtubeKey(channel.id),hls:manifest?"manifest_present":"waiting_for_manifest",hls_process:hlsOk?"running":"stopped",r2_manifest:r2Probe?.manifest||"not_verified",r2_segment:r2Probe?.segment||"not_verified",r2:r2Probe||"not_verified",r2_error:state.r2Error,hls_url:publicUrl(channel.id),fallback:state.isFallback,source_type:state.sourceType,is_live_input:state.isLiveInput}),
          last_error:ok?null:(state.r2Error||"One or more output processes are not healthy.")
        });
      }
      await reportChannelReadiness(channel,state,playlistCounts.get(channel.id)||0);
    } catch (error) {
      const attempts=(channelFailures.get(channel.id)?.attempts||0)+1;
      const delay=Math.min(300000,10000*Math.pow(2,Math.min(attempts-1,5)));
      channelFailures.set(channel.id,{attempts,retryAt:Date.now()+delay});
      log("error","channel sync failed; retry backoff scheduled",{channelId:channel.id,error:error.message,attempts,retry_in_ms:delay});
      await reportChannelReadiness(channel,null,playlistCounts.get(channel.id)||0);
      await record(channel.id,{status:"error",stream_checked_at:new Date().toISOString(),stream_ok:false,stream_detail:JSON.stringify({youtube_key_configured:!!youtubeKey(channel.id),retry_attempt:attempts,retry_in_ms:delay,error:error.message}),last_error:error.message},
        {type:"channel_error",severity:"error",message:error.message,details:{attempts,retry_in_ms:delay}});
    }
  }
}
async function main() {
  await fs.mkdir(root,{recursive:true});
  log("info","CrowRules TV broadcast worker starting",{workerId,version});
  while(!stopping) {
    try { await heartbeat(); } catch(error) { log("error","worker heartbeat failed",{error:error.message}); }
    await sleep(pollMs);
  }
  for (const channelId of states.keys()) await clearChannel(channelId);
}
process.on("SIGTERM",()=>{stopping=true;});
process.on("SIGINT",()=>{stopping=true;});
main().catch(error=>{log("error","fatal worker error",{error:error.message});process.exit(1);});
