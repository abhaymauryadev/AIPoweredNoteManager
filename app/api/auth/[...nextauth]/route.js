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
        if (keys.some(isLockedOut)) {
          throw new Error("Too many failed attempts. Try again later.");
        }

        await connectDB();
        const user = await User.findOne({ email });

        // Always run one bcrypt comparison; give the same null result for every failure.
        const hash = user?.password && user.provider === "credentials" ? user.password : DUMMY_HASH;
        const isValid = await bcrypt.compare(password, hash);

        if (!user || !isValid || hash === DUMMY_HASH) {
          keys.forEach(recordFailure);
          return null;
        }

        clearFailures(keys[0]);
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
        await connectDB();
        
        let existingUser = await User.findOne({ email: user.email });
        
        if (!existingUser) {
          // Create new user for OAuth provider
          existingUser = await User.create({
            name: user.name,
            email: user.email,
            provider: account.provider,
            providerId: account.providerAccountId,
            password: "", // OAuth users don't need password
          });
        } else if (existingUser.provider !== account.provider) {
          // Update existing user if they're using a different provider
          existingUser.provider = account.provider;
          existingUser.providerId = account.providerAccountId;
          await existingUser.save();
        }

        // Ensure the session uses the MongoDB ObjectId, not provider account id.
        user.id = existingUser._id.toString();
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id || user._id?.toString();
        token.email = user.email;
        token.name = user.name;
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
