import { connectDB } from "./db.js";
import RateLimit from "../models/RateLimit.js";

// Fixed-window counters stored in MongoDB, so limits hold across instances and restarts.
function windowKey(name, windowMs) {
  const start = Math.floor(Date.now() / windowMs) * windowMs;
  return { key: `${name}:${start}`, resetIn: start + windowMs - Date.now(), expiresAt: new Date(start + windowMs * 2) };
}

async function bump(key, expiresAt) {
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt } };
  const opts = { upsert: true, new: true };
  try {
    return await RateLimit.findOneAndUpdate({ key }, update, opts);
  } catch (err) {
    if (err?.code === 11000) return RateLimit.findOneAndUpdate({ key }, update, opts); // concurrent upsert
    throw err;
  }
}

/** Counts one hit. Fails open (allows) if the store is unreachable. */
export async function hit(name, { limit, windowMs }) {
  try {
    await connectDB();
    const w = windowKey(name, windowMs);
    const doc = await bump(w.key, w.expiresAt);
    return { allowed: doc.count <= limit, remaining: Math.max(limit - doc.count, 0), resetIn: w.resetIn };
  } catch (err) {
    console.error("Rate limiter unavailable:", err);
    return { allowed: true, remaining: limit, resetIn: 0 };
  }
}

/** Reads the current count without counting a hit. */
export async function peek(name, windowMs) {
  try {
    await connectDB();
    const doc = await RateLimit.findOne({ key: windowKey(name, windowMs).key });
    return doc?.count ?? 0;
  } catch (err) {
    console.error("Rate limiter unavailable:", err);
    return 0;
  }
}

export async function reset(name, windowMs) {
  try {
    await connectDB();
    await RateLimit.deleteOne({ key: windowKey(name, windowMs).key });
  } catch (err) {
    console.error("Rate limiter unavailable:", err);
  }
}
