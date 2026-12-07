"use server";

import { AuthError } from "next-auth";
import { db } from "@/lib/db";
import { loginLocked, setupDone, signIn, signOut } from "@/lib/auth";
import { MIN_PASSWORD, hashPassword, hashToken, setupCode } from "@/lib/secrets";

/** `values` refills text fields, since React resets the form after each submit. */
export type FormState = { error?: string; values?: Record<string, string> } | undefined;

const safeNext = (next: unknown) => {
  const n = String(next || "/");
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
};

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function signInGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const values = { email };
  if (!email || !password) return { error: "Enter your email and password.", values };
  if (loginLocked(email)) return { error: "Too many tries. Wait 10 minutes and try again.", values };
  try {
    await signIn("credentials", { email, password, redirectTo: safeNext(formData.get("next")) });
  } catch (e) {
    if (e instanceof AuthError) return { error: "That email and password don't match an active account.", values };
    throw e; // the redirect after a successful sign-in
  }
}

function checkPassword(password: string, confirm: string) {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

/** First run: create the first admin. Needs the code printed in the server logs. */
export async function setupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (await setupDone()) return { error: "Setup is already done. Sign in instead." };
  if (String(formData.get("code") ?? "") !== setupCode()) return { error: "That setup link isn't valid. Copy the full link from the server logs." };
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const values = { name, email };
  if (!name) return { error: "Add your name.", values };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email.", values };
  const bad = checkPassword(password, String(formData.get("confirm") ?? ""));
  if (bad) return { error: bad, values };
  const passwordHash = await hashPassword(password);
  await db.user.upsert({
    where: { email },
    update: { name, passwordHash, role: "admin", disabled: false, clientId: null },
    create: { email, name, passwordHash, role: "admin" },
  });
  return signInAfterPassword(email, password);
}

/** Invite and reset links: set a password, then sign straight in. */
export async function acceptInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const u = token ? await db.user.findUnique({ where: { inviteTokenHash: hashToken(token) } }) : null;
  if (!u || u.disabled || !u.inviteExpiresAt || u.inviteExpiresAt < new Date()) {
    return { error: "This link has expired or was already used. Ask for a new one." };
  }
  const name = String(formData.get("name") ?? "").trim() || u.name;
  const password = String(formData.get("password") ?? "");
  const bad = checkPassword(password, String(formData.get("confirm") ?? ""));
  if (bad) return { error: bad, values: { name } };
  await db.user.update({
    where: { id: u.id },
    data: { name, passwordHash: await hashPassword(password), inviteTokenHash: null, inviteExpiresAt: null },
  });
  return signInAfterPassword(u.email, password);
}

async function signInAfterPassword(email: string, password: string): Promise<FormState> {
  try {
    await signIn("credentials", { email, password, redirectTo: "/" });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Your password is saved, but signing in failed. Try the sign-in page." };
    throw e;
  }
}
