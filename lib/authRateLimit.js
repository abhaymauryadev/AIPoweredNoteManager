import { hit, peek, reset } from "./rateLimit.js";

// Failed credential attempts: 5 per key per 15 minutes (shared across instances).
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export async function isLockedOut(key) {
  return (await peek(`authfail:${key}`, WINDOW_MS)) >= MAX_FAILURES;
}

export function recordFailure(key) {
  return hit(`authfail:${key}`, { limit: MAX_FAILURES, windowMs: WINDOW_MS });
}

export function clearFailures(key) {
  return reset(`authfail:${key}`, WINDOW_MS);
}

// Registration: 10 sign-ups per IP per hour (slows scripted account creation and email probing).
export function checkRegisterLimit(ip) {
  return hit(`register:${ip}`, { limit: 10, windowMs: 60 * 60 * 1000 });
}
