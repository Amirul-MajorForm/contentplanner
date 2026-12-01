import { redirect } from "next/navigation";
import { auth, devLoginEnabled } from "@/lib/auth";
import { signInDev, signInGoogle } from "../auth-actions";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  domain: "That account isn't on the MajorForm team. Sign in with your @majorform.co Google account.",
  AccessDenied: "That account isn't on the MajorForm team. Sign in with your @majorform.co Google account.",
  Configuration: "Sign-in isn't set up yet. Check AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await auth();
  if (session?.user?.id) redirect("/");
  const sp = await searchParams;
  const error = sp.error ? (ERRORS[sp.error] ?? "Sign-in failed. Try again.") : null;
  const googleReady = !!process.env.AUTH_GOOGLE_ID;

  return (
    <main className="login" data-accent="blue">
      <div className="card login-card">
        <div className="logo" style={{ padding: 0 }}>
          <div className="logo-mark" />
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 15 }}>MajorForm Studio</span>
        </div>
        <div>
          <h1>Content planner</h1>
          <p className="secondary" style={{ margin: "4px 0 0" }}>
            For the MajorForm team. Sign in with your work Google account.
          </p>
        </div>
        {error && <div className="error-panel">{error}</div>}
        {googleReady ? (
          <form action={signInGoogle}>
            <input type="hidden" name="next" value={sp.callbackUrl ?? "/"} />
            <button type="submit" className="btn btn-primary btn-block" style={{ minHeight: 44 }}>
              Sign in with Google
            </button>
          </form>
        ) : (
          <p className="note" style={{ margin: 0 }}>
            Google sign-in isn&apos;t configured (AUTH_GOOGLE_ID is empty).
          </p>
        )}
        {devLoginEnabled && (
          <form action={signInDev} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label className="label" htmlFor="dev-email">
              Dev sign-in (local only)
            </label>
            <input id="dev-email" name="email" type="email" className="input" placeholder="you@majorform.co" required />
            <button type="submit" className="btn btn-block">
              Continue
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
