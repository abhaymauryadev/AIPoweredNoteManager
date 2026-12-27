import { NextResponse } from "next/server";
import crypto from "crypto";
import { connectDB } from "@/lib/db";
import User from "@/models/User";
import { normalizeEmail } from "@/lib/authUtils";

// GET /api/auth/verify?token=...&email=...  (link sent by email)
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token") || "";
  const email = normalizeEmail(searchParams.get("email"));
  const login = (status) => NextResponse.redirect(new URL(`/auth/login?verified=${status}`, req.url));

  if (!token || !email) return login("invalid");

  try {
    await connectDB();
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.findOneAndUpdate(
      { email, emailVerified: false, verifyTokenHash: hash, verifyExpires: { $gt: new Date() } },
      { emailVerified: true, $unset: { verifyTokenHash: "", verifyExpires: "" } }
    );
    return login(user ? "1" : "invalid");
  } catch (error) {
    console.error("Email verification failed:", error);
    return login("invalid");
  }
}
