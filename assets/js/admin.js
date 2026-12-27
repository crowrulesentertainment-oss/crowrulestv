(() => {
"use strict";
const cfg=window.CR_SUPABASE_CONFIG||{};
const $=s=>document.querySelector(s);
const notice=(msg,type="")=>{const n=$("#notice");n.textContent=msg;n.className="message "+type;n.classList.remove("hidden");};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let client=null,channels=[],youtubeAccounts=[],broadcastRefreshTimer=null,broadcastRefreshBusy=false,lastViewerCleanup=0,analyticsRequestId=0,lastAudienceExport=null;
const channelSavedAt=new Map();
const visualDayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
let visualScheduleDate=visualDayKey(new Date());
let visualSchedulePrograms=[];

const currentNetworkRole=user=>user?.app_metadata?.role==="network_owner"?"network_owner":user?.app_metadata?.role==="network_admin"?"network_admin":null;
const allowed=user=>Boolean(currentNetworkRole(user));
const showDashboard=on=>{$("#login-panel").classList.toggle("hidden",on);$("#dashboard").classList.toggle("hidden",!on);};
function renderNetworkAuthority(user){
 const role=currentNetworkRole(user),owner=role==="network_owner";
 const roleName=$("#crtv-role-name"),roleBanner=$("#crtv-role-banner"),governance=$("#crtv-governance-section"),note=$("#crtv-governance-note"),adminNote=$("#crtv-admin-governance-note");
 if(roleName)roleName.textContent=owner?"NETWORK OWNER":"NETWORK ADMINISTRATOR";
 if(roleBanner)roleBanner.dataset.role=role||"unknown";
 if(governance)governance.classList.toggle("hidden",!owner);
 if(adminNote)adminNote.classList.toggle("hidden",owner);
 if(note)note.textContent=owner
  ?"Owner-only governance records are visible below. Administrator appointment, removal and ownership transfer remain disabled until the trusted server-side workflow is deployed."
  :"Network governance is owner-controlled. Your administrator access to normal channel, programming, creator, community and broadcast operations remains unchanged.";
}
async function manageNetworkAdmin(e){
 e.preventDefault();
 const message=$("#crtv-governance-action-message"),button=$("#crtv-admin-role-submit");
 const target=$("#crtv-admin-target-id").value.trim(),action=$("#crtv-admin-role-action").value;
 if(!target){message.textContent="Enter the target user's Supabase Auth UUID.";return;}
 button.disabled=true;message.textContent="Applying owner-authorized role change…";
 try{
  const {data,error}=await client.functions.invoke("crtv-manage-network-admin",{body:{action,target_user_id:target}});
  if(error)throw error;
  if(!data?.ok)throw new Error(data?.error||"Role change did not complete.");
  message.textContent=data.message+" User: "+data.target_user_id;
  $("#crtv-admin-role-form").reset();
  await loadOwnerGovernance();
 }catch(error){message.textContent=error.message||"Role management request failed.";}
 finally{button.disabled=false;}
}
async function loadOwnerGovernance(){
 const host=$("#crtv-governance-list");if(!host)return;
 host.innerHTML='<p class="muted">Loading owner-only governance records…</p>';
 const [settings,audit]=await Promise.all([
  client.from("crtv_network_governance").select("setting_key,setting_value,description,updated_at").order("setting_key"),
  client.from("crtv_network_governance_audit").select("id,action,outcome,created_at,actor_user_id,target_user_id").order("created_at",{ascending:false}).limit(25)
 ]);
 if(settings.error||audit.error){host.innerHTML='<p class="message error">Owner governance data is not available yet. Apply the owner governance migration in an isolated database first. '+esc(settings.error?.message||audit.error?.message)+'</p>';return;}
 const settingRows=(settings.data||[]).map(row=>'<article class="crtv-governance-row"><b>'+esc(row.setting_key)+'</b><span>'+esc(JSON.stringify(row.setting_value))+'</span><small>'+esc(row.description||"No description")+'</small></article>').join("");
 const auditRows=(audit.data||[]).map(row=>'<article class="crtv-governance-row"><b>'+esc(row.action)+' · '+esc(row.outcome)+'</b><span>'+esc(new Date(row.created_at).toLocaleString())+'</span><small>Actor: '+esc(row.actor_user_id||"system")+' · Target: '+esc(row.target_user_id||"—")+'</small></article>').join("");
 host.innerHTML='<h3>Protected governance settings</h3>'+(settingRows||'<p class="muted">No governance settings have been configured.</p>')+'<h3>Recent governance audit</h3>'+(auditRows||'<p class="muted">No governance events recorded.</p>');
}

async function loadYouTubeAccounts(){
 const {data,error}=await client.from("crtv_youtube_accounts").select("id,name,channel_url,is_active").order("name");
 if(error)throw new Error("YouTube Accounts Manager is unavailable. Apply the YouTube accounts migration: "+error.message);
 youtubeAccounts=data||[];renderYouTubeAccounts();
 document.querySelectorAll("#channels-list,#program-form").forEach(decorateAccountPickers);
}
function renderYouTubeAccounts(){
 const host=$("#youtube-account-list");if(!host)return;
 host.innerHTML=youtubeAccounts.map(a=>'<article class="channel-editor" data-youtube-account="'+esc(a.id)+'"><div class="toolbar"><div style="flex:1"><b>'+esc(a.name)+'</b><p class="muted">'+esc(a.channel_url)+'</p></div><span class="status">'+(a.is_active?"ACTIVE":"INACTIVE")+'</span><button class="btn edit-youtube-account" type="button">Edit</button><button class="btn delete-youtube-account" type="button">Delete</button></div></article>').join("")||'<p class="muted">No YouTube accounts registered yet. Add each originating channel once, then select it for videos or playlists.</p>';
 host.querySelectorAll(".edit-youtube-account").forEach(b=>b.addEventListener("click",()=>{const a=youtubeAccounts.find(x=>x.id===b.closest("[data-youtube-account]").dataset.youtubeAccount);if(!a)return;$("#youtube-account-id").value=a.id;$("#youtube-account-name").value=a.name;$("#youtube-account-url").value=a.channel_url;$("#youtube-account-active").checked=!!a.is_active;$("#youtube-account-submit").textContent="Save account changes";}));
 host.querySelectorAll(".delete-youtube-account").forEach(b=>b.addEventListener("click",async()=>{const id=b.closest("[data-youtube-account]").dataset.youtubeAccount;if(!confirm("Delete this saved YouTube account? Existing video and playlist URLs remain unchanged."))return;b.disabled=true;const {error}=await client.from("crtv_youtube_accounts").delete().eq("id",id);if(error){notice("Could not delete account: "+error.message,"error");b.disabled=false;return;}await loadYouTubeAccounts();notice("YouTube account removed. Existing saved video links were not changed.","ok");}));
}
function decorateAccountPickers(root){
 if(!root)return;
 const fields=[...root.querySelectorAll('[data-field="youtube_channel_url"],[data-playlist-channel-url],#program-youtube-channel')];
 fields.forEach(input=>{
  let select=input.previousElementSibling?.matches("[data-account-picker]")?input.previousElementSibling:null;
  if(!select){
   select=document.createElement("select");select.dataset.accountPicker="";select.setAttribute("aria-label","Choose a saved originating YouTube account");select.style.cssText="width:100%;margin:5px 0;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:9px";
   input.parentNode.insertBefore(select,input);
   select.addEventListener("change",()=>{if(select.value)input.value=select.value;});
  }
  const current=input.value.trim();
  select.innerHTML='<option value="">Choose saved YouTube account (optional)</option>'+youtubeAccounts.filter(a=>a.is_active).map(a=>'<option value="'+esc(a.channel_url)+'">'+esc(a.name)+'</option>').join("");
  const match=youtubeAccounts.find(a=>a.channel_url===current);if(match)select.value=match.channel_url;
  let saveButton=input.nextElementSibling?.matches("[data-save-youtube-account]")?input.nextElementSibling:null;
  if(!saveButton){
   saveButton=document.createElement("button");saveButton.type="button";saveButton.dataset.saveYoutubeAccount="";saveButton.className="btn";saveButton.textContent="＋ Save URL to account library";
   saveButton.style.cssText="margin:5px 0 8px;padding:7px 10px;font-size:12px";
   input.insertAdjacentElement("afterend",saveButton);
   saveButton.addEventListener("click",()=>quickSaveYouTubeAccount(input,saveButton));
  }
 });
}
async function quickSaveYouTubeAccount(input,button){
 const url=input.value.trim();
 if(!/^https:\/\/(?:www\.)?youtube\.com\/(?:@[^\s/]+|channel\/[A-Za-z0-9_-]+|c\/[^\s/]+|user\/[^\s/]+)\/?$/i.test(url)){
  notice("Enter a valid YouTube channel URL before saving it to your account library.","error");input.focus();return;
 }
 const existing=youtubeAccounts.find(a=>a.channel_url===url);
 if(existing){
  if(!existing.is_active){
   const {error}=await client.from("crtv_youtube_accounts").update({is_active:true,updated_at:new Date().toISOString()}).eq("id",existing.id);
   if(error){notice("Could not reactivate saved account: "+error.message,"error");return;}
   await loadYouTubeAccounts();
  }
  decorateAccountPickers(input.closest("#channels-list,#program-form")||document);
  const picker=input.previousElementSibling?.matches("[data-account-picker]")?input.previousElementSibling:null;if(picker)picker.value=url;
  notice("This YouTube URL is already saved in your account library and is ready to use.","ok");return;
 }
 let suggested="";
 try{const u=new URL(url);suggested=decodeURIComponent(u.pathname.split("/").filter(Boolean).pop()||"");if(suggested.startsWith("@"))suggested=suggested.slice(1);suggested=suggested.replace(/[-_]+/g," ").trim();}catch{}
 const name=prompt("Name this saved YouTube account:",suggested||"YouTube creator");
 if(name===null)return;
 if(!name.trim()){notice("Enter a display name to save this YouTube account.","error");return;}
 button.disabled=true;
 try{
  const {error}=await client.from("crtv_youtube_accounts").insert({name:name.trim(),channel_url:url,is_active:true,updated_at:new Date().toISOString()});
  if(error)throw error;
  await loadYouTubeAccounts();
  decorateAccountPickers(input.closest("#channels-list,#program-form")||document);
  const picker=input.previousElementSibling?.matches("[data-account-picker]")?input.previousElementSibling:null;if(picker)picker.value=url;
  notice("Saved "+name.trim()+" to the YouTube account library. It is now available in every account selector.","ok");
 }catch(error){notice("Could not save YouTube account: "+error.message,"error");}
 finally{button.disabled=false;}
}
async function saveYouTubeAccount(event){
 event.preventDefault();const id=$("#youtube-account-id").value.trim(),name=$("#youtube-account-name").value.trim(),url=$("#youtube-account-url").value.trim(),active=$("#youtube-account-active").checked,button=$("#youtube-account-submit");
 if(!name){notice("Enter a display name for this YouTube account.","error");return;}
 if(!/^https:\/\/(?:www\.)?youtube\.com\/(?:@[^\s/]+|channel\/[A-Za-z0-9_-]+|c\/[^\s/]+|user\/[^\s/]+)\/?$/i.test(url)){notice("Enter a valid YouTube channel URL, such as https://www.youtube.com/@handle.","error");return;}
 button.disabled=true;
 try{const payload={name,channel_url:url,is_active:active,updated_at:new Date().toISOString()};const result=id?await client.from("crtv_youtube_accounts").update(payload).eq("id",id):await client.from("crtv_youtube_accounts").insert(payload);if(result.error)throw result.error;$("#youtube-account-form").reset();$("#youtube-account-id").value="";$("#youtube-account-active").checked=true;button.textContent="Add YouTube account";await loadYouTubeAccounts();notice(id?"YouTube account updated.":"YouTube account added to the account library.","ok");}
 catch(error){notice("Could not save YouTube account: "+error.message,"error");}
 finally{button.disabled=false;}
}
async function loadChannels(){
 const {data,error}=await client.from("crtv_channels").select("*").order("channel_number");
 if(error)throw error;
 const [{data:fallbackRows,error:fallbackError},{data:playlistRows,error:playlistError}]=await Promise.all([
  client.from("crtv_channel_fallbacks").select("channel_id,source_type,source_url,enabled"),
  client.from("crtv_channel_playlists").select("id,channel_id,title,playlist_id,sort_order,playback_order").order("sort_order").order("created_at")
 ]);
 if(fallbackError)throw fallbackError;
 if(playlistError)throw playlistError;
 const fallbackById=new Map((fallbackRows||[]).map(row=>[row.channel_id,row]));
 const playlistsByChannel=new Map();
 (playlistRows||[]).forEach(row=>{if(!playlistsByChannel.has(row.channel_id))playlistsByChannel.set(row.channel_id,[]);playlistsByChannel.get(row.channel_id).push(row);});
 channels=(data||[]).map(channel=>{const fallback=fallbackById.get(channel.id);return {...channel,playlists:playlistsByChannel.get(channel.id)||[],fallback_source_type:fallback?.source_type||channel.fallback_source_type||"",fallback_source_id:fallback?.source_url||channel.fallback_source_id||"",fallback_enabled:fallback?!!fallback.enabled:!!channel.fallback_enabled};});
 $("#stat-channels").textContent=channels.length;
 $("#stat-playlists").textContent=channels.reduce((n,c)=>n+c.playlists.length,0);
 $("#program-channel").innerHTML=channels.filter(c=>c.is_active!==false).map(c=>`<option value="${esc(c.id)}">${esc(c.channel_number)} · ${esc(c.name)}</option>`).join("");
 const playoutChannel=$("#playout-channel");if(playoutChannel)playoutChannel.innerHTML=channels.filter(c=>c.is_active!==false).map(c=>`<option value="${esc(c.id)}">${esc(c.channel_number)} · ${esc(c.name)}</option>`).join("");
 const incidentChannel=$("#incident-channel");if(incidentChannel)incidentChannel.innerHTML='<option value="">Network-wide / Unassigned</option>'+channels.map(c=>'<option value="'+esc(c.id)+'">CH '+esc(c.channel_number)+' · '+esc(c.name)+'</option>').join("");
 $("#channels-list").innerHTML=channels.map(c=>`<article class="channel-editor" data-id="${esc(c.id)}"><div class="channel-editor-head"><b>CH ${String(c.channel_number).padStart(3,"0")} · ${esc(c.name)}</b><span class="status">${c.is_active===false?"INACTIVE":(c.playlist_id?"PLAYLIST CONNECTED":"SOURCE NOT SET")}</span></div><label class="field"><span><input data-field="is_active" type="checkbox" ${c.is_active!==false?"checked":""}> Channel is active — show in public lineup and allow new schedule/playout entries</span></label><div class="form-grid"><div class="field"><label>CHANNEL NAME</label><input data-field="name" value="${esc(c.name)}" maxlength="80"></div><div class="field"><label>GENRE</label><input data-field="genre" value="${esc(c.genre||"")}" maxlength="60"></div><div class="field"><label>YOUTUBE PLAYLISTS</label><div class="channel-playlists" data-playlists>${(c.playlists.length?c.playlists:[{title:"",playlist_id:""}]).map((p,i)=>`<div class="playlist-row toolbar" style="margin:6px 0"><input data-playlist-title value="${esc(p.title||"")}" maxlength="120" placeholder="Collection / series title" aria-label="Playlist title" style="flex:1;min-width:150px;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:10px"><input data-playlist-id value="${esc(p.playlist_id||"")}" placeholder="YouTube playlist ID" aria-label="YouTube playlist ID" style="flex:1;min-width:150px;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:10px"><input data-playlist-channel-url value="${esc(p.youtube_channel_url||"")}" placeholder="Originating YouTube channel URL (https://www.youtube.com/@handle)" aria-label="Originating YouTube channel URL" style="flex:1;min-width:220px;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:10px"><select data-playlist-order aria-label="Playlist playback order" class="analytics-select"><option value="oldest_first" ${(p.playback_order||"oldest_first")==="oldest_first"?"selected":""}>Oldest → Newest</option><option value="youtube_order" ${p.playback_order==="youtube_order"?"selected":""}>YouTube playlist order</option></select><button class="btn remove-playlist" type="button" aria-label="Remove playlist">Remove</button></div>`).join("")}</div><button class="btn add-playlist" type="button">+ Add another playlist</button><small class="muted">Add as many YouTube playlists as this channel needs. The first playlist is used as the primary channel source. Oldest → Newest reverses the YouTube playlist’s current order; arrange the source playlist newest-first for chronological playback. Choose Round-Robin Episodes to alternate episode 1 across each playlist, then episode 2 across each playlist, and so on.</small></div><div class="field"><label>PLAYLIST PLAYBACK MODE</label><select data-field="playlist_rotation_mode" class="analytics-select" aria-label="Playlist playback mode"><option value="sequential" ${(c.playlist_rotation_mode||"sequential")==="sequential"?"selected":""}>Sequential — finish one playlist before the next</option><option value="round_robin" ${c.playlist_rotation_mode==="round_robin"?"selected":""}>Round-Robin Episodes — alternate the same episode number across playlists</option></select><small class="muted">Example: Show A Episode 1 → Show B Episode 1 → Show A Episode 2 → Show B Episode 2. Continues until every playlist has finished.</small></div><div class="field"><label>YOUTUBE LIVE VIDEO ID / FEATURED VIDEO ID (OPTIONAL)</label><input data-field="video_id" value="${esc(c.video_id||"")}" placeholder="Active YouTube Live broadcast video ID"></div><div class="field"><label>ORIGINATING YOUTUBE CHANNEL FOR LIVE / FEATURED VIDEO</label><input data-field="youtube_channel_url" value="${esc(c.youtube_channel_url||"")}" placeholder="https://www.youtube.com/@originatinghandle"><small class="muted">Used for the channel’s active live or featured video. Scheduled episodes can override this individually.</small></div></div><div class="field"><label>CHANNEL DESCRIPTION</label><textarea data-field="description" maxlength="500">${esc(c.description||"")}</textarea></div><div class="field"><label>CHANNEL ARTWORK URL</label><input data-field="artwork_url" value="${esc(c.artwork_url||"")}" placeholder="https://…"><label class="upload-label">Upload channel artwork <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" data-asset-upload="artwork_url"></label><small class="muted">Recommended wide banner artwork · up to 25 MB.</small></div><div class="field"><label>CHANNEL LOGO URL</label><input data-field="logo_url" value="${esc(c.logo_url||"")}" placeholder="https://…"><label class="upload-label">Upload channel logo <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml" data-asset-upload="logo_url"></label><small class="muted">Transparent PNG or SVG works well · up to 25 MB.</small></div><div class="field"><label>CONTINUOUS STREAM URL (OPTIONAL)</label><input data-field="stream_url" value="${esc(c.stream_url||"")}" placeholder="HLS / compatible stream URL"></div><div class="field"><label>FALLBACK SOURCE TYPE</label><select data-field="fallback_source_type"><option value="">Not configured</option><option value="direct_media" ${c.fallback_source_type==="direct_media"?"selected":""}>Direct media</option><option value="live_input" ${c.fallback_source_type==="live_input"?"selected":""}>Authorized live input</option></select></div><div class="field"><label>FALLBACK HTTPS SOURCE URL</label><input data-field="fallback_source_id" value="${esc(c.fallback_source_id||"")}" placeholder="https://…"></div><label class="field"><span><input data-field="fallback_enabled" type="checkbox" ${c.fallback_enabled?"checked":""}> Enable automatic fallback when no scheduled item is active</span></label><label class="field"><span><input data-field="is_featured" type="checkbox" ${c.is_featured?"checked":""}> Feature this channel on the network homepage</span></label><div class="toolbar" style="margin-top:12px"><button class="btn primary save-channel" type="button">Save channel</button><button class="btn delete-channel" type="button" style="border-color:#9c3d48;color:#ffb8bf">Delete channel</button><span class="muted channel-save-meta" aria-live="polite">${channelSavedAt.has(c.id)?"Last saved "+new Date(channelSavedAt.get(c.id)).toLocaleString():"Not saved in this session yet"}</span></div></article>`).join("");
 decorateAccountPickers($("#channels-list"));
 $("#channels-list").querySelectorAll(".save-channel").forEach(btn=>btn.addEventListener("click",saveChannel));
 $("#channels-list").querySelectorAll(".delete-channel").forEach(btn=>btn.addEventListener("click",deleteChannel));
 $("#channels-list").querySelectorAll(".add-playlist").forEach(btn=>btn.addEventListener("click",()=>{const host=btn.closest(".channel-editor").querySelector("[data-playlists]");const row=document.createElement("div");row.className="playlist-row toolbar";row.style.margin="6px 0";row.innerHTML='<input data-playlist-title maxlength="120" placeholder="Collection / series title" aria-label="Playlist title" style="flex:1;min-width:150px;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:10px"><input data-playlist-id placeholder="YouTube playlist ID" aria-label="YouTube playlist ID" style="flex:1;min-width:150px;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:10px"><input data-playlist-channel-url placeholder="Originating YouTube channel URL (https://www.youtube.com/@handle)" aria-label="Originating YouTube channel URL" style="flex:1;min-width:220px;background:#080e14;border:1px solid var(--line);border-radius:7px;color:#fff;padding:10px"><select data-playlist-order aria-label="Playlist playback order" class="analytics-select"><option value="oldest_first" selected>Oldest → Newest</option><option value="youtube_order">YouTube playlist order</option></select><button class="btn remove-playlist" type="button" aria-label="Remove playlist">Remove</button>';host.append(row);decorateAccountPickers(row);row.querySelector(".remove-playlist").addEventListener("click",()=>row.remove());}));
 $("#channels-list").querySelectorAll(".remove-playlist").forEach(btn=>btn.addEventListener("click",()=>btn.closest(".playlist-row").remove()));
}
const heroAssetBucket="crtv-hero-assets";
function safeAssetName(name){return String(name||"image").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"-").replace(/^-+|-+$/g,"").slice(-90)||"image";}
async function uploadHeroAsset(file,folder){
 if(!file)throw new Error("Choose an image to upload.");
 if(!/^image\/(jpeg|png|webp|gif|avif|svg\+xml)$/i.test(file.type))throw new Error("Choose a supported image file (JPG, PNG, WebP, GIF, AVIF or SVG).");
 if(file.size>25*1024*1024)throw new Error("Image must be 25 MB or smaller.");
 const path=folder+"/"+Date.now()+"-"+Math.random().toString(36).slice(2,9)+"-"+safeAssetName(file.name);
 const {data,error}=await client.storage.from(heroAssetBucket).upload(path,file,{cacheControl:"31536000",upsert:false,contentType:file.type});
 if(error)throw error;
 const {data:publicData}=client.storage.from(heroAssetBucket).getPublicUrl(data.path);
 if(!publicData?.publicUrl)throw new Error("Upload completed but the public image URL could not be created.");
 return publicData.publicUrl;
}
async function handleChannelAssetUpload(event){
 const input=event.target;if(!input.matches("[data-asset-upload]")||!input.files?.[0])return;
 const card=input.closest(".channel-editor"),field=input.dataset.assetUpload,target=card?.querySelector('[data-field="'+field+'"]');
 if(!card||!target)return;
 input.disabled=true;const label=input.parentElement;const original=label.firstChild?.textContent||"Upload image";
 try{label.firstChild.textContent="Uploading… ";const url=await uploadHeroAsset(input.files[0],"channels/"+card.dataset.id);target.value=url;notice("Image uploaded. Save the channel to publish the artwork or logo.","ok");}
 catch(error){notice("Image upload failed: "+error.message,"error");}
 finally{input.disabled=false;input.value="";label.firstChild.textContent=original;}
}
async function handleHeroBannerImageUpload(event){
 const input=event.target;if(input.id!=="hero-banner-image-file"||!input.files?.[0])return;
 input.disabled=true;
 try{const url=await uploadHeroAsset(input.files[0],"banners");$("#hero-banner-image").value=url;notice("Banner artwork uploaded. Save the banner to publish it.","ok");}
 catch(error){notice("Banner image upload failed: "+error.message,"error");}
 finally{input.disabled=false;input.value="";}
}
function bannerDateValue(value){if(!value)return "";const d=new Date(value);return Number.isNaN(d.getTime())?"":new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function resetHeroBannerForm(){const form=$("#hero-banner-form");if(!form)return;form.reset();$("#hero-banner-id").value="";$("#hero-banner-eyebrow").value="CROWRULES TV · FEATURED";$("#hero-banner-order").value="100";$("#hero-banner-active").checked=true;$("#hero-banner-welcome").checked=false;$("#hero-banner-form-status").textContent="New banner · unsaved";$("#hero-banner-save").textContent="Save hero banner";}
async function saveChristmasMessageSet(){
 const button=$("#save-christmas-message-set");if(!button||button.disabled)return;
 button.disabled=true;const original=button.textContent;button.textContent="Saving Christmas messages…";
 const eyebrow="CROWRULES TV · CHRISTMAS MESSAGE";
 const message="From our CrowRules family to yours, wishing you a joyful Christmas filled with peace, laughter, and moments worth sharing. Thank you for being part of our community. Here's to more stories, creators, and memories together.";
 const image="https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=2000&q=85";
 const windows=[
  {year:2026,start:"2026-12-24T00:00:00-08:00",end:"2026-12-27T00:00:00-08:00"},
  {year:2027,start:"2027-12-01T00:00:00-08:00",end:"2027-12-27T00:00:00-08:00"}
 ];
 try{
  const {data:existing,error:readError}=await client.from("crtv_hero_banners").select("id,starts_at").eq("eyebrow",eyebrow);
  if(readError)throw readError;
  for(const window of windows){
   const payload={eyebrow,title:"Merry Christmas from CrowRules TV!",description:message,image_url:image,cta_label:null,cta_url:null,secondary_cta_label:null,secondary_cta_url:null,banner_type:"standard",display_order:1,is_active:true,starts_at:new Date(window.start).toISOString(),ends_at:new Date(window.end).toISOString(),updated_at:new Date().toISOString()};
   const match=(existing||[]).find(row=>row.starts_at&&new Date(row.starts_at).getUTCFullYear()===window.year);
   const result=match?await client.from("crtv_hero_banners").update(payload).eq("id",match.id).select("id").maybeSingle():await client.from("crtv_hero_banners").insert(payload).select("id").maybeSingle();
   if(result.error)throw result.error;
   if(!result.data)throw new Error("The "+window.year+" Christmas message was not saved. Check administrator permissions.");
  }
  notice("Christmas messages saved. The 2026 greeting is scheduled for this holiday, and the 2027 greeting is stored in Mission Control for next year.","ok");
  await loadHeroBanners();
 }catch(error){notice("Christmas message save failed: "+error.message,"error");}
 finally{button.disabled=false;button.textContent=original;}
}
async function loadHeroBanners(){
 const host=$("#hero-banner-list");if(!host)return;
 const {data,error}=await client.from("crtv_hero_banners").select("*").order("display_order").order("created_at");
 if(error){host.innerHTML='<p class="message error">Hero banners could not load: '+esc(error.message)+'. Apply the hero banner manager migration and verify Data API grants.</p>';return;}
 const rows=data||[];
 host.innerHTML=rows.length?rows.map(b=>'<article class="channel-editor" data-hero-banner="'+esc(b.id)+'"><div class="channel-editor-head"><b>'+esc(b.title)+'</b><span class="status">'+(b.banner_type==="welcome"?"WELCOME · ":"")+(b.is_active?"ACTIVE":"INACTIVE")+' · ORDER '+Number(b.display_order||0)+'</span></div><div class="toolbar"><img src="'+esc(b.image_url)+'" alt="" loading="lazy" style="width:150px;height:78px;object-fit:cover;border-radius:6px;border:1px solid var(--line)"><div style="flex:1;min-width:180px"><b>'+esc(b.eyebrow||"")+'</b><p class="muted">'+esc(b.description||"")+'</p><small class="muted">'+(b.starts_at?"Starts "+new Date(b.starts_at).toLocaleString():"No start date")+' · '+(b.ends_at?"Ends "+new Date(b.ends_at).toLocaleString():"No end date")+'</small></div><button class="btn edit-hero-banner" type="button">Edit</button><button class="btn remove-hero-banner" type="button">Delete</button></div></article>').join(""):'<p class="muted">No custom homepage banners yet. Welcome and active channel slides remain enabled.</p>';
 host.querySelectorAll(".edit-hero-banner").forEach(button=>button.addEventListener("click",()=>{const b=rows.find(x=>x.id===button.closest("[data-hero-banner]").dataset.heroBanner);if(!b)return;$("#hero-banner-id").value=b.id;$("#hero-banner-eyebrow").value=b.eyebrow||"";$("#hero-banner-title").value=b.title||"";$("#hero-banner-image").value=b.image_url||"";$("#hero-banner-description").value=b.description||"";$("#hero-banner-cta-label").value=b.cta_label||"";$("#hero-banner-cta-url").value=b.cta_url||"";$("#hero-banner-cta2-label").value=b.secondary_cta_label||"";$("#hero-banner-cta2-url").value=b.secondary_cta_url||"";$("#hero-banner-order").value=b.display_order??100;$("#hero-banner-start").value=bannerDateValue(b.starts_at);$("#hero-banner-end").value=bannerDateValue(b.ends_at);$("#hero-banner-active").checked=!!b.is_active;$("#hero-banner-welcome").checked=b.banner_type==="welcome";$("#hero-banner-form-status").textContent="Editing saved banner";$("#hero-banner-save").textContent="Update hero banner";$("#hero-banner-form").scrollIntoView({behavior:"smooth",block:"start"});}));
 host.querySelectorAll(".remove-hero-banner").forEach(button=>button.addEventListener("click",async()=>{const id=button.closest("[data-hero-banner]").dataset.heroBanner;if(!confirm("Delete this homepage hero banner?"))return;button.disabled=true;const {error:deleteError}=await client.from("crtv_hero_banners").delete().eq("id",id);if(deleteError){notice("Hero banner could not be deleted: "+deleteError.message,"error");button.disabled=false;return;}notice("Hero banner deleted.","ok");await loadHeroBanners();}));
}
async function saveHeroBanner(event){
 event.preventDefault();const button=$("#hero-banner-save");if(button.disabled)return;
 const value=id=>$("#hero-banner-"+id).value.trim();
 const image=value("image"),cta=value("cta-url"),cta2=value("cta2-url"),start=value("start"),end=value("end");
 if(!/^https:\/\//i.test(image)){notice("Hero background image must use HTTPS.","error");return;}
 if((cta&&!/^https:\/\//i.test(cta))||(cta2&&!/^https:\/\//i.test(cta2))){notice("Hero CTA links must use HTTPS.","error");return;}
 if((value("cta-label")&&!cta)||(!value("cta-label")&&cta)||(value("cta2-label")&&!cta2)||(!value("cta2-label")&&cta2)){notice("Each CTA needs both a label and an HTTPS URL.","error");return;}
 const starts=start?new Date(start).toISOString():null,ends=end?new Date(end).toISOString():null;
 if(starts&&ends&&new Date(ends)<=new Date(starts)){notice("Banner end date must be after its start date.","error");return;}
 const isWelcome=$("#hero-banner-welcome").checked;const payload={eyebrow:value("eyebrow")||"CROWRULES TV",title:value("title"),description:value("description"),image_url:image,cta_label:isWelcome?null:(value("cta-label")||null),cta_url:isWelcome?null:(cta||null),secondary_cta_label:isWelcome?null:(value("cta2-label")||null),secondary_cta_url:isWelcome?null:(cta2||null),banner_type:isWelcome?"welcome":"standard",display_order:Number(value("order")||100),is_active:$("#hero-banner-active").checked,starts_at:starts,ends_at:ends,updated_at:new Date().toISOString()};
 if(!payload.title){notice("A banner headline is required.","error");return;}
 button.disabled=true;button.textContent="Saving…";
 try{const id=value("id");const result=id?await client.from("crtv_hero_banners").update(payload).eq("id",id).select("id").maybeSingle():await client.from("crtv_hero_banners").insert(payload).select("id").maybeSingle();if(result.error)throw result.error;if(!result.data)throw new Error("No banner was saved. Refresh your admin session and retry.");notice(id?"Hero banner saved and published.":"New hero banner saved and published. The homepage updates automatically.","ok");$("#hero-banner-form-status").textContent="Published to the homepage · automatic refresh enabled";resetHeroBannerForm();$("#hero-banner-form-status").textContent="Saved and published · homepage updates automatically";await loadHeroBanners();}
 catch(error){notice("Hero banner save failed: "+error.message,"error");}
 finally{button.disabled=false;button.textContent="Save hero banner";}
}
async function saveChannel(event){
 const button=event.currentTarget,card=button.closest(".channel-editor"),id=card?.dataset.id;
 if(!id)return;
 if(button.disabled)return;
 const payload={};
 card.querySelectorAll("[data-field]").forEach(el=>payload[el.dataset.field]=el.type==="checkbox"?el.checked:el.value.trim());
 const playlistEntries=[...card.querySelectorAll(".playlist-row")].map(row=>({title:row.querySelector("[data-playlist-title]")?.value.trim()||"",playlist_id:row.querySelector("[data-playlist-id]")?.value.trim()||"",youtube_channel_url:row.querySelector("[data-playlist-channel-url]")?.value.trim()||"",playback_order:row.querySelector("[data-playlist-order]")?.value||"oldest_first"})).filter(p=>p.title||p.playlist_id||p.youtube_channel_url);
 const playlists=[];
 for(const item of playlistEntries){
  if(!item.title||!item.playlist_id){notice("Each playlist needs both a collection title and playlist ID.","error");return;}
  if(!/^[A-Za-z0-9_-]{10,80}$/.test(item.playlist_id)){notice("A YouTube playlist ID looks invalid. Paste the ID only, not a full URL.","error");return;}
  playlists.push(item);
 }
 const uniqueIds=new Set(playlists.map(p=>p.playlist_id));if(uniqueIds.size!==playlists.length){notice("A playlist ID can only be added once to this channel.","error");return;}
 payload.playlist_id=playlists[0]?.playlist_id||null;
 const fallback={source_type:payload.fallback_source_type,source_url:payload.fallback_source_id,enabled:payload.fallback_enabled};
 delete payload.fallback_source_type;delete payload.fallback_source_id;delete payload.fallback_enabled;
 if(!payload.name){notice("Channel name is required.","error");return;}
 const validYouTubeChannelUrl=value=>!value||(/^https:\/\/(?:www\.)?youtube\.com\/(?:@[^\s/]+|channel\/[A-Za-z0-9_-]+|c\/[^\s/]+|user\/[^\s/]+)\/?$/i.test(value));
 if(!validYouTubeChannelUrl(payload.youtube_channel_url)){notice("Use a valid YouTube channel URL for the live/featured video source.","error");return;}
 for(const item of playlists){if(!validYouTubeChannelUrl(item.youtube_channel_url)){notice("Each playlist’s originating channel must be a valid YouTube channel URL.","error");return;}}
 for(const field of ["artwork_url","logo_url","stream_url"]){if(payload[field]&&!/^https:\/\//i.test(payload[field])){notice(field.replace("_"," ")+" must be an HTTPS URL.","error");return;}}
 if(fallback.source_url&&!/^https:\/\//i.test(fallback.source_url)){notice("Fallback source must be an HTTPS URL.","error");return;}
 if(fallback.source_url&&!fallback.source_type){notice("Choose a fallback source type.","error");return;}
 if(fallback.enabled&&!fallback.source_url){notice("Add an HTTPS fallback URL before enabling fallback.","error");return;}
 button.disabled=true;button.textContent="Saving…";
 try{
  // Keep the channel row and fallback table synchronized. The channel-row
  // columns are consumed by the playout worker; the companion table supports
  // the admin UI and existing deployments.
  const channelPayload={...payload,fallback_source_type:fallback.source_type||null,fallback_source_id:fallback.source_url||null,fallback_enabled:!!fallback.enabled,updated_at:new Date().toISOString()};
  const {data:savedChannel,error}=await client.from("crtv_channels").update(channelPayload).eq("id",id).select("id").maybeSingle();
  if(error)throw new Error("Could not save channel: "+error.message);
  if(!savedChannel)throw new Error("No channel row was updated. Your admin session may have expired; sign out, sign back in, and try again.");
  // Keep linked homepage hero artwork aligned with Channel Management uploads.
  if(payload.artwork_url){const {error:heroArtworkError}=await client.from("crtv_hero_banners").update({image_url:payload.artwork_url,updated_at:new Date().toISOString()}).eq("channel_id",id);if(heroArtworkError)throw new Error("Channel saved, but its homepage hero artwork could not be synced: "+heroArtworkError.message);}
  let fallbackResult;
  if(fallback.source_url){
   fallbackResult=await client.from("crtv_channel_fallbacks").upsert({channel_id:id,source_type:fallback.source_type,source_url:fallback.source_url,enabled:!!fallback.enabled,updated_at:new Date().toISOString()},{onConflict:"channel_id"});
  }else{
   fallbackResult=await client.from("crtv_channel_fallbacks").delete().eq("channel_id",id);
  }
  if(fallbackResult?.error)throw new Error("Channel details saved, but fallback settings failed: "+fallbackResult.error.message);
  const {error:playlistDeleteError}=await client.from("crtv_channel_playlists").delete().eq("channel_id",id);
  if(playlistDeleteError)throw new Error("Channel details saved, but existing playlists could not be replaced: "+playlistDeleteError.message);
  if(playlists.length){
   const {error:playlistInsertError}=await client.from("crtv_channel_playlists").insert(playlists.map((p,index)=>({channel_id:id,title:p.title,playlist_id:p.playlist_id,youtube_channel_url:p.youtube_channel_url||null,sort_order:index,playback_order:p.playback_order||"oldest_first"})));
   if(playlistInsertError)throw new Error("Channel details saved, but playlist list could not be saved: "+playlistInsertError.message);
  }
  channelSavedAt.set(id,new Date().toISOString());
  await loadChannels();
  notice("Channel saved and verified in Supabase.","ok");
 }catch(error){notice(error.message||"Channel save failed. Please retry.","error");}
 finally{button.disabled=false;button.textContent="Save channel";}
}
async function createChannel(event){
 event.preventDefault();
 const button=$("#create-channel-submit"),name=$("#new-channel-name").value.trim();
 if(button.disabled)return;
 if(!name){notice("Enter a channel name before creating the channel.","error");return;}
 const base=name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48)||"channel";
 const existing=new Set(channels.map(c=>String(c.id)));
 const number=channels.reduce((max,c)=>Math.max(max,Number(c.channel_number)||0),0)+1;
 let id=base;
 if(existing.has(id))id=base+"-"+number;
 while(existing.has(id))id+="-new";
 const sortOrder=channels.reduce((max,c)=>Math.max(max,Number(c.sort_order)||0),0)+1;
 const payload={id,channel_number:number,name,genre:$("#new-channel-genre").value.trim()||null,description:$("#new-channel-description").value.trim()||null,is_active:$("#new-channel-active").checked,sort_order:sortOrder,is_featured:false,fallback_enabled:false};
 button.disabled=true;button.textContent="Creating…";
 try{
  const {data,error}=await client.from("crtv_channels").insert(payload).select("id").maybeSingle();
  if(error)throw error;
  if(!data)throw new Error("Supabase did not confirm the new channel. Refresh the channel list before retrying.");
  $("#create-channel-form").reset();$("#new-channel-active").checked=true;
  await loadChannels();
  notice("Channel CH "+String(number).padStart(3,"0")+" · "+name+" created. Add its playlist, artwork and broadcast settings below.","ok");
  document.querySelector('#channels-list [data-id="'+CSS.escape(id)+'"]')?.scrollIntoView({behavior:"smooth",block:"center"});
 }catch(error){notice("Channel creation failed: "+error.message,"error");}
 finally{button.disabled=false;button.textContent="Create channel";}
}
async function deleteChannel(event){
 const button=event.currentTarget,card=button.closest(".channel-editor"),id=card?.dataset.id;
 const channel=channels.find(c=>c.id===id);
 if(!id||!channel||button.disabled)return;
 button.disabled=true;button.textContent="Checking…";
 try{
  const [programs,playout,playlists]=await Promise.all([
   client.from("crtv_programs").select("id",{count:"exact",head:true}).eq("channel_id",id),
   client.from("crtv_playout_schedule").select("id",{count:"exact",head:true}).eq("channel_id",id),
   client.from("crtv_channel_playlists").select("id",{count:"exact",head:true}).eq("channel_id",id)
  ]);
  for(const [label,result] of [["program schedule",programs],["playout queue",playout],["playlists",playlists]])if(result.error)throw new Error("Could not inspect related "+label+": "+result.error.message);
  const p=programs.count||0,q=playout.count||0,l=playlists.count||0;
  const message="Permanently delete CH "+channel.channel_number+" · "+channel.name+"?\n\nThis will also delete "+p+" program schedule entr"+(p===1?"y":"ies")+", "+q+" playout item"+(q===1?"":"s")+", "+l+" playlist"+(l===1?"":"s")+" and its fallback settings. Related homepage banners and incident history will be preserved but detached from this channel.\n\nThis cannot be undone.";
  if(!window.confirm(message))return;
  button.textContent="Deleting…";
  const operations=[
   ["program schedule",()=>client.from("crtv_programs").delete().eq("channel_id",id)],
   ["playout queue",()=>client.from("crtv_playout_schedule").delete().eq("channel_id",id)],
   ["playlists",()=>client.from("crtv_channel_playlists").delete().eq("channel_id",id)],
   ["fallback settings",()=>client.from("crtv_channel_fallbacks").delete().eq("channel_id",id)],
   ["live viewer sessions",()=>client.from("crtv_viewer_sessions").delete().eq("channel_id",id)],
   ["viewer heartbeats",()=>client.from("crtv_viewer_heartbeats").delete().eq("channel_id",id)],
   ["viewer count samples",()=>client.from("crtv_viewer_count_samples").delete().eq("channel_id",id)],
   ["homepage banner links",()=>client.from("crtv_hero_banners").update({channel_id:null}).eq("channel_id",id)],
   ["incident history links",()=>client.from("crtv_incidents").update({channel_id:null}).eq("channel_id",id)]
  ];
  for(const [label,run] of operations){const {error}=await run();if(error)throw new Error("Channel cleanup stopped while processing "+label+": "+error.message+". The channel itself was not deleted; refresh and retry after checking related records.");}
  const {data:deleted,error}=await client.from("crtv_channels").delete().eq("id",id).select("id").maybeSingle();
  if(error)throw error;
  if(!deleted)throw new Error("Supabase did not confirm channel deletion. Refresh the list and check administrator access.");
  await loadChannels();await loadPrograms();await loadPlayout();await loadBroadcastStatus();
  notice("CH "+channel.channel_number+" · "+channel.name+" deleted. Related schedules and playlists were removed; banners and incident history were retained.","ok");
 }catch(error){notice("Channel deletion failed: "+error.message,"error");}
 finally{button.disabled=false;button.textContent="Delete channel";}
}
function formatProgramRuntime(seconds){
 const value=Number(seconds);if(!Number.isFinite(value)||value<=0)return "Runtime not recorded";
 const h=Math.floor(value/3600),m=Math.floor((value%3600)/60),s=value%60;
 return h?h+"h "+m+"m "+String(s).padStart(2,"0")+"s":m+"m "+String(s).padStart(2,"0")+"s";
}
function renderVisualSchedule(programs){
 visualSchedulePrograms=programs||[];
 const host=$("#mc-visual-timeline");if(!host)return;
 const picker=$("#mc-day-picker");if(picker&&!picker.value)picker.value=visualScheduleDate;
 const start=new Date(visualScheduleDate+"T00:00:00"),end=new Date(start.getTime()+86400000),now=Date.now();
 const fmt=t=>new Date(t).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
 const rows=channels.filter(c=>c.is_active!==false).map(c=>{
  const items=visualSchedulePrograms.filter(p=>p.channel_id===c.id&&new Date(p.starts_at)<end&&new Date(p.ends_at)>start);
  const blocks=items.map(p=>{
   const ps=new Date(p.starts_at).getTime(),pe=new Date(p.ends_at).getTime(),left=Math.max(0,(ps-start.getTime())/86400000*100),right=Math.min(100,(pe-start.getTime())/86400000*100),width=Math.max(.25,right-left);
   const current=ps<=now&&pe>now;
   return '<article class="mc-schedule-block '+(p.is_published?'published':'draft')+(current?' current':'')+'" draggable="true" data-drag-program="'+esc(p.id)+'" style="left:'+left+'%;width:'+width+'%" title="'+esc(p.title)+' · '+esc(fmt(ps)+' – '+fmt(pe))+'"><b>'+esc(p.title)+'</b><small>'+esc(fmt(ps)+' – '+fmt(pe))+'</small><div class="mc-block-actions"><button type="button" class="mc-publish-toggle" data-publish-id="'+esc(p.id)+'">'+(p.is_published?'Unpublish':'Publish')+'</button></div></article>';
  }).join("");
  return '<div class="mc-schedule-row" data-drop-channel="'+esc(c.id)+'"><div class="mc-schedule-channel"><b>'+esc(c.channel_number)+'</b><span>'+esc(c.name)+'</span></div><div class="mc-schedule-track" data-track-channel="'+esc(c.id)+'">'+blocks+'</div></div>';
 }).join("");
 const axis=Array.from({length:24},(_,h)=>'<span style="left:'+(h/24*100)+'%">'+(h===0?'12 AM':h<12?h+' AM':h===12?'12 PM':h-12+' PM')+'</span>').join("");
 const count=visualSchedulePrograms.filter(p=>new Date(p.starts_at)<end&&new Date(p.ends_at)>start).length;
 host.innerHTML='<div class="mc-schedule-meta"><b>'+esc(start.toLocaleDateString([],{weekday:"long",month:"long",day:"numeric",year:"numeric"}))+'</b><span>'+count+' schedule entries · 24 hours · 48 half-hour slots</span></div><div class="mc-schedule-scroll"><div class="mc-schedule-canvas"><div class="mc-schedule-axis"><div>CHANNEL</div><div class="mc-schedule-axis-track">'+axis+'</div></div>'+rows+'</div></div>'+(count?'':'<p class="muted">No schedule entries for this date. Choose another day or add a program above.</p>');
 host.querySelectorAll("[data-drag-program]").forEach(block=>block.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",block.dataset.dragProgram);e.dataTransfer.effectAllowed="move";block.classList.add("dragging");}));
 host.querySelectorAll("[data-drag-program]").forEach(block=>block.addEventListener("dragend",()=>block.classList.remove("dragging")));
 host.querySelectorAll("[data-track-channel]").forEach(track=>{
  track.addEventListener("dragover",e=>{e.preventDefault();e.dataTransfer.dropEffect="move";track.classList.add("drop-target");});
  track.addEventListener("dragleave",()=>track.classList.remove("drop-target"));
  track.addEventListener("drop",async e=>{
   e.preventDefault();track.classList.remove("drop-target");
   const id=e.dataTransfer.getData("text/plain"),p=visualSchedulePrograms.find(x=>x.id===id);if(!p)return;
   const rect=track.getBoundingClientRect(),ratio=Math.max(0,Math.min(.9999,(e.clientX-rect.left)/rect.width));
   const minutes=Math.min(1410,Math.round(ratio*1440/30)*30),newStart=new Date(start.getTime()+minutes*60000),duration=new Date(p.ends_at)-new Date(p.starts_at),newEnd=new Date(newStart.getTime()+duration),channelId=track.dataset.trackChannel;
   if(newStart.getTime()===new Date(p.starts_at).getTime()&&channelId===p.channel_id)return;
   if(newEnd.getTime()<=newStart.getTime()){notice("Invalid schedule duration. Nothing was changed.","error");return;}
   const {data:conflicts,error:conflictError}=await client.from("crtv_programs").select("id,title").eq("channel_id",channelId).eq("is_published",true).neq("id",id).lt("starts_at",newEnd.toISOString()).gt("ends_at",newStart.toISOString()).limit(10);
   if(conflictError){notice("Could not validate schedule conflicts: "+conflictError.message,"error");return;}
   if(p.is_published&&conflicts?.length){notice("Move blocked: "+conflicts.map(x=>x.title).join(", ")+" already overlaps that channel and time. Choose another slot.","error");return;}
   if(!p.is_published&&conflicts?.length){notice("Draft moved with a warning: this slot overlaps published programming ("+conflicts.map(x=>x.title).join(", ")+"). Publish remains blocked until the conflict is resolved.","error");}
   const {error}=await client.from("crtv_programs").update({channel_id:channelId,starts_at:newStart.toISOString(),ends_at:newEnd.toISOString()}).eq("id",id);
   if(error){notice("Could not save moved program: "+error.message,"error");return;}
   notice("Schedule saved: "+p.title+" moved to "+(channels.find(c=>c.id===channelId)?.name||channelId)+" at "+newStart.toLocaleString()+".","ok");await loadPrograms();
  });
 });
 host.querySelectorAll(".mc-publish-toggle").forEach(btn=>btn.addEventListener("click",async()=>{
  const p=visualSchedulePrograms.find(x=>x.id===btn.dataset.publishId);if(!p)return;
  if(!p.is_published){const {data:conflicts,error:conflictError}=await client.from("crtv_programs").select("id,title").eq("channel_id",p.channel_id).eq("is_published",true).neq("id",p.id).lt("starts_at",p.ends_at).gt("ends_at",p.starts_at).limit(10);if(conflictError){notice("Could not validate publication conflicts: "+conflictError.message,"error");return;}if(conflicts?.length){notice("Cannot publish: overlaps "+conflicts.map(x=>x.title).join(", ")+". Resolve the conflict first.","error");return;}}
  const {error}=await client.from("crtv_programs").update({is_published:!p.is_published}).eq("id",p.id);if(error){notice("Could not update publication: "+error.message,"error");return;}notice(p.is_published?"Program unpublished from public EPG.":"Program published to public EPG.","ok");await loadPrograms();
 }));
}
function bindVisualScheduleControls(){
 const picker=$("#mc-day-picker");if(picker){picker.value=visualScheduleDate;picker.onchange=()=>{if(picker.value){visualScheduleDate=picker.value;renderVisualSchedule(visualSchedulePrograms);}};}
 $("#mc-day-prev")?.addEventListener("click",()=>{const d=new Date(visualScheduleDate+"T00:00:00");d.setDate(d.getDate()-1);visualScheduleDate=visualDayKey(d);renderVisualSchedule(visualSchedulePrograms);});
 $("#mc-day-next")?.addEventListener("click",()=>{const d=new Date(visualScheduleDate+"T00:00:00");d.setDate(d.getDate()+1);visualScheduleDate=d.toLocaleDateString("en-CA");renderVisualSchedule(visualSchedulePrograms);});
}
async function loadPrograms(){
 const {data,error}=await client.from("crtv_programs").select("id,title,description,starts_at,ends_at,channel_id,is_featured,is_published,video_id,youtube_channel_url,duration_seconds,crtv_channels(name,channel_number)").order("starts_at").limit(1000);
 if(error){$("#program-list").innerHTML='<p class="muted">Schedule table or runtime migration is not ready. Apply supabase/schema.sql and 20261221_program_episode_runtime.sql. '+esc(error.message)+'</p>';return;}
 const list=$("#program-list"),now=Date.now();
 const search=$("#program-search"),filter=$("#program-filter"),channelFilter=$("#program-channel-filter");
 if(channelFilter&&channelFilter.options.length===1){(data||[]).reduce((map,p)=>{const c=p.crtv_channels;if(c?.name)map.set(p.channel_id,c);return map;},new Map()).forEach((c,id)=>{const option=document.createElement("option");option.value=id;option.textContent=(c.channel_number?c.channel_number+" · ":"")+c.name;channelFilter.append(option);});}
 const paint=()=>{
  const q=(search?.value||"").trim().toLowerCase(),mode=filter?.value||"all",channel=channelFilter?.value||"all";
  const filtered=(data||[]).filter(p=>{
   const text=[p.title,p.description,p.crtv_channels?.name,p.crtv_channels?.channel_number].join(" ").toLowerCase();
   const start=new Date(p.starts_at).getTime(),end=new Date(p.ends_at).getTime();
   return (!q||text.includes(q))&&(channel==="all"||p.channel_id===channel)&&(mode==="all"||(mode==="upcoming"&&start>now)||(mode==="past"&&end<now)||(mode==="published"&&p.is_published)||(mode==="draft"&&!p.is_published));
  });
  list.innerHTML=filtered.map(p=>{
   const video=p.video_id?'<a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v='+encodeURIComponent(p.video_id)+'">Open episode ↗</a>':"No episode linked";
   return '<article class="channel-editor" data-program-id="'+esc(p.id)+'"><div class="channel-editor-head"><b>'+esc(p.crtv_channels?.channel_number)+' · '+esc(p.crtv_channels?.name)+' — '+esc(p.title)+'</b><span class="status">'+(p.is_published?'PUBLISHED':'DRAFT')+(p.is_featured?' · FEATURED':'')+'</span></div><p class="muted">'+new Date(p.starts_at).toLocaleString()+' – '+new Date(p.ends_at).toLocaleString()+'<br>Actual runtime: '+esc(formatProgramRuntime(p.duration_seconds))+' · '+video+'</p><div class="toolbar"><button class="btn edit-program" type="button">Edit entry</button><button class="btn toggle-publish" type="button">'+(p.is_published?'Unpublish':'Publish')+'</button><button class="btn delete-program" type="button">Delete schedule entry</button></div></article>';
  }).join("")||'<p class="muted">No matching schedule entries.</p>';
 };
 paint();
 renderVisualSchedule(data||[]);
 const applyProgramFilters=()=>{
  const q=(search?.value||"").trim().toLowerCase(),mode=filter?.value||"all",channel=channelFilter?.value||"all";
  list.querySelectorAll("[data-program-id]").forEach(card=>{
   const p=(data||[]).find(x=>x.id===card.dataset.programId);if(!p)return;
   const text=[p.title,p.description,p.crtv_channels?.name,p.crtv_channels?.channel_number].join(" ").toLowerCase();
   const start=new Date(p.starts_at).getTime(),end=new Date(p.ends_at).getTime();
   card.hidden=!!((q&&!text.includes(q))||(channel!=="all"&&p.channel_id!==channel)||(mode==="upcoming"&&start<=now)||(mode==="past"&&end>=now)||(mode==="published"&&!p.is_published)||(mode==="draft"&&p.is_published));
  });
 };
 [search,filter,channelFilter].forEach(el=>el?.addEventListener("input",applyProgramFilters));
 [filter,channelFilter].forEach(el=>el?.addEventListener("change",applyProgramFilters));
 list.querySelectorAll(".delete-program").forEach(button=>button.addEventListener("click",async()=>{
  const card=button.closest("[data-program-id]");if(!confirm("Delete this published guide entry? This does not delete the YouTube video."))return;
  button.disabled=true;const {error}=await client.from("crtv_programs").delete().eq("id",card.dataset.programId);
  if(error){button.disabled=false;notice("Could not delete schedule entry: "+error.message,"error");return;}
  notice("Schedule entry deleted. The YouTube episode remains untouched.","ok");await loadPrograms();
 }));
 list.querySelectorAll(".toggle-publish").forEach(button=>button.addEventListener("click",async()=>{
  const card=button.closest("[data-program-id]"),p=(data||[]).find(x=>x.id===card.dataset.programId);if(!p)return;
  button.disabled=true;const next=!p.is_published;
  const {error}=await client.from("crtv_programs").update({is_published:next}).eq("id",p.id);
  if(error){button.disabled=false;notice("Could not change publication status: "+error.message,"error");return;}
  notice(next?"Program published to the public guide.":"Program unpublished and hidden from the public guide.","ok");await loadPrograms();
 }));
 list.querySelectorAll(".edit-program").forEach(button=>button.addEventListener("click",()=>{
  const card=button.closest("[data-program-id]"),p=(data||[]).find(x=>x.id===card.dataset.programId);if(!p)return;
  const form=$("#program-form");form.dataset.editingId=p.id;
  $("#program-channel").value=p.channel_id;$("#program-title").value=p.title||"";
  $("#program-description").value=p.description||"";$("#program-start").value=localDateTimeInput(new Date(p.starts_at));
  $("#program-video").value=p.video_id||"";$("#program-video").dataset.videoId=p.video_id||"";$("#program-youtube-channel").value=p.youtube_channel_url||"";
  $("#program-runtime").dataset.seconds=String(p.duration_seconds||"");
  $("#program-runtime").value=p.duration_seconds?formatRuntime(p.duration_seconds):"";
  $("#program-end").value=localDateTimeInput(new Date(p.ends_at));
  $("#program-featured").checked=!!p.is_featured;
  $("#runtime-status").textContent=p.duration_seconds?"Saved verified runtime loaded. Fetch again if you change the episode.":"Runtime missing — fetch the YouTube runtime before saving.";
  $("#program-submit").textContent="Save schedule changes";$("#cancel-program-edit").hidden=false;
  form.scrollIntoView({behavior:"smooth",block:"start"});notice("Editing "+p.title+". Update the fields and save your changes.","ok");
 }));
}

async function loadPlayout(){
 const list=$("#playout-list");if(!list)return;
 const {data,error}=await client.from("crtv_playout_schedule").select("id,channel_id,title,source_type,source_id,starts_at,ends_at,priority,enabled,repeat_rule,crtv_channels(name,channel_number)").order("starts_at").limit(100);
 if(error){list.innerHTML='<p class="message error">Playout queue unavailable. Apply supabase/schema.sql and both 3.0 migrations, then confirm administrator permissions. '+esc(error.message)+'</p>';return;}
 list.innerHTML=(data||[]).map(p=>'<article class="channel-editor" data-playout-id="'+esc(p.id)+'"><div class="channel-editor-head"><b>'+esc(p.crtv_channels?.channel_number)+' · '+esc(p.crtv_channels?.name)+' — '+esc(p.title)+'</b><span class="status">'+(p.enabled?'ENABLED':'DISABLED')+'</span></div><p class="muted">'+esc(p.source_type)+' · '+esc(p.source_id)+'<br>'+new Date(p.starts_at).toLocaleString()+' – '+new Date(p.ends_at).toLocaleString()+' · Priority '+esc(p.priority)+(p.repeat_rule?' · Repeat: '+esc(p.repeat_rule):'')+'</p><div class="toolbar"><button class="btn toggle-playout" type="button">'+(p.enabled?'Disable':'Enable')+'</button><button class="btn delete-playout" type="button">Delete</button></div></article>').join("")||'<p class="muted">No playout items scheduled.</p>';
 list.querySelectorAll(".toggle-playout").forEach(b=>b.addEventListener("click",async()=>{const card=b.closest("[data-playout-id]");const item=(data||[]).find(x=>x.id===card.dataset.playoutId);const {error}=await client.from("crtv_playout_schedule").update({enabled:!item.enabled}).eq("id",item.id);if(error){notice(error.message,"error");return;}notice("Playout item updated.","ok");await loadPlayout();}));
 list.querySelectorAll(".delete-playout").forEach(b=>b.addEventListener("click",async()=>{const card=b.closest("[data-playout-id]");if(!confirm("Delete this playout queue item?"))return;const {error}=await client.from("crtv_playout_schedule").delete().eq("id",card.dataset.playoutId);if(error){notice(error.message,"error");return;}notice("Playout item deleted.","ok");await loadPlayout();}));
}



async function loadOutputReadiness(){
 const host=$("#output-readiness");if(!host)return;
 const {data,error}=await client.from("crtv_output_readiness").select("id,channel_id,output_type,readiness_status,diagnostic_message,checked_at,updated_at").order("output_type");
 if(error){host.innerHTML='<p class="message error">Output readiness records could not be loaded: '+esc(error.message)+'</p>';return;}
 const items=data||[],labels={youtube_live:"YouTube Live",website_hls:"Website HLS",cloudflare_r2:"Cloudflare R2",youtube_playlist:"YouTube Playlists"};
 const states=["not_configured","awaiting_credentials","ready_to_start","starting","live","degraded","offline","error"];
 const pretty=s=>String(s||"not_configured").replaceAll("_"," ").toUpperCase();
 host.innerHTML='<div class="output-readiness-intro"><div><b>OUTPUT READINESS & DIAGNOSTICS</b><p class="muted">Status is operator/worker reported. A saved “Live” status is not independently verified unless the worker also reports a fresh successful stream check.</p></div><span class="muted">'+items.length+' output records</span></div>'+
 channels.filter(c=>c.is_active!==false).map(ch=>{
  const outputs=["youtube_live","website_hls","cloudflare_r2","youtube_playlist"].map(type=>{
   const x=items.find(v=>v.channel_id===ch.id&&v.output_type===type);
   const status=x?.readiness_status||"not_configured";
   const reason=x?.diagnostic_message||"No diagnostic has been reported.";
   return '<article class="output-diagnostic" data-output-id="'+esc(x?.id||"")+'" data-channel-id="'+esc(ch.id)+'" data-output-type="'+type+'"><div class="output-diagnostic-head"><b>'+labels[type]+'</b><span class="output-state state-'+status+'">'+pretty(status)+'</span></div><label>READINESS STATUS<select class="output-status-select">'+states.map(v=>'<option value="'+v+'" '+(v===status?'selected':'')+'>'+pretty(v)+'</option>').join("")+'</select></label><label>DIAGNOSTIC / BLOCKER<textarea class="output-diagnostic-message" maxlength="1200" rows="2">'+esc(reason)+'</textarea></label><div class="output-diagnostic-foot"><small>'+(x?.checked_at?'Last checked '+new Date(x.checked_at).toLocaleString():'Not yet checked')+'</small><button class="btn output-save" type="button">Save diagnostic</button></div></article>';
  }).join("");
  return '<section class="output-channel"><div class="output-channel-head"><b>CH '+String(ch.channel_number).padStart(2,"0")+' · '+esc(ch.name)+'</b><span>'+outputs.length+' outputs tracked</span></div><div class="output-diagnostic-grid">'+outputs+'</div></section>';
 }).join("")||'<p class="muted">No active channels are available for output diagnostics.</p>';
 host.querySelectorAll(".output-save").forEach(button=>button.addEventListener("click",async()=>{
  const card=button.closest(".output-diagnostic"),channelId=card.dataset.channelId,type=card.dataset.outputType;
  const status=card.querySelector(".output-status-select").value,message=card.querySelector(".output-diagnostic-message").value.trim();
  if(!message){notice("Add a diagnostic explaining the output status before saving.","error");return;}
  button.disabled=true;const {data:{user}}=await client.auth.getUser();
  const {error:saveError}=await client.from("crtv_output_readiness").upsert({channel_id:channelId,output_type:type,readiness_status:status,diagnostic_message:message,checked_at:new Date().toISOString(),updated_at:new Date().toISOString(),updated_by:user?.id||null},{onConflict:"channel_id,output_type"});
  button.disabled=false;
  if(saveError){notice("Could not save output diagnostic: "+saveError.message,"error");return;}
  notice("Output readiness saved.","ok");await loadOutputReadiness();
 }));
}

async function loadBroadcastStatus(){
 const target=$("#broadcast-status");if(!target)return;
 await loadOutputReadiness();
 const {data,error}=await client.from("crtv_broadcast_state").select("channel_id,status,current_title,worker_id,worker_version,heartbeat_at,stream_checked_at,stream_ok,stream_detail,last_error").order("channel_id");
 if(error){target.innerHTML='<p class="message error">Broadcast telemetry tables are not ready. Apply the CrowRules TV 3.0 migration. '+esc(error.message)+'</p>';return;}
 const rows=data||[],byId=new Map(rows.map(x=>[x.channel_id,x]));
 // A scheduled YouTube video is actively airing in the channel player during its published time window.
 // This includes YouTube Premieres, which should count as LIVE even without an RTMP worker heartbeat.
 const nowIso=new Date().toISOString();
 const {data:airingPrograms,error:airingError}=await client.from("crtv_programs").select("channel_id,title,video_id,starts_at,ends_at").eq("is_published",true).not("video_id","is",null).lte("starts_at",nowIso).gt("ends_at",nowIso);
 const airingByChannel=new Map((airingPrograms||[]).map(p=>[p.channel_id,p]));
 if(airingError)console.warn("Could not load currently airing scheduled YouTube videos:",airingError.message);
 const {data:preflightRows}=await client.from("crtv_broadcast_events").select("created_at,severity,message,details").eq("event_type","schedule_preflight").order("created_at",{ascending:false}).limit(1);
 const latestPreflight=preflightRows?.[0];
 const {data:eventRows}=await client.from("crtv_broadcast_events").select("created_at,event_type,severity,message,channel_id").order("created_at",{ascending:false}).limit(12);
 const eventHtml='<article class="channel-editor"><div class="channel-editor-head"><b>Network Incident & Event Timeline</b><span class="status">'+(eventRows?.length||0)+' RECENT EVENTS</span></div>'+
  ((eventRows||[]).map(ev=>'<p class="muted"><b>'+esc(String(ev.severity||"info").toUpperCase())+' · '+esc(ev.event_type)+'</b> '+(ev.channel_id?' · '+esc(ev.channel_id):'')+'<br>'+esc(ev.message)+'<br>'+esc(new Date(ev.created_at).toLocaleString())+'</p>').join('')||'<p class="muted">No network events recorded yet.</p>')+'</article>';
 let preflightHtml='<article class="channel-editor"><div class="channel-editor-head"><b>24-Hour Programming Preflight</b><span class="status">AWAITING WORKER CHECK</span></div><p class="muted">The worker publishes a preflight report after it starts and checks every five minutes.</p></article>';
 if(latestPreflight){
  const details=latestPreflight.details||{},issues=Array.isArray(details.issues)?details.issues:[];
  const label=(details.error_count||0)+" errors · "+(details.warning_count||0)+" warnings";
  preflightHtml='<article class="channel-editor"><div class="channel-editor-head"><b>24-Hour Programming Preflight</b><span class="'+(latestPreflight.severity==="error"?"message error":"status")+'">'+esc(label)+'</span></div><p class="muted">'+esc(latestPreflight.message)+' · Checked '+new Date(latestPreflight.created_at).toLocaleString()+' · '+esc(details.checked_items??0)+' scheduled items</p>'+
   (issues.length?'<ul>'+issues.slice(0,12).map(issue=>'<li><b>'+esc(String(issue.severity||"").toUpperCase())+' · '+esc(issue.code)+'</b> — '+esc(issue.message)+' '+(issue.channel_id?"("+esc(issue.channel_id)+")":"")+'</li>').join("")+'</ul>':'<p class="muted">No preflight issues reported.</p>')+'</article>';
 }
 target.innerHTML=preflightHtml+eventHtml+channels.map(c=>{
  const s=byId.get(c.id),age=s?.heartbeat_at?Math.max(0,Math.floor((Date.now()-new Date(s.heartbeat_at).getTime())/1000)):null;
  const fresh=age!==null&&age<90;
  let detail={};try{detail=JSON.parse(s?.stream_detail||"{}");}catch{}
  const keyState=detail.youtube_key_configured===true?"Key configured":detail.youtube_key_configured===false?"Key missing":"Key not yet reported";
  const yt=detail.youtube_process==="running"?"FFmpeg RTMP process running (YouTube ingest not independently confirmed)":detail.youtube_process||detail.youtube||"Not started";
  const r2=detail.r2_manifest==="reachable"&&detail.r2_segment==="reachable"?"Manifest + media segment reachable":detail.r2_error||"Not verified";
  const stream=s?.stream_ok===true?"OUTPUTS HEALTHY":s?.stream_ok===false?"OUTPUT ISSUE":"OUTPUTS NOT CHECKED";
  const airing=airingByChannel.get(c.id);
  const scheduledVideoLive=!!airing?.video_id;
  const status=scheduledVideoLive?"ON AIR · SCHEDULED YOUTUBE VIDEO":!s?"NOT REGISTERED":!fresh?"STALE / OFFLINE":String(s.status||"offline").toUpperCase();
  const tone=scheduledVideoLive||fresh&&["on_air","fallback"].includes(s?.status)?"status":"muted";
  return '<article class="channel-editor"><div class="channel-editor-head"><b>CH '+esc(c.channel_number)+' · '+esc(c.name)+'</b><span class="'+tone+'">'+esc(status)+'</span></div><p class="muted">'+(scheduledVideoLive?'Now airing: '+esc(airing.title)+' · YouTube video/Premiere is counted as LIVE during its published schedule window.':s?.current_title?'Now: '+esc(s.current_title)+' · ':'')+esc(stream)+(age!==null?' · Heartbeat '+age+'s ago':' · No worker heartbeat')+(s?.worker_id?' · Worker '+esc(s.worker_id):'')+(s?.worker_version?' · v'+esc(s.worker_version):'')+'</p><p class="muted">YouTube key: '+esc(keyState)+' · Output: '+esc(yt)+'<br>Website HLS process: '+esc(detail.hls_process||detail.hls||'Not started')+' · R2: '+esc(r2)+(detail.hls_url?'<br><a href="'+esc(detail.hls_url)+'" target="_blank" rel="noopener">Open public HLS manifest ↗</a>':'')+'</p>'+(s?.last_error?'<p class="message error">'+esc(s.last_error)+'</p>':'')+'</article>';
 }).join("")||'<p class="muted">No channels configured.</p>';
}
function renderAnalytics({programs,events,queue,states,viewerSessions=[],activeSessions=[],viewerSamples=[],days}){
 const host=$("#analytics-content");if(!host)return;
 const now=Date.now(),cutoff=now-days*86400000,activeCutoff=now-75000;
 const totalSessions=(viewerSessions||[]).filter(x=>new Date(x.started_at).getTime()>=cutoff);
 const currentTotal=activeSessions.length;
 const currentChannels=channels.filter(c=>activeSessions.some(x=>x.channel_id===c.id)).length;
 const totalWatchMinutes=(viewerSamples||[]).reduce((sum,x)=>sum+(Number(x.viewer_minutes)||0),0);
 const viewerBins=Array.from({length:days===7?7:14},(_,i)=>{const span=days/(days===7?7:14),start=cutoff+i*span*86400000,end=start+span*86400000,startDay=new Date(start).toISOString().slice(0,10),endDay=new Date(end).toISOString().slice(0,10);const rows=(viewerSamples||[]).filter(x=>x.sample_day>=startDay&&x.sample_day<endDay);return {label:new Date(start).toLocaleDateString([],{month:"short",day:"numeric"}),peak:rows.reduce((m,x)=>Math.max(m,Number(x.peak_viewers)||0),0)};});
 const viewerMax=Math.max(1,...viewerBins.map(x=>x.peak));
 const viewerBars=viewerBins.map(x=>'<div class="analytics-bar-col"><b>'+x.peak+'</b><i style="height:'+Math.max(3,x.peak/viewerMax*100)+'%"></i><small>'+esc(x.label)+'</small></div>').join("");
 const viewerRows=channels.map(c=>{const current=activeSessions.filter(x=>x.channel_id===c.id).length;const samples=(viewerSamples||[]).filter(x=>x.channel_id===c.id);const peak=samples.length?Math.max(...samples.map(x=>Number(x.peak_viewers)||0)):null;const sessions=totalSessions.filter(x=>x.channel_id===c.id).length;const minutes=(viewerSamples||[]).filter(x=>x.channel_id===c.id).reduce((sum,x)=>sum+(Number(x.viewer_minutes)||0),0);return '<tr><td><b>CH '+esc(c.channel_number)+' · '+esc(c.name)+'</b></td><td><span class="viewer-live-count">'+current+'</span></td><td>'+(peak===null?'Collecting':peak)+'</td><td>'+sessions+'</td><td>'+((minutes/60).toFixed(1))+'h</td></tr>';}).join("");
 const audienceHtml='<section class="audience-dashboard"><div class="audience-heading"><div><span class="audience-kicker">LIVE AUDIENCE INTELLIGENCE</span><h3>Current Viewers by Channel</h3><p>Active channel-player sessions · realtime heartbeat updates with automatic fallback · inactive sessions expire after 75 seconds.</p></div><span class="audience-live-indicator"><i></i> LIVE COUNTS</span></div><div class="analytics-kpis audience-kpis"><article><small>CURRENT VIEWERS</small><b>'+currentTotal+'</b><span>Across all channels</span></article><article><small>CHANNELS WITH VIEWERS</small><b>'+currentChannels+'</b><span>Out of '+channels.length+' channels</span></article><article><small>VIEWING SESSIONS</small><b>'+totalSessions.length+'</b><span>Started in last '+days+' days</span></article><article><small>EST. WATCH TIME</small><b>'+(totalWatchMinutes/60).toFixed(1)+'h</b><span>Sampled audience-hours estimate</span></article></div><div class="analytics-grid"><section class="analytics-card"><h3>Audience by channel</h3><p class="muted">Live session counts and selected-period audience activity.</p><div class="analytics-table-wrap"><table class="analytics-table"><thead><tr><th>CHANNEL</th><th>NOW</th><th>PEAK</th><th>SESSIONS</th><th>WATCH TIME</th></tr></thead><tbody>'+viewerRows+'</tbody></table></div></section><section class="analytics-card"><h3>Concurrent viewer trend</h3><p class="muted">Highest single-channel daily peak from five-minute audience samples.</p><div class="analytics-bars">'+viewerBars+'</div></section></div><p class="muted analytics-foot">Counts represent active browser sessions with the channel player page open, not independently verified YouTube playback. One tab counts as one session. Viewer sessions are pseudonymous; no name, email, IP address or account profile is collected.</p></section>';

 const recent=(programs||[]).filter(p=>new Date(p.starts_at).getTime()>=cutoff&&new Date(p.starts_at).getTime()<=now);
 const published=recent.filter(p=>p.is_published);
 const hours=published.reduce((n,p)=>n+Math.max(0,(Math.min(now,new Date(p.ends_at).getTime())-Math.max(cutoff,new Date(p.starts_at).getTime()))/3600000),0);
 const live=(states||[]).filter(s=>s.heartbeat_at&&now-new Date(s.heartbeat_at).getTime()<90000&&["on_air","fallback"].includes(s.status)).length;
 const enabled=(queue||[]).filter(q=>q.enabled&&new Date(q.ends_at).getTime()>now).length;
 const errorEvents=(events||[]).filter(e=>e.severity==="error").length;
 const bins=days===7?7:14,span=days/bins;
 const dayRows=Array.from({length:bins},(_,i)=>{const d=new Date(cutoff+i*span*86400000);d.setHours(0,0,0,0);const next=new Date(d.getTime()+span*86400000);return {label:d.toLocaleDateString([],{month:"short",day:"numeric"}),count:published.filter(p=>new Date(p.starts_at)>=d&&new Date(p.starts_at)<next).length};});
 const max=Math.max(1,...dayRows.map(x=>x.count));
 const bars=dayRows.map(x=>'<div class="analytics-bar-col"><b>'+x.count+'</b><i style="height:'+Math.max(4,x.count/max*100)+'%"></i><small>'+esc(x.label)+'</small></div>').join("");
 const channelRows=channels.map(c=>{const items=published.filter(p=>p.channel_id===c.id),mins=items.reduce((n,p)=>n+Math.max(0,(Math.min(now,new Date(p.ends_at).getTime())-Math.max(cutoff,new Date(p.starts_at).getTime()))/60000),0),whole=Math.floor(mins/60),remaining=Math.round(mins-whole*60);return '<tr><td>CH '+esc(c.channel_number)+' · '+esc(c.name)+'</td><td>'+items.length+'</td><td>'+whole+'h '+remaining+'m</td></tr>';}).join("");
 const eventRows=(events||[]).slice(0,10).map(e=>{const ch=channels.find(c=>c.id===e.channel_id);return '<tr><td>'+new Date(e.created_at).toLocaleString()+'</td><td>'+(ch?'CH '+esc(ch.channel_number)+' · '+esc(ch.name):'Network-wide')+'</td><td><span class="event-severity" data-severity="'+esc(e.severity||"info")+'">'+esc(String(e.severity||"info").toUpperCase())+'</span></td><td>'+esc(e.event_type||"Event")+'</td><td>'+esc(e.message||"—")+'</td></tr>';}).join("");
 host.innerHTML=audienceHtml+'<div class="analytics-kpis"><article><small>PUBLISHED PROGRAMS</small><b>'+published.length+'</b><span>Started in selected period</span></article><article><small>PROGRAMMING HOURS</small><b>'+hours.toFixed(1)+'h</b><span>Published airtime elapsed</span></article><article><small>HEALTHY LIVE CHANNELS</small><b>'+live+' / '+channels.filter(c=>c.is_active!==false).length+'</b><span>Fresh worker heartbeat</span></article><article><small>ACTIVE PLAYOUT ITEMS</small><b>'+enabled+'</b><span>Enabled and not yet ended</span></article><article><small>ERROR EVENTS</small><b>'+errorEvents+'</b><span>Latest '+events.length+' events loaded</span></article></div><div class="analytics-grid"><section class="analytics-card"><h3>Publishing activity</h3><p class="muted">Published program starts by day · '+days+' day window</p><div class="analytics-bars">'+bars+'</div></section><section class="analytics-card"><h3>Channel programming</h3><p class="muted">Published schedule entries and elapsed airtime</p><div class="analytics-table-wrap"><table class="analytics-table"><thead><tr><th>CHANNEL</th><th>PROGRAMS</th><th>AIRTIME</th></tr></thead><tbody>'+channelRows+'</tbody></table></div></section></div><section class="analytics-card analytics-events"><h3>Recent network events</h3><p class="muted">Latest broadcast events in the selected reporting window.</p><div class="analytics-table-wrap"><table class="analytics-table"><thead><tr><th>TIME</th><th>SCOPE</th><th>LEVEL</th><th>EVENT</th><th>DETAIL</th></tr></thead><tbody>'+(eventRows||'<tr><td colspan="5">No recent events recorded.</td></tr>')+'</tbody></table></div></section><p class="muted analytics-foot">Operational analytics from schedule, playout, broadcast health, and privacy-safe channel viewing sessions.</p>';
}
async function loadAnalytics(){
 const host=$("#analytics-content");if(!host||!client)return;
 const requestId=++analyticsRequestId;
 if(!host.dataset.loaded)host.innerHTML='<p class="muted">Collecting network analytics…</p>';
 const days=Number($("#analytics-range")?.value)||30,cutoff=new Date(Date.now()-days*86400000).toISOString();
 const activeCutoffIso=new Date(Date.now()-75000).toISOString();
 const [p,e,q,s,v,h]=await Promise.all([
  client.from("crtv_programs").select("id,channel_id,starts_at,ends_at,is_published").gte("starts_at",cutoff).order("starts_at",{ascending:false}).limit(1000),
  client.from("crtv_broadcast_events").select("channel_id,severity,event_type,message,created_at").gte("created_at",cutoff).order("created_at",{ascending:false}).limit(500),
  client.from("crtv_playout_schedule").select("id,enabled,ends_at").gte("ends_at",new Date().toISOString()).limit(500),
  client.from("crtv_broadcast_state").select("channel_id,status,heartbeat_at"),
  client.from("crtv_viewer_sessions").select("session_id,channel_id,started_at,ended_at").gte("started_at",cutoff).order("started_at",{ascending:false}).limit(10000),
  client.from("crtv_viewer_heartbeats").select("session_id,channel_id,seen_at").gte("seen_at",activeCutoffIso).order("seen_at",{ascending:false}).limit(5000)
 ]);
 const failure=[p,e,q,s,v,h].find(x=>x.error);
 if(requestId!==analyticsRequestId)return;
 if(failure){host.innerHTML='<p class="message error">Analytics could not load: '+esc(failure.error.message)+'</p>';return;}
 const viewerSessions=v.data||[],activeHeartbeatMap=new Map();
 (h.data||[]).forEach(row=>{if(!activeHeartbeatMap.has(row.session_id))activeHeartbeatMap.set(row.session_id,row);});
 const openSessionIds=new Set(viewerSessions.filter(session=>!session.ended_at).map(session=>session.session_id));
 const activeSessions=[...activeHeartbeatMap.values()].filter(session=>openSessionIds.has(session.session_id)),nowMs=Date.now();
 const activeCounts=new Map(channels.map(c=>[c.id,0]));
 activeSessions.forEach(session=>activeCounts.set(session.channel_id,(activeCounts.get(session.channel_id)||0)+1));
 const sampleAt=new Date(Math.floor(nowMs/300000)*300000).toISOString();
 const snapshots=channels.map(c=>({channel_id:c.id,sample_at:sampleAt,viewer_count:activeCounts.get(c.id)||0}));
 if(snapshots.length){const {error:sampleError}=await client.from("crtv_viewer_count_samples").upsert(snapshots,{onConflict:"channel_id,sample_at",ignoreDuplicates:true});if(sampleError)console.warn("Viewer count snapshot could not be saved:",sampleError.message);}
 const {data:viewerSamples,error:viewerSampleError}=await client.from("crtv_viewer_daily_analytics").select("channel_id,sample_day,peak_viewers,viewer_minutes,sample_count").gte("sample_day",cutoff.slice(0,10)).order("sample_day",{ascending:true}).limit(1000);
 if(viewerSampleError)console.warn("Viewer history could not be loaded:",viewerSampleError.message);
 if(Date.now()-lastViewerCleanup>300000){
  lastViewerCleanup=Date.now();
  const staleHeartbeatCutoff=new Date(Date.now()-120000).toISOString();
  const retentionCutoff=new Date(Date.now()-90*86400000).toISOString();
  Promise.all([
   client.from("crtv_viewer_heartbeats").delete().lt("seen_at",staleHeartbeatCutoff),
   client.from("crtv_viewer_sessions").delete().lt("started_at",retentionCutoff),
   client.from("crtv_viewer_count_samples").delete().lt("sample_at",retentionCutoff)
  ]).then(results=>results.forEach(result=>{if(result.error)console.warn("Viewer analytics retention cleanup failed:",result.error.message);}));
 }
 if(requestId!==analyticsRequestId)return;
 lastAudienceExport={channels:channels.map(c=>{const current=activeSessions.filter(x=>x.channel_id===c.id).length;const samples=(viewerSamples||[]).filter(x=>x.channel_id===c.id);return {channel_number:c.channel_number,channel:c.name,current_viewers:current,peak_viewers:samples.length?Math.max(...samples.map(x=>Number(x.peak_viewers)||0)):0,sessions:viewerSessions.filter(x=>x.channel_id===c.id).length,estimated_watch_hours:(samples.reduce((sum,x)=>sum+(Number(x.viewer_minutes)||0),0)/60).toFixed(2)};})};
 renderAnalytics({programs:p.data||[],events:e.data||[],queue:q.data||[],states:s.data||[],viewerSessions,activeSessions,viewerSamples:viewerSamples||[],days});
 host.dataset.loaded="true";const updated=$("#analytics-updated");if(updated)updated.textContent="Updated "+new Date().toLocaleTimeString();
}

let tvMemberRows=[];
function tvMemberIsActive(row,now=Date.now()){return ["active","trialing"].includes(String(row.status||"").toLowerCase())&&(!row.ends_at||new Date(row.ends_at).getTime()>now);}
function renderTvMembers(rows,days){
 const host=$("#tv-member-content");if(!host)return;
 const now=Date.now(),active=rows.filter(r=>tvMemberIsActive(r,now)),rangeCutoff=now-days*86400000;
 const recent=rows.filter(r=>new Date(r.created_at||r.started_at||0).getTime()>=rangeCutoff);
 const statusCounts=new Map();rows.forEach(r=>{const s=String(r.status||"unknown").toLowerCase();statusCounts.set(s,(statusCounts.get(s)||0)+1);});
 const bins=Array.from({length:days===7?7:14},(_,i)=>{const n=days===7?7:14,span=days/n,start=rangeCutoff+i*span*86400000,end=start+span*86400000;return {label:new Date(start).toLocaleDateString([],{month:"short",day:"numeric"}),count:rows.filter(r=>{const t=new Date(r.created_at||r.started_at||0).getTime();return t>=start&&t<end;}).length};});
 const max=Math.max(1,...bins.map(x=>x.count));
 const bars=bins.map(x=>'<span><b>'+x.count+'</b><i style="height:'+Math.max(3,x.count/max*100)+'%"></i><small>'+esc(x.label)+'</small></span>').join("");
 const byPlan=new Map();active.forEach(r=>{const name=r.plan_name||r.plan_key||"Unassigned";byPlan.set(name,(byPlan.get(name)||0)+1);});
 const planRows=[...byPlan].map(([name,count])=>'<tr><td>'+esc(name)+'</td><td>'+count+'</td></tr>').join("")||'<tr><td colspan="2">No active TV memberships.</td></tr>';
 const statusOptions=['all',...new Set(rows.map(r=>String(r.status||'unknown').toLowerCase()))].map(s=>'<option value="'+esc(s)+'">'+(s==='all'?'All statuses':esc(s.toUpperCase()))+'</option>').join("");
 host.innerHTML='<div class="tv-member-kpis"><article><small>ACTIVE TV MEMBERS</small><b>'+active.length+'</b><span>Active or trialing · not expired</span></article><article><small>ALL TV MEMBERSHIPS</small><b>'+rows.length+'</b><span>Every status · TV division only</span></article><article><small>NEW IN SELECTED PERIOD</small><b>'+recent.length+'</b><span>Created in last '+days+' days</span></article><article><small>ACTIVE SHARE</small><b>'+(rows.length?(active.length/rows.length*100).toFixed(1):'0.0')+'%</b><span>Of recorded TV memberships</span></article></div><div class="tv-member-grid"><section class="tv-member-card"><h3>TV membership growth</h3><p class="muted">New CrowRules TV memberships by day/interval, based on subscription creation date.</p><div class="tv-member-chart">'+bars+'</div></section><section class="tv-member-card"><h3>Active members by plan</h3><p class="muted">Current active/trialing TV memberships.</p><div class="tv-member-table-wrap"><table class="tv-member-table"><thead><tr><th>PLAN</th><th>ACTIVE MEMBERS</th></tr></thead><tbody>'+planRows+'</tbody></table></div><p class="muted" style="margin-top:10px">Status totals: '+[...statusCounts].map(([s,n])=>esc(s)+': '+n).join(' · ')+'</p></section></div><div class="tv-member-tools"><input id="tv-member-search" type="search" placeholder="Search name or username…" aria-label="Search TV members"><select id="tv-member-status-filter" aria-label="Filter member status">'+statusOptions+'</select><span id="tv-member-results" class="muted"></span></div><div class="tv-member-table-wrap"><table class="tv-member-table"><thead><tr><th>MEMBER</th><th>USERNAME</th><th>PLAN</th><th>STATUS</th><th>JOINED</th><th>ENDS</th></tr></thead><tbody id="tv-member-table-body"></tbody></table></div><p class="muted tv-member-foot">Member records are sourced only from membership_subscriptions where site_key = tv. Active totals include active/trialing records whose end date has not passed. This panel does not expose email addresses or podcasting membership records.</p>';
 const search=$("#tv-member-search"),filter=$("#tv-member-status-filter"),body=$("#tv-member-table-body"),result=$("#tv-member-results");
 const draw=()=>{const term=search.value.trim().toLowerCase(),status=filter.value;const filtered=rows.filter(r=>(status==='all'||String(r.status||'unknown').toLowerCase()===status)&&(!term||String(r.display_name||'').toLowerCase().includes(term)||String(r.username||'').toLowerCase().includes(term)));result.textContent=filtered.length+' of '+rows.length+' members';body.innerHTML=filtered.length?filtered.map(r=>'<tr><td><b>'+esc(r.display_name||'CrowRules TV member')+'</b></td><td>'+(r.username?'@'+esc(r.username):'—')+'</td><td>'+esc(r.plan_name||r.plan_key||'—')+'</td><td><span class="tv-member-status '+esc(String(r.status||'').toLowerCase())+'">'+esc(r.status||'Unknown')+'</span></td><td>'+((r.created_at||r.started_at)?new Date(r.created_at||r.started_at).toLocaleDateString():'—')+'</td><td>'+(r.ends_at?new Date(r.ends_at).toLocaleDateString():'No end date')+'</td></tr>').join(''):'<tr><td colspan="6">No matching TV members.</td></tr>';};
 search.addEventListener('input',draw);filter.addEventListener('change',draw);draw();
}
async function loadTvMembers(){
 const host=$("#tv-member-content");if(!host||!client)return;
 host.innerHTML='<p class="muted">Loading CrowRules TV membership records…</p>';
 const {data:subs,error}=await client.from('membership_subscriptions').select('id,user_id,plan_id,status,started_at,ends_at,created_at,site_key').eq('site_key','tv').order('created_at',{ascending:false}).limit(5000);
 if(error){host.innerHTML='<p class="message error">TV member records could not load: '+esc(error.message)+'. Confirm the network_admin/network_owner membership read policy is enabled.</p>';return;}
 const rows=subs||[],userIds=[...new Set(rows.map(r=>r.user_id).filter(Boolean))],planIds=[...new Set(rows.map(r=>r.plan_id).filter(Boolean))];
 const [profilesResult,plansResult]=await Promise.all([
  userIds.length?client.from('membership_profiles').select('id,display_name,username').in('id',userIds):Promise.resolve({data:[],error:null}),
  planIds.length?client.from('membership_plans').select('id,plan_key,name').in('id',planIds):Promise.resolve({data:[],error:null})
 ]);
 const failed=profilesResult.error||plansResult.error;if(failed){host.innerHTML='<p class="message error">Member details could not load: '+esc(failed.message)+'</p>';return;}
 const profiles=new Map((profilesResult.data||[]).map(p=>[p.id,p])),plans=new Map((plansResult.data||[]).map(p=>[p.id,p]));
 tvMemberRows=rows.map(r=>({...r,...(profiles.get(r.user_id)||{}),...(plans.get(r.plan_id)||{})}));
 renderTvMembers(tvMemberRows,Number($("#analytics-range")?.value)||30);
}
function exportTvMembersCsv(){
 if(!tvMemberRows.length){notice('No TV member records are loaded to export.','error');return;}
 const columns=['display_name','username','plan_name','plan_key','status','started_at','created_at','ends_at'];
 const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const csv=[columns.join(','),...tvMemberRows.map(r=>columns.map(k=>quote(r[k])).join(','))].join('\\r\n');
 const url=URL.createObjectURL(new Blob(['\\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='crowrules-tv-members-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);notice('CrowRules TV member CSV exported.','ok');
}
function exportAudienceCsv(){
 if(!lastAudienceExport?.channels?.length){notice("Audience data is not ready to export. Refresh analytics first.","error");return;}
 const columns=["channel_number","channel","current_viewers","peak_viewers","sessions","estimated_watch_hours"];
 const quote=value=>'"'+String(value??"").replace(/"/g,'""')+'"';
 const csv=[columns.join(","),...lastAudienceExport.channels.map(row=>columns.map(key=>quote(row[key])).join(","))].join("\r\n");
 const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download="crowrules-tv-audience-"+new Date().toISOString().slice(0,10)+".csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
 notice("Audience CSV exported.","ok");
}
function renderPerformance({samples,events,incidents,states,days}){
 const host=$("#performance-content");if(!host)return;
 const now=Date.now(),active=channels.filter(c=>c.is_active!==false);
 const byChannel=active.map(c=>{
  const rows=(samples||[]).filter(s=>s.channel_id===c.id);
  const total=rows.reduce((n,s)=>n+Number(s.sample_count||0),0);
  const healthy=rows.reduce((n,s)=>n+Number(s.healthy_count||0),0);
  const pct=total>=10?healthy/total*100:null;
  const interruptions=(events||[]).filter(e=>e.channel_id===c.id&&e.event_type==="broadcast_state_changed"&&e.severity==="error").length;
  return {c,rows,total,healthy,pct,interruptions};
 });
 const allSamples=(samples||[]).reduce((n,s)=>n+Number(s.sample_count||0),0);
 const healthySamples=(samples||[]).reduce((n,s)=>n+Number(s.healthy_count||0),0);
 const uptime=allSamples>=60?healthySamples/allSamples*100:null;
 const outageEvents=(events||[]).filter(e=>e.event_type==="broadcast_state_changed"&&e.severity==="error");
 const open=(incidents||[]).filter(i=>i.status!=="resolved").length;
 const daysCount=days===7?7:days===30?14:18,span=days/daysCount;
 const bins=Array.from({length:daysCount},(_,i)=>{const start=now-days*86400000+i*span*86400000,end=start+span*86400000,startDay=new Date(start).toISOString().slice(0,10),endDay=new Date(end).toISOString().slice(0,10);const n=(samples||[]).filter(s=>s.sample_day>=startDay&&s.sample_day<endDay).reduce((sum,s)=>sum+Number(s.unhealthy_count||0),0);return {label:new Date(start).toLocaleDateString([],{month:"short",day:"numeric"}),n};});
 const max=Math.max(1,...bins.map(x=>x.n));
 const table=byChannel.map(x=>'<tr><td>CH '+esc(x.c.channel_number)+' · '+esc(x.c.name)+'</td><td>'+(x.pct===null?'Collecting history':x.pct.toFixed(2)+'%')+'</td><td><div class="reliability-track"><i style="width:'+(x.pct===null?0:x.pct)+'%"></i></div></td><td>'+x.interruptions+'</td><td>'+x.total+'</td></tr>').join("");
 const bars=bins.map(x=>'<span><b>'+x.n+'</b><i style="height:'+Math.max(2,x.n/max*100)+'%"></i><small>'+esc(x.label)+'</small></span>').join("");
 const uptimeLabel=uptime===null?"Collecting data":uptime.toFixed(2)+"%";
 const workerRows=active.map(c=>{const state=(states||[]).find(s=>s.channel_id===c.id),age=state?.heartbeat_at?Math.max(0,Math.floor((now-new Date(state.heartbeat_at).getTime())/1000)):null,fresh=age!==null&&age<90,stream=state?.stream_ok===true,healthy=fresh&&stream&&["on_air","fallback"].includes(state?.status),label=!state?"No state record":!fresh?"Heartbeat stale":!stream?"Output check failing":healthy?"Healthy":String(state.status||"Unknown").replace(/_/g," ");return '<tr><td>CH '+esc(c.channel_number)+' · '+esc(c.name)+'</td><td>'+esc(String(state?.status||"not reported").replace(/_/g," ").toUpperCase())+'</td><td><span class="event-severity" data-severity="'+(healthy?"info":"warning")+'">'+esc(label.toUpperCase())+'</span></td><td>'+(age===null?"Never":age<60?age+"s ago":Math.floor(age/60)+"m ago")+'</td></tr>';}).join("");
 host.innerHTML='<div class="performance-kpis"><article><small>SAMPLED NETWORK UPTIME</small><b>'+uptimeLabel+'</b><span>'+(uptime===null?"Waiting for 60 recorded samples":"Based on "+allSamples+" samples in selected window")+'</span></article><article><small>STREAM INTERRUPTIONS</small><b>'+outageEvents.length+'</b><span>Recorded unhealthy state transitions</span></article><article><small>OPEN INCIDENTS</small><b>'+open+'</b><span>Not yet resolved</span></article><article><small>HEALTH SAMPLES</small><b>'+allSamples+'</b><span>Last '+days+' days · aggregated health samples</span></article></div><section class="performance-card"><h3>Live worker & output health</h3><p class="muted">Current snapshot from each channel worker. A heartbeat is fresh for 90 seconds; a channel is healthy only when it is on-air or using fallback and its output check passes.</p><div class="analytics-table-wrap"><table class="performance-table"><thead><tr><th>CHANNEL</th><th>WORKER STATE</th><th>HEALTH</th><th>LAST HEARTBEAT</th></tr></thead><tbody>'+workerRows+'</tbody></table></div></section><div class="performance-grid"><section class="performance-card"><h3>Historical channel reliability</h3><p class="muted">Reliability is based on stored health samples, not a live guess. Channels with too little history are marked as collecting data.</p><div class="analytics-table-wrap"><table class="performance-table"><thead><tr><th>CHANNEL</th><th>RELIABILITY</th><th>LEVEL</th><th>INTERRUPTIONS</th><th>SAMPLES</th></tr></thead><tbody>'+table+'</tbody></table></div></section><section class="performance-card"><h3>Unhealthy sample trend</h3><p class="muted">Number of unhealthy samples per interval in the selected window.</p><div class="performance-bars">'+bars+'</div></section></div><p class="muted analytics-foot">Window: last '+days+' days. Uptime is sample-based, not continuous second-by-second monitoring. Historical reliability is withheld until at least 10 samples per channel and 60 samples network-wide are collected.</p>';
 const list=$("#incident-list");if(!list)return;
 list.innerHTML=(incidents||[]).length?(incidents||[]).map(i=>{const ch=channels.find(c=>c.id===i.channel_id);return '<article class="incident-row" data-severity="'+esc(i.severity)+'" data-status="'+esc(i.status)+'"><div class="incident-head"><b>'+esc(i.title)+'</b><span class="pill">'+esc(i.severity.toUpperCase())+' · '+esc(i.status.toUpperCase())+'</span></div><p class="muted">'+esc(i.description)+'</p><div class="incident-meta">'+esc(ch?('CH '+ch.channel_number+' · '+ch.name):'Network-wide / Unassigned')+' · Opened '+new Date(i.opened_at).toLocaleString()+(i.resolved_at?' · Resolved '+new Date(i.resolved_at).toLocaleString():'')+'</div><div class="incident-controls"><select data-incident-status="'+esc(i.id)+'"><option value="open" '+(i.status==="open"?"selected":"")+'>Open</option><option value="investigating" '+(i.status==="investigating"?"selected":"")+'>Investigating</option><option value="monitoring" '+(i.status==="monitoring"?"selected":"")+'>Monitoring</option><option value="resolved" '+(i.status==="resolved"?"selected":"")+'>Resolved</option></select><input data-incident-notes="'+esc(i.id)+'" maxlength="2000" placeholder="Resolution / investigation notes" value="'+esc(i.resolution_notes||"")+'"><button class="btn save-incident" data-save-incident="'+esc(i.id)+'" type="button">Save update</button></div></article>';}).join(""):'<p class="muted">No incidents have been reported in this period.</p>';
 list.querySelectorAll("[data-save-incident]").forEach(btn=>btn.addEventListener("click",async()=>{const id=btn.dataset.saveIncident,status=list.querySelector('[data-incident-status="'+id+'"]').value,notes=list.querySelector('[data-incident-notes="'+id+'"]').value.trim();btn.disabled=true;const resolved=status==="resolved";const {error}=await client.from("crtv_incidents").update({status,resolution_notes:notes||null,resolved_at:resolved?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("id",id);btn.disabled=false;if(error){notice("Incident update failed: "+error.message,"error");return;}notice("Incident updated.","ok");await loadPerformance();}));
}
async function loadPerformance(){
 const host=$("#performance-content");if(!host||!client)return;
 const days=Number($("#analytics-range")?.value)||30,cutoff=new Date(Date.now()-days*86400000).toISOString();
 const [h,e,i,s]=await Promise.all([
  client.from("crtv_broadcast_health_daily").select("channel_id,sample_day,sample_count,healthy_count,unhealthy_count").gte("sample_day",cutoff.slice(0,10)).order("sample_day",{ascending:true}).limit(1000),
  client.from("crtv_broadcast_events").select("channel_id,event_type,severity,message,created_at").gte("created_at",cutoff).order("created_at",{ascending:false}).limit(2000),
  client.from("crtv_incidents").select("id,channel_id,title,description,severity,status,opened_at,updated_at,resolved_at,resolution_notes").order("opened_at",{ascending:false}).limit(500),
  client.from("crtv_broadcast_state").select("channel_id,status,heartbeat_at,stream_ok")
 ]);
 const failed=[h,e,i,s].find(x=>x.error);
 if(failed){host.innerHTML='<p class="message error">Performance data could not load: '+esc(failed.error.message)+'</p>';const stamp=$("#performance-updated");if(stamp)stamp.textContent="Refresh failed";return;}
 renderPerformance({samples:h.data||[],events:e.data||[],incidents:i.data||[],states:s.data||[],days});
 const stamp=$("#performance-updated");if(stamp)stamp.textContent="Updated "+new Date().toLocaleTimeString();
}
let audienceRealtimeChannel=null,audienceRefreshTimer=null;
function startAudienceRealtime(){
 if(!client||audienceRealtimeChannel)return;
 const channel=client.channel("crtv-mission-control-audience").on("postgres_changes",{event:"INSERT",schema:"public",table:"crtv_viewer_heartbeats"},()=>{
  clearTimeout(audienceRefreshTimer);
  audienceRefreshTimer=setTimeout(()=>loadAnalytics(),350);
 }).subscribe(status=>{const indicator=$("#analytics-realtime-status");if(indicator){indicator.dataset.state=status==="SUBSCRIBED"?"connected":(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status)?"error":"connecting");indicator.textContent=status==="SUBSCRIBED"?"REALTIME CONNECTED":(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status)?"POLLING FALLBACK":"CONNECTING");}if(status==="SUBSCRIBED")console.info("Mission Control audience realtime connected.");else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED")console.warn("Audience realtime unavailable; polling fallback remains active.");});
 audienceRealtimeChannel=channel;
}
let playlistSubmissionRows=[];
function renderPlaylistSubmissions(){
 const host=$("#playlist-submission-list");if(!host)return;
 const query=($("#playlist-submission-search")?.value||"").trim().toLowerCase();
 const filter=$("#playlist-submission-filter")?.value||"all";
 const rows=playlistSubmissionRows.filter(r=>(filter==="all"||r.status===filter)&&[r.creator_name,r.contact_email,r.youtube_channel_url,r.playlist_url,r.category].join(" ").toLowerCase().includes(query));
 const counts={total:playlistSubmissionRows.length,pending:playlistSubmissionRows.filter(r=>r.status==="pending"||r.status==="under_review").length,approved:playlistSubmissionRows.filter(r=>r.status==="approved").length};
 const stats=$("#playlist-submission-stats");
 if(stats)stats.innerHTML='<div class="stat"><small>TOTAL REQUESTS</small><b>'+counts.total+'</b></div><div class="stat"><small>AWAITING REVIEW</small><b>'+counts.pending+'</b></div><div class="stat"><small>APPROVED</small><b>'+counts.approved+'</b></div>';
 host.innerHTML=rows.map(r=>'<article class="channel-editor" data-playlist-submission="'+esc(r.id)+'"><div class="channel-editor-head"><div><b>'+esc(r.creator_name)+'</b><div class="muted">'+esc(r.contact_email)+' · '+new Date(r.submitted_at).toLocaleString()+'</div></div><span class="status">'+esc(r.status.replace("_"," ").toUpperCase())+'</span></div><div class="form-grid"><div><div class="muted">YOUTUBE CHANNEL</div><a href="'+esc(r.youtube_channel_url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.youtube_channel_url)+'</a></div><div><div class="muted">PLAYLIST TO EMBED</div><a href="'+esc(r.playlist_url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.playlist_url)+'</a></div><div><div class="muted">CATEGORY</div>'+esc(r.category||"Other")+'</div><div><div class="muted">CREATOR DESCRIPTION</div><div>'+esc(r.description||"No description supplied.")+'</div></div></div><div class="toolbar" style="margin-top:12px"><label class="muted" for="submission-status-'+esc(r.id)+'">REVIEW STATUS</label><select class="analytics-select submission-status" id="submission-status-'+esc(r.id)+'"><option value="pending" '+(r.status==="pending"?"selected":"")+'>Pending</option><option value="under_review" '+(r.status==="under_review"?"selected":"")+'>Under review</option><option value="approved" '+(r.status==="approved"?"selected":"")+'>Approved</option><option value="declined" '+(r.status==="declined"?"selected":"")+'>Declined</option></select></div><div class="field"><label>ADMIN NOTES (PRIVATE)</label><textarea class="submission-notes" maxlength="3000" placeholder="Internal review notes…">'+esc(r.admin_notes||"")+'</textarea></div><div class="toolbar"><button class="btn primary save-submission-notes" type="button">Save notes</button><button class="btn delete-playlist-submission" type="button">Delete request</button></div></article>').join("")||'<p class="muted">'+(playlistSubmissionRows.length?'No requests match this search/filter.':'No creator playlist requests have been submitted yet.')+'</p>';
 host.querySelectorAll(".submission-status").forEach(select=>select.addEventListener("change",async()=>{
  const card=select.closest("[data-playlist-submission]"),id=card.dataset.playlistSubmission;
  const {data:{user}}=await client.auth.getUser();
  const {error}=await client.from("crtv_playlist_submissions").update({status:select.value,reviewed_at:select.value==="pending"?null:new Date().toISOString(),reviewed_by:select.value==="pending"?null:user?.id||null}).eq("id",id);
  if(error){notice("Could not update playlist request status: "+error.message,"error");return;}
  notice("Playlist request status updated.","ok");await loadPlaylistSubmissions();
 }));
 host.querySelectorAll(".save-submission-notes").forEach(button=>button.addEventListener("click",async()=>{
  const card=button.closest("[data-playlist-submission]");button.disabled=true;
  const {error}=await client.from("crtv_playlist_submissions").update({admin_notes:card.querySelector(".submission-notes").value}).eq("id",card.dataset.playlistSubmission);
  button.disabled=false;
  if(error){notice("Could not save private admin notes: "+error.message,"error");return;}
  notice("Private admin notes saved.","ok");await loadPlaylistSubmissions();
 }));
 host.querySelectorAll(".delete-playlist-submission").forEach(button=>button.addEventListener("click",async()=>{
  const card=button.closest("[data-playlist-submission]");
  if(!confirm("Permanently delete this playlist request? This cannot be undone."))return;
  button.disabled=true;const {error}=await client.from("crtv_playlist_submissions").delete().eq("id",card.dataset.playlistSubmission);
  if(error){button.disabled=false;notice("Could not delete playlist request: "+error.message,"error");return;}
  notice("Playlist request deleted.","ok");await loadPlaylistSubmissions();
 }));
}
async function loadPlaylistSubmissions(){
 const host=$("#playlist-submission-list");if(!host||!client)return;
 host.innerHTML='<p class="muted">Loading creator requests…</p>';
 const {data,error}=await client.from("crtv_playlist_submissions").select("id,creator_name,contact_email,youtube_channel_url,playlist_url,category,description,status,admin_notes,submitted_at,reviewed_at,reviewed_by").order("submitted_at",{ascending:false}).limit(250);
 if(error){host.innerHTML='<p class="message error">Could not load creator requests: '+esc(error.message)+'. Confirm the playlist-submissions migration was applied to the configured project.</p>';return;}
 playlistSubmissionRows=data||[];renderPlaylistSubmissions();
}

/* Network Headquarters — Network Foundation 2.0 */
let nhShelves=[],nhCreators=[],nhSpotlightItems=[],nhBound=false;
const nhNow=()=>new Date().toISOString();
const nhMsg=(message,type="")=>notice(message,type);
function nhClearCreatorForm(){["id","name","slug","youtube","website","avatar","cover","bio"].forEach(k=>{const el=$("#nh-creator-"+k);if(el)el.value="";});$("#nh-creator-published").checked=false;}
function nhClearShelfForm(){["id","title","slug","subtitle"].forEach(k=>$("#nh-shelf-"+k).value="");$("#nh-shelf-type").value="manual";$("#nh-shelf-order").value="100";$("#nh-shelf-published").checked=false;}
async function nhLoadDashboard(){
 const queries=[
  client.from("crtv_editorial_shelves").select("id",{count:"exact",head:true}),
  client.from("crtv_creator_profiles").select("id",{count:"exact",head:true}).eq("approval_status","approved"),
  client.from("crtv_playlist_submissions").select("id",{count:"exact",head:true}).eq("status","pending"),
  client.from("crtv_network_events").select("id",{count:"exact",head:true}).gte("starts_at",nhNow()).in("status",["scheduled","live"])
 ];
 const results=await Promise.all(queries);for(let i=0;i<results.length;i++)if(results[i].error)throw new Error("Network dashboard query failed: "+results[i].error.message);const counts=results.map(q=>q.count||0);
 const host=$("#nh-kpis");if(host)host.innerHTML=["EDITORIAL SHELVES","APPROVED CREATORS","CREATOR REQUESTS","UPCOMING EVENTS"].map((label,i)=>'<article><small>'+label+'</small><b>'+counts[i].toLocaleString()+'</b></article>').join("");
}
async function nhLoadSettings(){
 const {data,error}=await client.from("crtv_network_settings").select("*").in("setting_key",["network_identity"]);
 if(error)throw error;const row=data?.[0],v=row?.setting_value||{};
 if(v.name)$("#nh-setting-name").value=v.name;if(v.tagline)$("#nh-setting-tagline").value=v.tagline;if(v.accent)$("#nh-setting-accent").value=v.accent;if(v.status)$("#nh-setting-status").value=v.status;
}
async function nhSaveSettings(e){
 e.preventDefault();const value={name:$("#nh-setting-name").value.trim(),tagline:$("#nh-setting-tagline").value.trim(),accent:$("#nh-setting-accent").value,status:$("#nh-setting-status").value};
 const {data,error}=await client.from("crtv_network_settings").upsert({setting_key:"network_identity",setting_value:value,description:"Public CrowRules TV network identity and presentation settings",is_public:true,updated_at:nhNow()},{onConflict:"setting_key"}).select("setting_key").maybeSingle();
 if(error){nhMsg("Network identity could not be saved: "+error.message,"error");return;}if(!data){nhMsg("No settings row was saved. Check the administrator role and Data API permissions.","error");return;}
 $("#nh-settings-status").textContent="Saved.";nhMsg("Network identity saved to the shared foundation.","ok");
}
async function nhLoadShelves(){
 const {data,error}=await client.from("crtv_editorial_shelves").select("*").order("display_order").order("created_at");
 if(error)throw error;nhShelves=data||[];
 $("#nh-shelf-list").innerHTML=nhShelves.map(s=>'<article class="nh-row" data-shelf="'+esc(s.id)+'"><div class="nh-row-main"><b>'+esc(s.title)+'</b><small>'+esc(s.slug)+' · '+esc(s.shelf_type)+' · order '+s.display_order+'</small></div><span class="nh-chip">'+(s.is_published?"Published":"Draft")+'</span><div class="nh-row-actions"><button class="btn nh-shelf-edit" type="button">Edit</button><button class="btn nh-shelf-items" type="button">Items</button><button class="btn nh-shelf-delete" type="button">Delete</button></div></article>').join("")||'<p class="muted">No editorial shelves yet. Create the first network shelf above.</p>';
 $("#nh-item-shelf").innerHTML=nhShelves.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join("");
 $("#nh-shelf-list").querySelectorAll(".nh-shelf-edit").forEach(b=>b.onclick=()=>{const s=nhShelves.find(x=>x.id===b.closest("[data-shelf]").dataset.shelf);if(!s)return;$("#nh-shelf-id").value=s.id;$("#nh-shelf-title").value=s.title;$("#nh-shelf-slug").value=s.slug;$("#nh-shelf-subtitle").value=s.subtitle||"";$("#nh-shelf-type").value=s.shelf_type;$("#nh-shelf-order").value=s.display_order;$("#nh-shelf-published").checked=!!s.is_published;$("#nh-shelf-form").scrollIntoView({behavior:"smooth"});});
 $("#nh-shelf-list").querySelectorAll(".nh-shelf-items").forEach(b=>b.onclick=()=>{$("#nh-item-shelf").value=b.closest("[data-shelf]").dataset.shelf;nhLoadItems();});
 $("#nh-shelf-list").querySelectorAll(".nh-shelf-delete").forEach(b=>b.onclick=async()=>{const id=b.closest("[data-shelf]").dataset.shelf;if(!confirm("Delete this editorial shelf and its shelf items?"))return;const {error}=await client.from("crtv_editorial_shelves").delete().eq("id",id);if(error){nhMsg(error.message,"error");return;}await nhLoadShelves();await nhLoadDashboard();nhMsg("Editorial shelf deleted.","ok");});
}
async function nhSaveShelf(e){
 e.preventDefault();const id=$("#nh-shelf-id").value;const payload={title:$("#nh-shelf-title").value.trim(),slug:$("#nh-shelf-slug").value.trim(),subtitle:$("#nh-shelf-subtitle").value.trim()||null,shelf_type:$("#nh-shelf-type").value,display_order:Number($("#nh-shelf-order").value)||100,is_published:$("#nh-shelf-published").checked,updated_at:nhNow()};
 const q=id?await client.from("crtv_editorial_shelves").update(payload).eq("id",id).select("id").maybeSingle():await client.from("crtv_editorial_shelves").insert(payload).select("id").maybeSingle();
 if(q.error){nhMsg("Shelf save failed: "+q.error.message,"error");return;}if(!q.data){nhMsg("Shelf was not saved. Check administrator permissions.","error");return;}nhClearShelfForm();await nhLoadShelves();await nhLoadDashboard();nhMsg("Editorial shelf saved.","ok");
}
async function nhLoadItems(){
 const shelfId=$("#nh-item-shelf").value;if(!shelfId){$("#nh-item-list").innerHTML='<p class="muted">Create a shelf first.</p>';return;}
 const {data,error}=await client.from("crtv_editorial_shelf_items").select("*").eq("shelf_id",shelfId).order("display_order");
 if(error){$("#nh-item-list").innerHTML='<p class="message error">'+esc(error.message)+'</p>';return;}
 $("#nh-item-list").innerHTML=(data||[]).map(i=>'<article class="nh-row" data-item="'+esc(i.id)+'"><div class="nh-row-main"><b>'+esc(i.title_override||i.item_key)+'</b><small>'+esc(i.item_type)+' · '+esc(i.item_key)+' · order '+i.display_order+'</small></div><span class="nh-chip">'+(i.is_visible?"Visible":"Hidden")+'</span><div class="nh-row-actions"><button class="btn nh-item-toggle" type="button">'+(i.is_visible?"Hide":"Show")+'</button><button class="btn nh-item-delete" type="button">Delete</button></div></article>').join("")||'<p class="muted">This shelf has no content items yet.</p>';
 $("#nh-item-list").querySelectorAll(".nh-item-toggle").forEach(b=>b.onclick=async()=>{const row=b.closest("[data-item]"),visible=b.textContent==="Show";const {error}=await client.from("crtv_editorial_shelf_items").update({is_visible:visible,updated_at:nhNow()}).eq("id",row.dataset.item);if(error){nhMsg(error.message,"error");return;}await nhLoadItems();});
 $("#nh-item-list").querySelectorAll(".nh-item-delete").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this item from the shelf?"))return;const {error}=await client.from("crtv_editorial_shelf_items").delete().eq("id",b.closest("[data-item]").dataset.item);if(error){nhMsg(error.message,"error");return;}await nhLoadItems();});
}
async function nhAddItem(e){
 e.preventDefault();const payload={shelf_id:$("#nh-item-shelf").value,item_type:$("#nh-item-type").value,item_key:$("#nh-item-key").value.trim(),title_override:$("#nh-item-title").value.trim()||null,image_url:$("#nh-item-image").value.trim()||null,display_order:Number($("#nh-item-order").value)||100};
 const {error}=await client.from("crtv_editorial_shelf_items").insert(payload);if(error){nhMsg("Shelf item could not be added: "+error.message,"error");return;}e.currentTarget.reset();await nhLoadItems();nhMsg("Content added to editorial shelf.","ok");
}
async function nhLoadCreators(){
 const [profiles,subs]=await Promise.all([
  client.from("crtv_creator_profiles").select("*").order("display_name"),
  client.from("crtv_playlist_submissions").select("id,creator_name,contact_email,youtube_channel_url,playlist_url,category,description,status,admin_notes,submitted_at").order("submitted_at",{ascending:false}).limit(250)
 ]);
 if(profiles.error)throw profiles.error;if(subs.error)throw subs.error;nhCreators=profiles.data||[];
 $("#nh-creator-list").innerHTML=nhCreators.map(c=>'<article class="nh-row" data-creator="'+esc(c.id)+'"><div class="nh-row-main"><b>'+esc(c.display_name)+'</b><small>'+esc(c.slug)+' · '+esc(c.youtube_channel_url||"No YouTube URL")+'</small></div><span class="nh-chip">'+esc(c.approval_status)+(c.is_published?" · public":"")+'</span><div class="nh-row-actions"><button class="btn nh-creator-edit" type="button">Edit</button><button class="btn nh-creator-approve" type="button">Approve & publish</button><button class="btn nh-creator-delete" type="button">Delete</button></div></article>').join("")||'<p class="muted">No creator profiles yet. Approve a creator request or create a profile.</p>';
 $("#nh-submission-list").innerHTML=(subs.data||[]).map(s=>'<article class="nh-row" data-submission="'+esc(s.id)+'"><div class="nh-row-main"><b>'+esc(s.creator_name)+'</b><small>'+esc(s.category||"Uncategorized")+' · '+esc(s.youtube_channel_url||"No channel URL")+' · '+esc(s.status)+'</small><small>'+esc(s.description||"")+'</small></div><span class="nh-chip">'+esc(s.status)+'</span><div class="nh-row-actions"><button class="btn nh-sub-approve" type="button">Approve & create profile</button><button class="btn nh-sub-decline" type="button">Decline</button></div></article>').join("")||'<p class="muted">No creator requests found.</p>';
 $("#nh-creator-list").querySelectorAll(".nh-creator-edit").forEach(b=>b.onclick=()=>{const c=nhCreators.find(x=>x.id===b.closest("[data-creator]").dataset.creator);if(!c)return;$("#nh-creator-id").value=c.id;$("#nh-creator-name").value=c.display_name;$("#nh-creator-slug").value=c.slug;$("#nh-creator-youtube").value=c.youtube_channel_url||"";$("#nh-creator-website").value=c.website_url||"";$("#nh-creator-avatar").value=c.avatar_url||"";$("#nh-creator-cover").value=c.cover_url||"";$("#nh-creator-bio").value=c.bio||"";$("#nh-creator-published").checked=!!c.is_published;$("#nh-creator-form").scrollIntoView({behavior:"smooth"});});
 $("#nh-creator-list").querySelectorAll(".nh-creator-approve").forEach(b=>b.onclick=async()=>{const c=nhCreators.find(x=>x.id===b.closest("[data-creator]").dataset.creator);if(!c)return;const {error}=await client.from("crtv_creator_profiles").update({approval_status:"approved",is_published:true,approved_at:nhNow(),updated_at:nhNow()}).eq("id",c.id);if(error){nhMsg(error.message,"error");return;}await nhLoadCreators();await nhLoadDashboard();nhMsg("Creator approved and profile published.","ok");});
 $("#nh-creator-list").querySelectorAll(".nh-creator-delete").forEach(b=>b.onclick=async()=>{if(!confirm("Delete this creator profile?"))return;const {error}=await client.from("crtv_creator_profiles").delete().eq("id",b.closest("[data-creator]").dataset.creator);if(error){nhMsg(error.message,"error");return;}await nhLoadCreators();await nhLoadDashboard();});
 $("#nh-submission-list").querySelectorAll(".nh-sub-approve").forEach(b=>b.onclick=async()=>{const id=b.closest("[data-submission]").dataset.submission;const s=(subs.data||[]).find(x=>x.id===id);if(!s)return;const base=(s.creator_name||"creator").toLowerCase().replace(/[^a-z0-9_-]+/g,"-").replace(/^-|-$/g,"").slice(0,70)||"creator";let slug=base,n=2;while(nhCreators.some(c=>c.slug===slug))slug=base+"-"+n++;
 const {data:{user}}=await client.auth.getUser();const profile={owner_user_id:user?.id||null,slug,display_name:s.creator_name,bio:s.description||"",youtube_channel_url:s.youtube_channel_url||null,approval_status:"approved",is_published:true,approved_at:nhNow()};
 const created=await client.from("crtv_creator_profiles").insert(profile).select("id").maybeSingle();if(created.error){nhMsg("Profile creation failed: "+created.error.message,"error");return;}
 const upd=await client.from("crtv_playlist_submissions").update({status:"approved",reviewed_at:nhNow(),reviewed_by:user?.id||null}).eq("id",id);if(upd.error){nhMsg("Profile created, but request status update failed: "+upd.error.message,"error");return;}await nhLoadCreators();await nhLoadDashboard();nhMsg("Creator request approved and public profile created. Existing playlist submission remains available for channel setup.","ok");});
 $("#nh-submission-list").querySelectorAll(".nh-sub-decline").forEach(b=>b.onclick=async()=>{const id=b.closest("[data-submission]").dataset.submission,notes=prompt("Optional reason / admin note:","");if(notes===null)return;const {data:{user}}=await client.auth.getUser();const {error}=await client.from("crtv_playlist_submissions").update({status:"declined",admin_notes:notes,reviewed_at:nhNow(),reviewed_by:user?.id||null}).eq("id",id);if(error){nhMsg(error.message,"error");return;}await nhLoadCreators();await nhLoadDashboard();nhMsg("Creator request marked declined.","ok");});
 const pick=$("#nh-spotlight-creator");pick.innerHTML=nhCreators.filter(c=>c.approval_status==="approved").map(c=>'<option value="'+esc(c.id)+'">'+esc(c.display_name)+'</option>').join("");
}
async function nhSaveCreator(e){
 e.preventDefault();const id=$("#nh-creator-id").value;const name=$("#nh-creator-name").value.trim(),slug=$("#nh-creator-slug").value.trim();const payload={display_name:name,slug,youtube_channel_url:$("#nh-creator-youtube").value.trim()||null,website_url:$("#nh-creator-website").value.trim()||null,avatar_url:$("#nh-creator-avatar").value.trim()||null,cover_url:$("#nh-creator-cover").value.trim()||null,bio:$("#nh-creator-bio").value.trim()||null,is_published:$("#nh-creator-published").checked,approval_status:"approved",approved_at:nhNow(),updated_at:nhNow()};
 const q=id?await client.from("crtv_creator_profiles").update(payload).eq("id",id).select("id").maybeSingle():await client.from("crtv_creator_profiles").insert(payload).select("id").maybeSingle();
 if(q.error){nhMsg("Creator profile could not be saved: "+q.error.message,"error");return;}if(!q.data){nhMsg("No creator profile was saved.","error");return;}nhClearCreatorForm();await nhLoadCreators();await nhLoadDashboard();nhMsg("Creator profile saved.","ok");
}
async function nhLoadSpotlight(){
 const {data,error}=await client.from("crtv_editorial_shelves").select("id").eq("slug","raven-spotlight").maybeSingle();if(error)throw error;
 if(!data){$("#nh-spotlight-list").innerHTML='<p class="muted">No Raven Spotlight shelf yet. Schedule a creator above to create it automatically.</p>';return;}
 const q=await client.from("crtv_editorial_shelf_items").select("*").eq("shelf_id",data.id).order("display_order");if(q.error)throw q.error;nhSpotlightItems=q.data||[];
 $("#nh-spotlight-list").innerHTML=nhSpotlightItems.map(i=>'<article class="nh-row" data-spotlight="'+esc(i.id)+'"><div class="nh-row-main"><b>'+esc(i.title_override||nhCreators.find(c=>c.id===i.item_key)?.display_name||i.item_key)+'</b><small>'+esc(i.starts_at?new Date(i.starts_at).toLocaleString():"No start")+' · '+esc(i.ends_at?new Date(i.ends_at).toLocaleString():"No end")+'</small></div><span class="nh-chip">'+(i.is_visible?"Scheduled / visible":"Hidden")+'</span><div class="nh-row-actions"><button class="btn nh-spotlight-remove" type="button">Remove</button></div></article>').join("")||'<p class="muted">No Raven Spotlight features scheduled.</p>';
 $("#nh-spotlight-list").querySelectorAll(".nh-spotlight-remove").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this Raven Spotlight feature?"))return;const {error}=await client.from("crtv_editorial_shelf_items").delete().eq("id",b.closest("[data-spotlight]").dataset.spotlight);if(error){nhMsg(error.message,"error");return;}await nhLoadSpotlight();});
}
async function nhScheduleSpotlight(e){
 e.preventDefault();const creatorId=$("#nh-spotlight-creator").value;if(!creatorId){nhMsg("Create or approve a creator profile first.","error");return;}
 const creator=nhCreators.find(c=>c.id===creatorId);if(!creator)return;
 let shelf=await client.from("crtv_editorial_shelves").select("id").eq("slug","raven-spotlight").maybeSingle();if(shelf.error){nhMsg(shelf.error.message,"error");return;}
 let shelfId=shelf.data?.id;
 if(!shelfId){const made=await client.from("crtv_editorial_shelves").insert({slug:"raven-spotlight",title:"The Raven Spotlight",subtitle:"Creators worth discovering",shelf_type:"spotlight",display_order:20,is_published:true}).select("id").single();if(made.error){nhMsg(made.error.message,"error");return;}shelfId=made.data.id;}
 const start=$("#nh-spotlight-start").value?new Date($("#nh-spotlight-start").value).toISOString():null,end=$("#nh-spotlight-end").value?new Date($("#nh-spotlight-end").value).toISOString():null;
 if(start&&end&&new Date(end)<=new Date(start)){nhMsg("Spotlight end must be after its start.","error");return;}
 const {error}=await client.from("crtv_editorial_shelf_items").insert({shelf_id:shelfId,item_type:"creator",item_key:creator.id,title_override:$("#nh-spotlight-title").value.trim()||null,display_order:10,is_visible:true,starts_at:start,ends_at:end});
 if(error){nhMsg("Spotlight could not be scheduled: "+error.message,"error");return;}e.currentTarget.reset();await nhLoadSpotlight();nhMsg("Raven Spotlight scheduled in the shared editorial system.","ok");
}
async function nhRefreshAll(){
 try{await nhLoadDashboard();await nhLoadSettings();await nhLoadShelves();await nhLoadCreators();await nhLoadSpotlight();}catch(error){nhMsg("Network Headquarters could not load: "+error.message,"error");}
}
function nhBind(){
 if(nhBound)return;nhBound=true;
 $("#nh-refresh")?.addEventListener("click",nhRefreshAll);$("#nh-editorial-refresh")?.addEventListener("click",async()=>{try{await nhLoadShelves();await nhLoadItems();}catch(e){nhMsg(e.message,"error");}});
 $("#nh-creators-refresh")?.addEventListener("click",async()=>{try{await nhLoadCreators();await nhLoadDashboard();}catch(e){nhMsg(e.message,"error");}});
 $("#nh-spotlight-refresh")?.addEventListener("click",nhLoadSpotlight);$("#nh-settings-form")?.addEventListener("submit",nhSaveSettings);$("#nh-shelf-form")?.addEventListener("submit",nhSaveShelf);$("#nh-shelf-reset")?.addEventListener("click",nhClearShelfForm);$("#nh-item-shelf")?.addEventListener("change",nhLoadItems);$("#nh-item-form")?.addEventListener("submit",nhAddItem);$("#nh-creator-form")?.addEventListener("submit",nhSaveCreator);$("#nh-creator-reset")?.addEventListener("click",nhClearCreatorForm);$("#nh-spotlight-form")?.addEventListener("submit",nhScheduleSpotlight);
}

async function enter(user){
 if(!allowed(user)){if(broadcastRefreshTimer){clearInterval(broadcastRefreshTimer);broadcastRefreshTimer=null;}await client.auth.signOut();showDashboard(false);notice("Access denied. This account is not assigned a network_admin or network_owner app_metadata role.","error");return;}
 showDashboard(true);renderNetworkAuthority(user);startAudienceRealtime();nhBind();notice("Authenticated as "+user.email+".","ok");
 if(currentNetworkRole(user)==="network_owner")await loadOwnerGovernance();
 try{await nhRefreshAll();await loadYouTubeAccounts();await loadYouTubeAccounts();await loadChannels();await loadHeroBanners();await loadPrograms();await loadPlayout();await loadBroadcastStatus();await loadAnalytics();await loadPerformance();await loadTvMembers();await loadTvMembers();await loadPlaylistSubmissions();}catch(e){notice("Database setup required: "+e.message+". Apply supabase/schema.sql plus both CrowRules TV 3.0 migrations, then check Data API access.","error");}
 if(broadcastRefreshTimer)clearInterval(broadcastRefreshTimer);
 broadcastRefreshTimer=setInterval(async()=>{if(broadcastRefreshBusy||!client)return;broadcastRefreshBusy=true;try{await loadBroadcastStatus();await loadAnalytics();await loadPerformance();}catch(e){console.warn("Mission Control refresh failed:",e.message);}finally{broadcastRefreshBusy=false;}},15000);
}
function parseYouTubeVideoId(value){
 const raw=String(value||"").trim();
 if(/^[A-Za-z0-9_-]{11}$/.test(raw))return raw;
 try{const u=new URL(raw);if(u.hostname==="youtu.be")return u.pathname.split("/").filter(Boolean)[0]||"";if(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(u.hostname)){if(u.searchParams.get("v"))return u.searchParams.get("v");const parts=u.pathname.split("/").filter(Boolean);if(["embed","shorts","live"].includes(parts[0]))return parts[1]||"";}}catch{}
 return "";
}
function loadYouTubeIframeApi(){
 if(window.YT?.Player)return Promise.resolve(window.YT);
 return new Promise((resolve,reject)=>{
  const prior=window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady=()=>{try{prior?.();}catch{}resolve(window.YT);};
  if(!document.querySelector('script[data-crtv-youtube-api]')){const s=document.createElement("script");s.src="https://www.youtube.com/iframe_api";s.dataset.crtvYoutubeApi="1";s.onerror=()=>reject(new Error("Could not load the YouTube player API."));document.head.appendChild(s);}
  setTimeout(()=>reject(new Error("YouTube player API timed out. Check network access and try again.")),15000);
 });
}

async function fetchYouTubePlaylistIds(playlistId){
 const YT=await loadYouTubeIframeApi(),host=document.createElement("div");
 host.style.cssText="position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden";
 document.body.append(host);
 return new Promise((resolve,reject)=>{
  let player,finished=false,tries=0,ready=false,poll;
  const finish=(err,value)=>{if(finished)return;finished=true;clearInterval(poll);try{player?.destroy();}catch{}host.remove();err?reject(err):resolve(value);};
  player=new YT.Player(host,{width:1,height:1,playerVars:{listType:"playlist",list:playlistId,playsinline:1},events:{
   onReady:()=>{ready=true;try{player.cuePlaylist({list:playlistId,listType:"playlist",index:0});}catch(error){finish(error);}},
   onError:e=>finish(new Error("YouTube playlist player error "+e.data+"."))
  }});
  poll=setInterval(()=>{if(ready){const ids=player?.getPlaylist?.()||[];if(ids.length){finish(null,ids);return;}}if(++tries>=45)finish(new Error("Playlist could not be read after requesting it from YouTube. Confirm it is public, embeddable, and contains videos."));},400);
 });
}
async function fetchPlaylistVideoRuntime(videoId){
 const YT=await loadYouTubeIframeApi(),host=document.createElement("div");
 host.style.cssText="position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden";
 document.body.append(host);
 return new Promise((resolve,reject)=>{
  let player,finished=false,tries=0,poll;
  const finish=(err,value)=>{if(finished)return;finished=true;clearInterval(poll);try{player?.destroy();}catch{}host.remove();err?reject(err):resolve(value);};
  player=new YT.Player(host,{width:1,height:1,videoId,playerVars:{autoplay:0,controls:0,playsinline:1},events:{
   onReady:()=>{try{player.cueVideoById(videoId);}catch(e){finish(e);}},
   onError:e=>finish(new Error("Video "+videoId+" is unavailable (YouTube player error "+e.data+")."))
  }});
  poll=setInterval(()=>{try{const seconds=player?.getDuration?.();if(Number.isFinite(seconds)&&seconds>0)finish(null,Math.round(seconds));else if(++tries>=45)finish(new Error("Runtime unavailable for "+videoId+"."));}catch(e){if(++tries>=45)finish(e);}},300);
 });
}
async function appendNewPlaylistVideos({button,start,days,targets,guideOrder}){
 button.disabled=true;button.textContent="Checking for new playlist videos…";
 const report=[],inserts=[];
 try{
  for(const ch of targets){
   const playlistRows=(ch.playlists?.length?ch.playlists:[{title:ch.name,playlist_id:ch.playlist_id}]).filter(p=>p.playlist_id);
   if(!playlistRows.length)continue;
   const existing=[];let from=0;
   while(true){
    const {data,error}=await client.from("crtv_programs").select("id,video_id,starts_at,ends_at").eq("channel_id",ch.id).order("starts_at").range(from,from+999);
    if(error)throw new Error("Could not inspect the existing schedule for CH "+ch.channel_number+": "+error.message);
    existing.push(...(data||[]));if(!data||data.length<1000)break;from+=1000;
   }
   const knownIds=new Set(existing.map(row=>row.video_id).filter(Boolean));
   const perPlaylist=[],seen=new Set();
   for(const playlist of playlistRows){
    try{
     const ids=await fetchYouTubePlaylistIds(playlist.playlist_id);
     const ordered=playlist.playback_order==="oldest_first"?ids.slice().reverse():ids.slice();
     const list=[];
     for(let i=0;i<ordered.length;i++){
      const id=ordered[i];if(seen.has(id))continue;seen.add(id);
      list.push({id,playlistTitle:playlist.title||ch.name,playlistId:playlist.playlist_id,youtubeChannelUrl:playlist.youtube_channel_url||ch.youtube_channel_url||null,position:i+1});
     }
     perPlaylist.push(list);
    }catch(error){report.push("CH "+ch.channel_number+" · "+(playlist.title||playlist.playlist_id)+": "+error.message);}
   }
   let orderedVideos=[];
   if((guideOrder==="round_robin"||(guideOrder==="channel"&&ch.playlist_rotation_mode==="round_robin"))&&perPlaylist.length>1){
    const longest=Math.max(0,...perPlaylist.map(list=>list.length));
    for(let episode=0;episode<longest;episode++)perPlaylist.forEach(list=>{if(list[episode])orderedVideos.push(list[episode]);});
   }else orderedVideos=perPlaylist.flat();
   const unseen=orderedVideos.filter(video=>!knownIds.has(video.id));
   if(!unseen.length){report.push("CH "+ch.channel_number+" "+ch.name+": no never-before-scheduled videos found; existing guide left untouched.");continue;}
   const verified=[];
   for(let i=0;i<unseen.length;i++){
    const video=unseen[i];button.textContent="Checking new videos · CH "+ch.channel_number+" · "+(i+1)+"/"+unseen.length;
    try{
     const [seconds,meta]=await Promise.all([
      fetchPlaylistVideoRuntime(video.id),
      fetch("https://www.youtube.com/oembed?url="+encodeURIComponent("https://www.youtube.com/watch?v="+video.id)+"&format=json").then(r=>r.ok?r.json():null).catch(()=>null)
     ]);
     verified.push({...video,seconds,title:meta?.title||video.playlistTitle+" · Episode "+video.position});
    }catch(error){report.push("CH "+ch.channel_number+": skipped new video "+video.id+" ("+error.message+")");}
   }
   if(!verified.length){report.push("CH "+ch.channel_number+": no new videos had verified runtimes; existing guide left untouched.");continue;}
   const latestEnd=existing.reduce((max,row)=>{const value=new Date(row.ends_at).getTime();return Number.isFinite(value)?Math.max(max,value):max;},0);
   let cursor=Math.max(Date.now(),start.getTime(),latestEnd);
   const horizon=cursor+days*86400000;
   let added=0;
   for(const video of verified){
    const end=cursor+video.seconds*1000;
    if(end>horizon)break;
    inserts.push({channel_id:ch.id,title:video.title.slice(0,120),description:"Automatically scheduled from "+video.playlistTitle+" · Append-only new playlist video.",video_id:video.id,youtube_channel_url:video.youtubeChannelUrl||ch.youtube_channel_url||null,duration_seconds:video.seconds,starts_at:new Date(cursor).toISOString(),ends_at:new Date(end).toISOString(),is_published:true,is_featured:false});
    cursor=end;added++;
   }
   report.push("CH "+ch.channel_number+" "+ch.name+": "+added+" new video(s) queued after the latest existing program; "+(verified.length-added)+" held for a later append because they exceed the selected "+days+"-day window. No existing entries were changed.");
  }
  if(!inserts.length){notice(report.join(" | ")||"No new playlist videos were ready. The existing guide was not changed.","ok");return;}
  for(let i=0;i<inserts.length;i+=100){
   const {error}=await client.from("crtv_programs").insert(inserts.slice(i,i+100));
   if(error)throw new Error("Could not append new guide entries after "+i+" inserted rows: "+error.message+". Existing schedule entries were not deleted or updated.");
  }
  await loadPrograms();
  notice("Append complete: added "+inserts.length+" new playlist video(s). Existing and currently active schedule entries were preserved. "+report.join(" | "),"ok");
 }catch(error){notice("Append stopped: "+error.message+(report.length?" "+report.join(" | "):"")+" Existing schedule entries were not deleted or updated.","error");}
 finally{button.disabled=false;button.textContent="Apply playlist schedule";}
}
async function generatePlaylistGuide(){
 const button=$("#generate-playlist-guide"),startInput=$("#playlist-guide-start"),daysInput=$("#playlist-guide-days"),mode=$("#playlist-guide-mode"),orderInput=$("#playlist-guide-order");
 if(!button||button.disabled)return;
 const start=new Date(startInput.value),days=Math.max(1,Math.min(365,Number(daysInput.value)||7)),operation=mode?.value||"update",guideOrder=orderInput?.value||"channel";
 if(!startInput.value||Number.isNaN(start.getTime())){notice("Choose a valid schedule start time.","error");return;}
 const horizon=new Date(start.getTime()+days*86400000),targets=channels.filter(c=>c.is_active!==false&&(c.playlists?.length||c.playlist_id));
 if(!targets.length){notice("No active channels have YouTube playlists saved. Add playlists in Channel Management first.","error");return;}
 if(operation==="append"){await appendNewPlaylistVideos({button,start,days,targets,guideOrder});return;}
 if(operation==="recreate"&&!window.confirm("RECREATE SCHEDULE? This permanently deletes EVERY program entry, including manually added programs, for the selected date range on ALL active playlist-enabled channels. Entries outside this range are not changed. Continue?"))return;
 button.disabled=true;button.textContent="Reading playlists…";
 const report=[],prepared=[];
 try{
  for(const ch of targets){
   const playlistRows=(ch.playlists?.length?ch.playlists:[{title:ch.name,playlist_id:ch.playlist_id}]).filter(p=>p.playlist_id);
   const videos=[],seen=new Set();
   for(const playlist of playlistRows){
    let ids;
    try{ids=await fetchYouTubePlaylistIds(playlist.playlist_id);}
    catch(error){report.push("CH "+ch.channel_number+": "+playlist.title+" — "+error.message);continue;}
    const orderedIds=playlist.playback_order==="oldest_first"?ids.slice().reverse():ids.slice();
    for(let i=0;i<orderedIds.length;i++){const id=orderedIds[i];if(!seen.has(id)){seen.add(id);videos.push({id,playlistTitle:playlist.title||ch.name,playlistId:playlist.playlist_id,youtubeChannelUrl:playlist.youtube_channel_url||ch.youtube_channel_url||null,position:i+1});}}
   }
   if(!videos.length){report.push("CH "+ch.channel_number+": no readable public playlist videos; left unchanged.");continue;}
   button.textContent="Checking runtimes · CH "+ch.channel_number+" · 0/"+videos.length;
   const resolved=[];
   for(let i=0;i<videos.length;i++){
    const video=videos[i];button.textContent="Checking runtimes · CH "+ch.channel_number+" · "+(i+1)+"/"+videos.length;
    try{
     const [seconds,metaResponse]=await Promise.all([
      fetchPlaylistVideoRuntime(video.id),
      fetch("https://www.youtube.com/oembed?url="+encodeURIComponent("https://www.youtube.com/watch?v="+video.id)+"&format=json").then(r=>r.ok?r.json():null).catch(()=>null)
     ]);
     resolved.push({...video,seconds,title:metaResponse?.title||video.playlistTitle+" · Episode "+video.position});
    }catch(error){report.push("CH "+ch.channel_number+": skipped "+video.id+" ("+error.message+")");}
   }
   if(!resolved.length){report.push("CH "+ch.channel_number+": no verified runtimes; left unchanged.");continue;}
   let playbackVideos=resolved;
   if((guideOrder==="round_robin"||(guideOrder==="channel"&&ch.playlist_rotation_mode==="round_robin"))&&playlistRows.length>1){
    const perPlaylist=playlistRows.map(playlist=>resolved.filter(video=>video.playlistId===playlist.playlist_id));
    const interleaved=[],longest=Math.max(0,...perPlaylist.map(list=>list.length));
    for(let episode=0;episode<longest;episode++)perPlaylist.forEach(list=>{if(list[episode])interleaved.push(list[episode]);});
    if(interleaved.length)playbackVideos=interleaved;
   }
   const rows=[];let from=0;
   while(true){
    const {data,error}=await client.from("crtv_programs").select("id,title,description,starts_at,ends_at").eq("channel_id",ch.id).lt("starts_at",horizon.toISOString()).gt("ends_at",start.toISOString()).order("starts_at").range(from,from+999);
    if(error)throw new Error("Could not read existing schedule for CH "+ch.channel_number+": "+error.message);
    rows.push(...(data||[]));if(!data||data.length<1000)break;from+=1000;
   }
   const generated=rows.filter(row=>String(row.description||"").startsWith("Automatically scheduled from "));
   const remove=operation==="recreate"?rows:generated;
   const protectedRows=operation==="recreate"?[]:rows.filter(row=>!String(row.description||"").startsWith("Automatically scheduled from "));
   prepared.push({channel:ch,removeIds:remove.map(row=>row.id),protectedRows,resolved:playbackVideos});
  }
  if(!prepared.length){notice(report.join(" | ")||"No channels were ready; no schedule changes were made.","error");return;}
  const allInserts=[];
  for(const item of prepared){
   const {channel:ch,protectedRows,resolved}=item;
   let cursor=start.getTime(),index=0,count=0,guard=0;
   const blocks=protectedRows.map(row=>({start:new Date(row.starts_at).getTime(),end:new Date(row.ends_at).getTime()})).filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end>x.start).sort((x,y)=>x.start-y.start);
   while(cursor<horizon.getTime()&&count<20000&&guard++<50000){
    const covering=blocks.find(block=>block.start<=cursor&&block.end>cursor);
    if(covering){cursor=covering.end;continue;}
    const next=blocks.find(block=>block.start>cursor);
    const video=resolved[index%resolved.length],end=cursor+video.seconds*1000;
    if(end>horizon.getTime())break;
    if(next&&end>next.start){
     const gap=next.start-cursor,shortest=Math.min(...resolved.map(v=>v.seconds))*1000;
     if(gap<shortest){cursor=next.end;continue;}
     index++;continue;
    }
    allInserts.push({channel_id:ch.id,title:video.title.slice(0,120),description:"Automatically scheduled from "+video.playlistTitle+" · "+((guideOrder==="round_robin"||(guideOrder==="channel"&&ch.playlist_rotation_mode==="round_robin"))?"Round-robin episode rotation.":"Sequential playlist rotation."),video_id:video.id,youtube_channel_url:video.youtubeChannelUrl||ch.youtube_channel_url||null,duration_seconds:video.seconds,starts_at:new Date(cursor).toISOString(),ends_at:new Date(end).toISOString(),is_published:true,is_featured:false});
    cursor=end;index++;count++;
   }
   report.push("CH "+ch.channel_number+" "+ch.name+": "+count+" playlist episodes prepared; "+item.removeIds.length+" old entries will be replaced; "+protectedRows.length+" manual entries preserved.");
  }
  const deleteIds=prepared.flatMap(item=>item.removeIds);
  for(let i=0;i<deleteIds.length;i+=100){
   const {error}=await client.from("crtv_programs").delete().in("id",deleteIds.slice(i,i+100));
   if(error)throw new Error("Could not remove old schedule entries: "+error.message+". Earlier delete batches may already have completed.");
  }
  for(let i=0;i<allInserts.length;i+=100){
   const {error}=await client.from("crtv_programs").insert(allInserts.slice(i,i+100));
   if(error)throw new Error("Schedule insert failed after "+i+" new entries: "+error.message);
  }
  await loadPrograms();
  notice((operation==="recreate"?"Recreated":"Updated")+" schedule: published "+allInserts.length+" playlist entries and removed "+deleteIds.length+" prior entries. "+report.join(" | "),"ok");
 }catch(error){notice("Playlist schedule operation stopped: "+error.message+(report.length?" "+report.join(" | "):""),"error");}
 finally{button.disabled=false;button.textContent="Apply playlist schedule";}
}
async function fetchYouTubeRuntime(videoId){
 const YT=await loadYouTubeIframeApi(),host=$("#youtube-runtime-player");host.innerHTML="";
 return new Promise((resolve,reject)=>{
  let player,finished=false,tries=0;
  const finish=(err,value)=>{if(finished)return;finished=true;clearInterval(poll);try{player?.destroy();}catch{}host.innerHTML="";err?reject(err):resolve(value);};
  player=new YT.Player(host,{width:1,height:1,videoId,playerVars:{autoplay:0,controls:0,playsinline:1},events:{onReady:()=>{try{player.cueVideoById(videoId);}catch(e){finish(e);}},onError:e=>finish(new Error("YouTube could not load this video (player error "+e.data+"). It may be private, unavailable, or restricted."))}});
  const poll=setInterval(()=>{tries++;try{const duration=player?.getDuration?.();if(Number.isFinite(duration)&&duration>0)finish(null,Math.round(duration));else if(tries>=50)finish(new Error("YouTube did not provide a runtime. Confirm the episode is public and playable."));}catch(e){if(tries>=50)finish(e);}},300);
 });
}
function formatRuntime(seconds){
 const h=Math.floor(seconds/3600),m=Math.floor((seconds%3600)/60),s=seconds%60;
 return h? h+"h "+String(m).padStart(2,"0")+"m "+String(s).padStart(2,"0")+"s":m+"m "+String(s).padStart(2,"0")+"s";
}
function localDateTimeInput(date){
 const pad=n=>String(n).padStart(2,"0");
 return date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate())+"T"+pad(date.getHours())+":"+pad(date.getMinutes());
}
async function init(){
 if(!window.supabase?.createClient||!cfg.url||!cfg.anonKey){$("#config-note").textContent="Supabase is not configured yet. Add the project URL and publishable/anon key in assets/js/supabase-config.js. Public viewing still works without it.";$("#login-btn").disabled=true;return;}
 client=window.crtvGetSupabaseClient?.();
 if(!client){notice("Supabase could not initialize. Please refresh and try again.","error");return;}
 $("#config-note").textContent="Project configured. Authorized administrator sign-in is enabled.";
 $("#login-btn").addEventListener("click",async()=>{const email=$("#email").value.trim(),password=$("#password").value;const {data,error}=await client.auth.signInWithPassword({email,password});if(error){notice(error.message,"error");return;}await enter(data.user);});
 $("#refresh-broadcast")?.addEventListener("click",loadBroadcastStatus);$("#refresh-playlist-submissions")?.addEventListener("click",loadPlaylistSubmissions);$("#playlist-submission-search")?.addEventListener("input",renderPlaylistSubmissions);$("#playlist-submission-filter")?.addEventListener("change",renderPlaylistSubmissions);$("#refresh-analytics")?.addEventListener("click",loadAnalytics);$("#refresh-tv-members")?.addEventListener("click",loadTvMembers);$("#export-tv-members")?.addEventListener("click",exportTvMembersCsv);$("#export-audience-csv")?.addEventListener("click",exportAudienceCsv);$("#refresh-performance")?.addEventListener("click",loadPerformance);$("#analytics-range")?.addEventListener("change",()=>{loadAnalytics();loadPerformance();loadTvMembers();});
 bindVisualScheduleControls();
 $("#create-channel-form")?.addEventListener("submit",createChannel);
 $("#hero-banner-form")?.addEventListener("submit",saveHeroBanner);
 $("#save-christmas-message-set")?.addEventListener("click",saveChristmasMessageSet);
 $("#hero-banner-image-file")?.addEventListener("change",handleHeroBannerImageUpload);
 $("#channels-list")?.addEventListener("change",handleChannelAssetUpload);
 $("#hero-banner-reset")?.addEventListener("click",resetHeroBannerForm);
 $("#crtv-governance-refresh")?.addEventListener("click",loadOwnerGovernance);
 $("#crtv-admin-role-form")?.addEventListener("submit",manageNetworkAdmin);
 $("#reload-btn").addEventListener("click",async()=>{try{await loadChannels();await loadHeroBanners();await loadPrograms();await loadPlayout();await loadBroadcastStatus();notice("Network data refreshed.","ok");}catch(e){notice(e.message,"error");}});
 $("#logout-btn").addEventListener("click",async()=>{await client.auth.signOut();showDashboard(false);notice("Signed out.","ok");});

 $("#incident-form")?.addEventListener("submit",async e=>{e.preventDefault();const btn=$("#incident-submit");btn.disabled=true;const {data:{user}}=await client.auth.getUser();const payload={channel_id:$("#incident-channel").value||null,severity:$("#incident-severity").value,title:$("#incident-title").value.trim(),description:$("#incident-description").value.trim(),reported_by:user?.id||null};const {error}=await client.from("crtv_incidents").insert(payload);btn.disabled=false;if(error){notice("Incident report could not be created: "+error.message,"error");return;}e.currentTarget.reset();notice("Incident report created and added to the network log.","ok");await loadPerformance();});
 $("#playout-type")?.addEventListener("change",()=>{$("#playout-priority").value=$("#playout-type").value==="live_input"?"1":"100";});
 $("#playout-form")?.addEventListener("submit",async e=>{e.preventDefault();const start=new Date($("#playout-start").value),end=new Date($("#playout-end").value);if(!(end>start)){notice("Playout end time must be after start time.","error");return;}const type=$("#playout-type").value,source=$("#playout-source").value.trim();if(!/^https:\/\//i.test(source)){notice("All playout sources must use HTTPS.","error");return;}const channelId=$("#playout-channel").value;if(type!=="live_input"){const {data:conflicts,error:conflictError}=await client.from("crtv_playout_schedule").select("id,title").eq("channel_id",channelId).eq("enabled",true).lt("starts_at",end.toISOString()).gt("ends_at",start.toISOString()).limit(5);if(conflictError){notice("Could not validate playout conflicts: "+conflictError.message,"error");return;}if(conflicts?.length){notice("Scheduling conflict: this channel already has an enabled item overlapping this time. Disable or reschedule the conflicting item first.","error");return;}}const payload={channel_id:channelId,title:$("#playout-title").value.trim(),source_type:type,source_id:source,starts_at:start.toISOString(),ends_at:end.toISOString(),priority:type==="live_input"?1:(Number($("#playout-priority").value)||100),repeat_rule:null,enabled:true};const {error}=await client.from("crtv_playout_schedule").insert(payload);if(error){notice("Could not add playout item: "+error.message,"error");return;}e.currentTarget.reset();$("#playout-priority").value="100";notice(type==="live_input"?"Live override queued. It will take priority during its time window, then regular channel programming resumes automatically.":"Playout item added.","ok");await loadPlayout();});

 $("#generate-playlist-guide")?.addEventListener("click",generatePlaylistGuide);
 $("#playlist-guide-start").value=localDateTimeInput(new Date(Math.ceil(Date.now()/60000)*60000));
 $("#fetch-runtime").addEventListener("click",async()=>{
  const id=parseYouTubeVideoId($("#program-video").value),status=$("#runtime-status"),button=$("#fetch-runtime");
  if(!id){notice("Enter a valid individual YouTube video URL or 11-character video ID.","error");return;}
  button.disabled=true;status.textContent="Reading the episode runtime from YouTube…";
  try{
   const seconds=await fetchYouTubeRuntime(id),start=new Date($("#program-start").value);
   if(!$("#program-start").value||Number.isNaN(start.getTime()))throw new Error("Choose the program start time first.");
   $("#program-video").dataset.videoId=id;$("#program-runtime").value=formatRuntime(seconds);$("#program-runtime").dataset.seconds=String(seconds);
   $("#program-end").value=localDateTimeInput(new Date(start.getTime()+seconds*1000));
   status.textContent="Verified runtime: "+formatRuntime(seconds)+". End time calculated automatically.";
   notice("YouTube runtime loaded and end time calculated.","ok");
  }catch(error){status.textContent=error.message;notice(error.message,"error");}
  finally{button.disabled=false;}
 });
 $("#program-start").addEventListener("change",()=>{
  const seconds=Number($("#program-runtime").dataset.seconds),start=new Date($("#program-start").value);
  if(seconds>0&&!Number.isNaN(start.getTime()))$("#program-end").value=localDateTimeInput(new Date(start.getTime()+seconds*1000));
 });
 decorateAccountPickers($("#program-form"));
 $("#youtube-account-form")?.addEventListener("submit",saveYouTubeAccount);
 $("#program-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const form=$("#program-form"),editingId=form.dataset.editingId||"",requestedStart=new Date($("#program-start").value),videoId=$("#program-video").dataset.videoId,seconds=Number($("#program-runtime").dataset.seconds);
  if(!videoId||!seconds){notice("Fetch the actual YouTube episode runtime before publishing this guide entry.","error");return;}
  if(Number.isNaN(requestedStart.getTime())){notice("Choose a valid requested start time.","error");return;}
  const channelId=$("#program-channel").value,title=$("#program-title").value.trim();
  if(!channelId||!title){notice("Choose a channel and enter a program title.","error");return;}
  let start=requestedStart;
  if(!editingId&&start.getTime()<Date.now())start=new Date(Math.ceil(Date.now()/60000)*60000);
  const button=$("#program-submit");
  if(button.disabled)return;
  button.disabled=true;const originalLabel=button.textContent;button.textContent="Finding next available slot…";
  try{
   if(!editingId){
    // Fetch every published item whose end is after the candidate start.
    // The range loop avoids relying on Supabase's default 1,000-row limit.
    const rows=[];let offset=0,batch;
    do{
     const result=await client.from("crtv_programs").select("id,title,starts_at,ends_at").eq("channel_id",channelId).eq("is_published",true).gte("ends_at",start.toISOString()).order("starts_at",{ascending:true}).range(offset,offset+999);
     if(result.error)throw new Error("Could not inspect the existing channel schedule: "+result.error.message);
     batch=result.data||[];rows.push(...batch);offset+=batch.length;
    }while(batch.length===1000);
    for(const item of rows){
     const occupiedStart=new Date(item.starts_at).getTime(),occupiedEnd=new Date(item.ends_at).getTime();
     if(!Number.isFinite(occupiedStart)||!Number.isFinite(occupiedEnd)||occupiedEnd<=start.getTime())continue;
     if(occupiedStart>start.getTime())break;
     if(occupiedStart<=start.getTime()&&occupiedEnd>start.getTime())start=new Date(occupiedEnd);
    }
   }
   const end=new Date(start.getTime()+seconds*1000);
   if(editingId){
    let conflictQuery=client.from("crtv_programs").select("id,title,starts_at,ends_at").eq("channel_id",channelId).eq("is_published",true).lt("starts_at",end.toISOString()).gt("ends_at",start.toISOString()).neq("id",editingId);
    const {data:conflicts,error:conflictError}=await conflictQuery.limit(5);
    if(conflictError)throw new Error("Could not validate schedule conflicts: "+conflictError.message);
    if(conflicts?.length)throw new Error("This edit overlaps existing programming: "+conflicts.map(x=>x.title+" ("+new Date(x.starts_at).toLocaleString()+"–"+new Date(x.ends_at).toLocaleString()+")").join("; ")+". Existing programs were not changed.");
   }
   const youtubeChannelUrl=$("#program-youtube-channel").value.trim();
   if(youtubeChannelUrl&&!/^https:\/\/(?:www\.)?youtube\.com\/(?:@[^\s/]+|channel\/[A-Za-z0-9_-]+|c\/[^\s/]+|user\/[^\s/]+)\/?$/i.test(youtubeChannelUrl))throw new Error("Enter a valid originating YouTube channel URL (for example https://www.youtube.com/@handle).");
   const payload={channel_id:channelId,title,description:$("#program-description").value.trim(),video_id:videoId,youtube_channel_url:youtubeChannelUrl||null,duration_seconds:seconds,is_featured:$("#program-featured")?.checked||false,starts_at:start.toISOString(),ends_at:end.toISOString(),is_published:true};
   const result=editingId?await client.from("crtv_programs").update(payload).eq("id",editingId):await client.from("crtv_programs").insert(payload);
   if(result.error)throw new Error((editingId?"Could not update schedule entry: ":"Could not add schedule entry: ")+result.error.message);
   delete form.dataset.editingId;form.reset();$("#program-runtime").value="";delete $("#program-runtime").dataset.seconds;delete $("#program-video").dataset.videoId;$("#program-submit").textContent="Add schedule entry";$("#cancel-program-edit").hidden=true;$("#runtime-status").textContent="Runtime is read from the selected public YouTube video. End time is calculated from start time + runtime.";
   const scheduledText=start.toLocaleString()+" – "+end.toLocaleString();
   notice(editingId?"Schedule entry updated.":"Schedule entry published in the next available slot: "+scheduledText+". Existing programs were preserved.","ok");
   await loadPrograms();
  }catch(error){notice(error.message,"error");}
  finally{button.disabled=false;button.textContent=form.dataset.editingId?"Update schedule entry":originalLabel;}
 });
 $("#cancel-program-edit").addEventListener("click",()=>{const form=$("#program-form");delete form.dataset.editingId;form.reset();$("#program-runtime").value="";delete $("#program-runtime").dataset.seconds;delete $("#program-video").dataset.videoId;$("#program-submit").textContent="Add schedule entry";$("#cancel-program-edit").hidden=true;$("#runtime-status").textContent="Runtime is read from the selected public YouTube video. End time is calculated from start time + runtime.";notice("Schedule edit cancelled.","ok");});
 $("#program-video").addEventListener("input",()=>{delete $("#program-video").dataset.videoId;delete $("#program-runtime").dataset.seconds;$("#program-runtime").value="";$("#program-end").value="";$("#runtime-status").textContent="Episode changed. Fetch its actual runtime again before saving.";});
 const {data:{session}}=await client.auth.getSession();if(session?.user)await enter(session.user);
 client.auth.onAuthStateChange((_event,session)=>{if(session?.user)enter(session.user);else{if(broadcastRefreshTimer){clearInterval(broadcastRefreshTimer);broadcastRefreshTimer=null;}showDashboard(false);}});
}
init();
})();