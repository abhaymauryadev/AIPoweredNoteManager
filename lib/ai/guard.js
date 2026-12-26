import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route.js";
import { checkRateLimit } from "@/lib/ai/rateLimit.js";

// Max characters accepted per field (keeps token spend bounded).
export const AI_LIMITS = { content: 20000, prompt: 2000, context: 20000 };

const json = (message, status) => NextResponse.json({ message }, { status });

/**
 * Shared wrapper for AI routes: auth, rate limit, body parsing, length caps, error handling.
 * `required` fields must be non-empty strings; `optional` fields, if present, must be strings.
 * `run(fields)` returns the JSON payload.
 */
export async function guardedAI(req, { required = [], optional = [] }, run) {
  const session = await getServerSession(authOptions);
  if (!session) return json("Unauthorized", 401);

  const { allowed, resetIn } = await checkRateLimit(session.user.id);
  if (!allowed) {
    return json(`Rate limit exceeded. Try again in ${Math.ceil(resetIn / 1000)}s.`, 429);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json("Invalid JSON body", 400);
  }

  const fields = {};
  for (const name of [...required, ...optional]) {
    const value = body?.[name];
    const isRequired = required.includes(name);
    if (value == null || value === "") {
      if (isRequired) return json(`${name[0].toUpperCase()}${name.slice(1)} is required`, 400);
      fields[name] = null;
      continue;
    }
    if (typeof value !== "string") return json(`${name} must be a string`, 400);
    if (value.length > AI_LIMITS[name]) {
      return json(`${name} is too long (max ${AI_LIMITS[name]} characters)`, 413);
    }
    fields[name] = value;
  }

  try {
    return NextResponse.json(await run(fields), { status: 200 });
  } catch (error) {
    console.error("AI request failed:", error);
    return json("AI service is unavailable. Please try again.", 502);
  }
}
