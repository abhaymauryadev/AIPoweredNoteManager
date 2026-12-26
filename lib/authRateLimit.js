// In-memory limiter for credential attempts: 5 failures per key per 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

if (!global._authFailStore) global._authFailStore = new Map();
const store = global._authFailStore;

function recent(key) {
  const now = Date.now();
  const list = (store.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) store.set(key, list);
  else store.delete(key);
  return list;
}

export function isLockedOut(key) {
  return recent(key).length >= MAX_FAILURES;
}

export function recordFailure(key) {
  const list = recent(key);
  list.push(Date.now());
  store.set(key, list);
}

export function clearFailures(key) {
  store.delete(key);
}
