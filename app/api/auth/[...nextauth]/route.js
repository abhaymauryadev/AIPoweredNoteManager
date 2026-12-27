 import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import GitHubProvider from "next-auth/providers/github";

import { connectDB } from "@/lib/db";
import User from "@/models/User";
import bcrypt from "bcryptjs";
import { normalizeEmail } from "@/lib/authUtils";
import { isLockedOut, recordFailure, clearFailures } from "@/lib/authRateLimit";

// Valid bcrypt hash, compared against when the user doesn't exist so timing doesn't reveal it.
const DUMMY_HASH = "$2b$10$YudcEJCBV0.bLUbqtfTfb.rUT0r6dM/gH0u3WuyxOzVRBUASUa.YC";

// GitHub's profile doesn't say whether the email is verified, so ask its API.
async function isGithubEmailVerified(accessToken, email) {
  if (!accessToken) return false;
  try {
    const res = await fetch("https://api.github.com/user/emails", {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return false;
    const list = await res.json();
    return Array.isArray(list) && list.some((e) => e.verified === true && normalizeEmail(e.email) === email);
  } catch {
    return false;
  }
}

export const authOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),

    GitHubProvider({
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    }),

    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        const email = normalizeEmail(credentials?.email);
        const password = typeof credentials?.password === "string" ? credentials.password : "";
        if (!email || !password) return null;

        const ip = (req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
        const keys = [`email:${email}`, `ip:${ip}`];
        if ((await Promise.all(keys.map(isLockedOut))).some(Boolean)) {
          throw new Error("Too many failed attempts. Try again later.");
        }

        await connectDB();
        const user = await User.findOne({ email });

        // Always run one bcrypt comparison; give the same null result for every failure.
        const hash = user?.password && user.provider === "credentials" ? user.password : DUMMY_HASH;
        const isValid = await bcrypt.compare(password, hash);

        if (!user || !isValid || hash === DUMMY_HASH) {
          await Promise.all(keys.map(recordFailure));
          return null;
        }

        // Only reached with the correct password, so this doesn't reveal anything to a guesser.
        if (user.emailVerified === false) throw new Error("EMAIL_NOT_VERIFIED");

        await clearFailures(keys[0]);
        return {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
        };
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google" || account?.provider === "github") {
        const email = normalizeEmail(user?.email);
        if (!email) return false; // can't safely identify the account

        await connectDB();
        const existingUser = await User.findOne({ email });

        if (!existingUser) {
          const created = await User.create({
            name: user.name || email.split("@")[0],
            email,
            provider: account.provider,
            providerId: account.providerAccountId,
          });
          user.id = created._id.toString();
          return true;
        }

        if (existingUser.provider === account.provider) {
          // Same provider as before: the same person signing in again.
          user.id = existingUser._id.toString();
          return true;
        }

        // The email belongs to an account created another way. Only link it when the provider
        // vouches that the email is verified; otherwise anyone could pre-register someone's
        // email with a password and take over their account when they first sign in with OAuth.
        const emailVerified =
          account.provider === "google"
            ? profile?.email_verified === true
            : await isGithubEmailVerified(account.access_token, email);
        if (!emailVerified) return false;

        // Linking drops any password so a pre-registered password can no longer be used.
        existingUser.provider = account.provider;
        existingUser.providerId = account.providerAccountId;
        existingUser.password = "";
        await existingUser.save();
        user.id = existingUser._id.toString();
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id || user._id?.toString();
        token.email = user.email;
        token.name = user.name;
        return token;
      }

      // On later requests, make sure the account still exists. Throwing makes the session invalid.
      if (token?.id) {
        await connectDB();
        if (!(await User.exists({ _id: token.id }))) throw new Error("Account no longer exists");
      }
      return token;
    },
    async session({ session, token }) {
      if (token) {
        session.user.id = token.id;
        session.user.email = token.email;
        session.user.name = token.name;
      }
      return session;
    },
  },
  pages: {
    signIn: "/auth/login",
    error: "/auth/login",
  },
  secret: process.env.NEXTAUTH_SECRET,
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
