export function fallbackRecoveryAction({ now, fallbackAlive, primaryRetryAt = 0, fallbackRetryAt = 0 }) {
  if (!fallbackAlive) return now >= fallbackRetryAt ? "restart_fallback" : "wait";
  return now >= primaryRetryAt ? "retry_primary" : "wait";
}
