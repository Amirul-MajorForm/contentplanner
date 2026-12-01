"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/lib/auth";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function signInGoogle(formData: FormData) {
  const next = String(formData.get("next") || "/");
  await signIn("google", { redirectTo: next.startsWith("/") && !next.startsWith("//") ? next : "/" });
}

export async function signInDev(formData: FormData) {
  try {
    await signIn("dev", { email: String(formData.get("email") ?? ""), redirectTo: "/" });
  } catch (e) {
    // signIn throws a redirect on success; only map real auth failures.
    if (e instanceof AuthError) redirect("/login?error=domain");
    throw e;
  }
}
