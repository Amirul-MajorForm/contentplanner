import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { notFound, redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";
import { authSecret, verifyPassword } from "./secrets";

/**
 * Sign-in: email + password for everyone (team and client logins), created from invite links.
 * Google sign-in is an optional extra for team members who already have an account
 * (set AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).
 */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID);

// Simple brute-force brake: 8 failed tries per email locks it for 10 minutes (per server process).
const failures = new Map<string, { n: number; until: number }>();
export function loginLocked(email: string) {
  const f = failures.get(email);
  return Boolean(f && f.n >= 8 && f.until > Date.now());
}
function noteFailure(email: string) {
  const f = failures.get(email);
  const n = f && f.until > Date.now() ? f.n + 1 : 1;
  failures.set(email, { n, until: Date.now() + 10 * 60_000 });
}

const providers: NextAuthConfig["providers"] = [
  Credentials({
    credentials: { email: {}, password: {} },
    async authorize(raw) {
      const email = String(raw?.email ?? "").trim().toLowerCase();
      const password = String(raw?.password ?? "");
      if (!email || !password || loginLocked(email)) return null;
      const u = await db.user.findUnique({ where: { email } });
      if (!u || u.disabled || !(await verifyPassword(password, u.passwordHash))) {
        noteFailure(email);
        return null;
      }
      failures.delete(email);
      await db.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } });
      return { id: u.id, email: u.email, name: u.name };
    },
  }),
];
if (googleEnabled) providers.push(Google({ authorization: { params: { prompt: "select_account" } } }));

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  secret: authSecret(),
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 60 },
  pages: { signIn: "/login", error: "/login" },
  trustHost: true,
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google") return true;
      // Google only signs in team members who already have an active account.
      const u = user.email ? await db.user.findUnique({ where: { email: user.email.toLowerCase() } }) : null;
      if (!u || u.disabled || u.role === "client") return "/login?error=google";
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const u = await db.user.findUnique({ where: { email: user.email.toLowerCase() }, select: { id: true } });
        if (u) token.uid = u.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid) session.user.id = token.uid as string;
      return session;
    },
  },
});

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string | null;
  avatarIcon: string | null;
  role: Role;
  /** Client logins only: their brand. */
  clientId: string | null;
  isTeam: boolean;
  isAdmin: boolean;
  /** Has finished or skipped the client welcome tour. */
  tourSeen: boolean;
};

let hasAdmin = false;
/** True once the first admin has set a password (first-run setup is done). */
export async function setupDone() {
  if (hasAdmin) return true;
  hasAdmin = (await db.user.count({ where: { role: "admin", passwordHash: { not: null } } })) > 0;
  return hasAdmin;
}

/** The signed-in person, fresh from the database (so role changes and removals apply at once), or null. */
export async function currentUser(): Promise<SessionUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const u = await db.user.findUnique({ where: { id } });
  if (!u || u.disabled || !u.passwordHash) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    avatarColor: u.avatarColor,
    avatarIcon: u.avatarIcon,
    role: u.role,
    clientId: u.role === "client" ? u.clientId : null,
    isTeam: u.role !== "client",
    isAdmin: u.role === "admin",
    tourSeen: !!u.tourSeenAt,
  };
}

/** Use in pages and actions. Sends signed-out visitors to /login (or /setup before the first admin exists). */
export async function requireUser(): Promise<SessionUser> {
  const u = await currentUser();
  if (u) return u;
  if (!(await setupDone())) redirect("/setup");
  redirect("/login");
}

export class AccessError extends Error {
  constructor(message = "You don't have access to that.") {
    super(message);
  }
}

/** Team only (admins and members). Pages show a 404 to clients; actions throw. */
export async function requireTeam(): Promise<SessionUser> {
  const u = await requireUser();
  if (!u.isTeam) throw new AccessError("Only the MajorForm team can do that.");
  return u;
}
export async function requireTeamPage(): Promise<SessionUser> {
  const u = await requireUser();
  if (!u.isTeam) notFound();
  return u;
}
export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (!u.isAdmin) throw new AccessError("Only admins can do that.");
  return u;
}

/** Can this person see this client's workspace at all? */
export function canSeeClient(u: SessionUser, clientId: string) {
  return u.isTeam || u.clientId === clientId;
}
