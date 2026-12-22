import test from "node:test";
import assert from "node:assert/strict";
import { preflightSchedules } from "./preflight.js";

const now = new Date("2026-12-21T12:00:00Z");
const channel = {id:"tacoma-nights",name:"Tacoma Nights",is_active:true,fallback_enabled:true,fallback_source_type:"direct_media",fallback_source_id:"https://media.example/fallback.mp4"};
const item = (overrides={}) => ({id:"a",channel_id:"tacoma-nights",title:"Program A",source_type:"direct_media",source_id:"https://media.example/a.mp4",starts_at:"2026-12-21T13:00:00Z",ends_at:"2026-12-21T14:00:00Z",enabled:true,...overrides});

test("valid schedule and configured key pass",()=>{
 const result=preflightSchedules([channel],[item()],now,new Set(["tacoma-nights"]));
 assert.equal(result.error_count,0);
});
test("missing key and invalid source are errors",()=>{
 const result=preflightSchedules([channel],[item({source_id:"http://media.example/a.mp4"})],now);
 assert.ok(result.issues.some(x=>x.code==="missing_youtube_key"));
 assert.ok(result.issues.some(x=>x.code==="invalid_source_url"));
});
test("overlapping enabled schedule entries are detected",()=>{
 const result=preflightSchedules([channel],[item(),item({id:"b",title:"Program B",starts_at:"2026-12-21T13:30:00Z"})],now,new Set(["tacoma-nights"]));
 assert.ok(result.issues.some(x=>x.code==="schedule_overlap"));
});
test("disabled schedule entries are ignored",()=>{
 const result=preflightSchedules([channel],[item({enabled:false})],now,new Set(["tacoma-nights"]));
 assert.equal(result.checked_items,0);
});
test("missing fallback is a warning, not a schedule blocker",()=>{
 const result=preflightSchedules([{...channel,fallback_enabled:false}],[],now,new Set(["tacoma-nights"]));
 assert.ok(result.issues.some(x=>x.code==="no_fallback"&&x.severity==="warning"));
});
