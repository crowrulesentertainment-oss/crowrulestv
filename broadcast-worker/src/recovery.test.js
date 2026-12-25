import test from "node:test";
import assert from "node:assert/strict";
import { fallbackRecoveryAction } from "./recovery.js";

test("healthy fallback waits until primary retry window", () => {
  assert.equal(fallbackRecoveryAction({now:100, fallbackAlive:true, primaryRetryAt:200}), "wait");
});
test("healthy fallback retries primary when retry window opens", () => {
  assert.equal(fallbackRecoveryAction({now:200, fallbackAlive:true, primaryRetryAt:200}), "retry_primary");
});
test("failed fallback is restarted only after its retry backoff", () => {
  assert.equal(fallbackRecoveryAction({now:199, fallbackAlive:false, fallbackRetryAt:200}), "wait");
  assert.equal(fallbackRecoveryAction({now:200, fallbackAlive:false, fallbackRetryAt:200}), "restart_fallback");
});
