import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import User from "@/models/User";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { checkRegisterLimit } from "@/lib/authRateLimit";
import { emailVerificationEnabled, sendVerificationEmail } from "@/lib/mailer";
import { normalizeEmail, isValidEmail, passwordError } from "@/lib/authUtils";

export async function POST(req) {
  try {
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
    const { allowed } = await checkRegisterLimit(ip);
    if (!allowed) {
      return NextResponse.json({ error: "Too many sign-ups. Please try again later." }, { status: 429 });
    }

    const body = await req.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = normalizeEmail(body?.email);
    const password = body?.password;

    // Validation
    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "All fields are required" },
        { status: 400 }
      );
    }

    if (name.length > 100) {
      return NextResponse.json({ error: "Name is too long" }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return NextResponse.json({ error: "Please enter a valid email address" }, { status: 400 });
    }

    const pwError = passwordError(password);
    if (pwError) {
      return NextResponse.json({ error: pwError }, { status: 400 });
    }

    await connectDB();

    const verify = emailVerificationEnabled();

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      if (verify) {
        // Same answer as a fresh sign-up, so the response doesn't reveal which emails are registered.
        return NextResponse.json({ message: "Check your email to finish creating your account.", verify: true }, { status: 202 });
      }
      return NextResponse.json(
        { error: "User with this email already exists" },
        { status: 400 }
      );
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    const token = crypto.randomBytes(32).toString("hex");

    // Create user
    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      provider: "credentials",
      ...(verify && {
        emailVerified: false,
        verifyTokenHash: crypto.createHash("sha256").update(token).digest("hex"),
        verifyExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }),
    });

    if (verify) {
      const base = process.env.NEXTAUTH_URL || new URL(req.url).origin;
      const url = `${base}/api/auth/verify?token=${token}&email=${encodeURIComponent(email)}`;
      try {
        await sendVerificationEmail(email, url);
      } catch (mailError) {
        console.error("Verification email failed:", mailError);
      }
      return NextResponse.json({ message: "Check your email to finish creating your account.", verify: true }, { status: 202 });
    }

    return NextResponse.json(
      {
        message: "User created successfully",
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

