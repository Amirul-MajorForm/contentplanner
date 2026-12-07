import { redirect } from "next/navigation";
import { currentUser, googleEnabled, setupDone } from "@/lib/auth";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/AuthForms";
import { signInGoogle } from "../auth-actions";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  google: "That Google account doesn't have a ContentLab login. Sign in with your email and password, or ask an admin to invite you.",
  AccessDenied: "That account doesn't have access.",
  Configuration: "Sign-in isn't set up correctly. Check the AUTH_* variables.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (!(await setupDone())) redirect("/setup");
  if (await currentUser()) redirect("/");
  const sp = await searchParams;
  const error = sp.error ? (ERRORS[sp.error] ?? "Sign-in failed. Try again.") : null;
  const next = sp.callbackUrl?.startsWith("/") ? sp.callbackUrl : "/";
  return (
    <AuthCard title="Sign in" sub="For the MajorForm team and our clients.">
      <LoginForm next={next} initialError={error} />
      {googleEnabled && (
        <form action={signInGoogle}>
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="btn btn-block" style={{ minHeight: 44 }}>Team: sign in with Google</button>
        </form>
      )}
    </AuthCard>
  );
}
