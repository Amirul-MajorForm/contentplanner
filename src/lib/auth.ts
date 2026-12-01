import NextAuth, { type NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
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

/** Local-only shortcut so the app can be run without Google credentials. */
export const devLoginEnabled =
  process.env.NODE_ENV !== "production" && process.env.AUTH_DEV_LOGIN === "1";

const providers: NextAuthConfig["providers"] = [];
if (process.env.AUTH_GOOGLE_ID) {
  providers.push(
    Google({
      // Hint Google to show majorform.co accounts first. Still enforced in signIn below.
      authorization: { params: { hd: TEAM_DOMAIN, prompt: "select_account" } },
    }),
  );
}
if (devLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev sign-in",
      credentials: { email: { label: "Email" } },
      authorize: async (creds) => {
        const email = String(creds?.email ?? "").toLowerCase();
        if (!isAllowedEmail(email)) return null;
        return { email, name: email.split("@")[0] };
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
