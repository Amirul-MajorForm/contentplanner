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

export async function signInPasscode(formData: FormData) {
  try {
    await signIn("passcode", {
      name: String(formData.get("name") ?? ""),
      passcode: String(formData.get("passcode") ?? ""),
      redirectTo: "/",
    });
  } catch (e) {
    // signIn throws a redirect on success; only map real auth failures.
    if (e instanceof AuthError) redirect("/login?error=passcode");
    throw e;
  }
}
