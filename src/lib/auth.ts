import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { redirect } from "next/navigation";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "./db";

const TEAM_DOMAIN = "majorform.co";

export function isAllowedEmail(email: string | null | undefined) {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  if (e.endsWith(`@${TEAM_DOMAIN}`)) return true;
  const extra = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return extra.includes(e);
}

/**
 * Sign-in modes:
 * - "google": Google sign-in, @majorform.co only (used when AUTH_GOOGLE_ID is set).
 * - "passcode": name + shared TEAM_PASSCODE (used until Google is set up).
 *   In production a TEAM_PASSCODE is required, otherwise nobody can sign in.
 */
export const authMode: "google" | "passcode" = process.env.AUTH_GOOGLE_ID ? "google" : "passcode";
export const passcodeRequired = process.env.NODE_ENV === "production" || !!process.env.TEAM_PASSCODE;
export const passcodeMisconfigured = authMode === "passcode" && process.env.NODE_ENV === "production" && !process.env.TEAM_PASSCODE;

function passcodeMatches(given: string) {
  const expected = process.env.TEAM_PASSCODE ?? "";
  if (!expected) return !passcodeRequired;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Passcode users get a stable placeholder email derived from their name. */
export function passcodeEmail(name: string) {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
  return slug ? `${slug}@team.local` : null;
}

const providers: NextAuthConfig["providers"] = [];
if (authMode === "google") {
  providers.push(
    Google({
      // Hint Google to show majorform.co accounts first. Still enforced in signIn below.
      authorization: { params: { hd: TEAM_DOMAIN, prompt: "select_account" } },
    }),
  );
} else {
  providers.push(
    Credentials({
      id: "passcode",
      name: "Team passcode",
      credentials: { name: { label: "Name" }, passcode: { label: "Passcode", type: "password" } },
      authorize: async (creds) => {
        const name = String(creds?.name ?? "").trim().slice(0, 60);
        const email = passcodeEmail(name);
        if (!email || !passcodeMatches(String(creds?.passcode ?? ""))) return null;
        return { email, name };
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 60 },
  pages: { signIn: "/login", error: "/login" },
  trustHost: true,
  callbacks: {
    async signIn({ user, profile }) {
      const email = user.email ?? profile?.email;
      if (authMode === "passcode") return !!email?.endsWith("@team.local");
      if (!isAllowedEmail(email)) return "/login?error=domain";
      if (profile && profile.email_verified === false) return "/login?error=domain";
      return true;
    },
    async jwt({ token, user, profile }) {
      // On sign-in, make sure the person exists in our User table.
      if (user?.email) {
        const email = user.email.toLowerCase();
        const name = (profile?.name as string | undefined) ?? user.name ?? email.split("@")[0];
        const avatarUrl = (profile?.picture as string | undefined) ?? user.image ?? null;
        const isFirstUser = (await db.user.count({ where: { NOT: { email: { startsWith: "sample+" } } } })) === 0;
        const dbUser = await db.user.upsert({
          where: { email },
          update: { name, avatarUrl },
          create: { email, name, avatarUrl, role: isFirstUser ? "admin" : "member" },
        });
        token.uid = dbUser.id;
        token.role = dbUser.role;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid) session.user.id = token.uid as string;
      (session.user as { role?: string }).role = token.role as string | undefined;
      return session;
    },
  },
});

export type SessionUser = { id: string; name: string; email: string; image?: string | null };

/** Use in server components and actions. Redirects to /login when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const session = await auth();
  const u = session?.user;
  if (!u?.id || !u.email) redirect("/login");
  return { id: u.id, name: u.name ?? u.email, email: u.email, image: u.image };
}
