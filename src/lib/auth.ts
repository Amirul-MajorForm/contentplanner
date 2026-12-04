import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { redirect } from "next/navigation";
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
 * - "open": no sign-in. Everyone uses the app as one shared team user.
 *   Temporary, for previewing the app before Google sign-in is set up.
 */
export const authMode: "google" | "open" = process.env.AUTH_GOOGLE_ID ? "google" : "open";

const OPEN_USER = { email: "team@team.local", name: "MajorForm team" };

const providers: NextAuthConfig["providers"] = [];
if (authMode === "google") {
  providers.push(
    Google({
      // Hint Google to show majorform.co accounts first. Still enforced in signIn below.
      authorization: { params: { hd: TEAM_DOMAIN, prompt: "select_account" } },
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

let openUserId: string | null = null;

/**
 * Use in server components and actions. Redirects to /login when signed out.
 * In open mode there is no sign-in: everyone acts as the shared team user.
 */
export async function requireUser(): Promise<SessionUser> {
  if (authMode === "open") {
    if (!openUserId) {
      const u = await db.user.upsert({ where: { email: OPEN_USER.email }, update: {}, create: OPEN_USER });
      openUserId = u.id;
    }
    return { id: openUserId, ...OPEN_USER };
  }
  const session = await auth();
  const u = session?.user;
  if (!u?.id || !u.email) redirect("/login");
  return { id: u.id, name: u.name ?? u.email, email: u.email, image: u.image };
}
