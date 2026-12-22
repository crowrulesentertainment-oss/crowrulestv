const SUPPORTED = new Set(["direct_media", "live_input"]);
const https = value => typeof value === "string" && /^https:\/\//i.test(value);

export function preflightSchedules(channels, schedules, now = new Date(), configuredKeys = new Set()) {
  const issues = [];
  const start = now.getTime();
  const horizon = start + 24 * 60 * 60 * 1000;
  const active = (schedules || []).filter(item => item.enabled && Date.parse(item.ends_at) > start && Date.parse(item.starts_at) < horizon);
  const byChannel = new Map();
  for (const item of active) {
    if (!byChannel.has(item.channel_id)) byChannel.set(item.channel_id, []);
    byChannel.get(item.channel_id).push(item);
    if (!SUPPORTED.has(item.source_type)) issues.push({severity:"error",channel_id:item.channel_id,item_id:item.id,code:"unsupported_source",message:`Unsupported source type: ${item.source_type}`});
    if (!https(item.source_id)) issues.push({severity:"error",channel_id:item.channel_id,item_id:item.id,code:"invalid_source_url",message:"Source must be an HTTPS URL."});
    const from = Date.parse(item.starts_at), to = Date.parse(item.ends_at);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) issues.push({severity:"error",channel_id:item.channel_id,item_id:item.id,code:"invalid_window",message:"Schedule window has invalid dates or ends before it starts."});
    if (!configuredKeys.has(item.channel_id)) issues.push({severity:"error",channel_id:item.channel_id,item_id:item.id,code:"missing_youtube_key",message:"YouTube Live stream key is not configured in the worker environment."});
  }
  for (const [channelId, items] of byChannel) {
    items.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
    let furthest = null;
    for (const item of items) {
      if (furthest && Date.parse(item.starts_at) < Date.parse(furthest.ends_at)) {
        issues.push({severity:"error",channel_id:channelId,item_id:item.id,code:"schedule_overlap",message:`Overlaps "${furthest.title}" in the enabled schedule.`});
      }
      if (!furthest || Date.parse(item.ends_at) > Date.parse(furthest.ends_at)) furthest = item;
    }
  }
  for (const channel of channels || []) {
    if (!channel.is_active) continue;
    if (!configuredKeys.has(channel.id)) issues.push({severity:"error",channel_id:channel.id,code:"missing_youtube_key",message:"No YouTube Live key is configured for this active channel."});
    if (channel.fallback_enabled && (!SUPPORTED.has(channel.fallback_source_type) || !https(channel.fallback_source_id))) {
      issues.push({severity:"error",channel_id:channel.id,code:"invalid_fallback",message:"Enabled fallback must use a supported source type and HTTPS URL."});
    } else if (!channel.fallback_enabled) {
      issues.push({severity:"warning",channel_id:channel.id,code:"no_fallback",message:"No fallback source is enabled; the channel will go offline when its schedule has a gap."});
    }
  }
  return {checked_at:now.toISOString(),horizon_hours:24,checked_items:active.length,issue_count:issues.length,error_count:issues.filter(x=>x.severity==="error").length,warning_count:issues.filter(x=>x.severity==="warning").length,issues};
}
