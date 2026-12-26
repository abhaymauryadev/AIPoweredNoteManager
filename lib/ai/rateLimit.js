import { hit } from "../rateLimit.js";

// Per-user AI limit: 10 requests per 60 seconds, shared across instances.
export function checkRateLimit(userId) {
  return hit(`ai:${userId}`, { limit: 10, windowMs: 60 * 1000 });
}
