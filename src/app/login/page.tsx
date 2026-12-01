import { redirect } from "next/navigation";
import { auth, authMode, passcodeMisconfigured, passcodeRequired } from "@/lib/auth";
import { db } from "@/lib/db";
import { signInGoogle, signInPasscode } from "../auth-actions";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  domain: "That account isn't on the MajorForm team. Sign in with your @majorform.co Google account.",
  AccessDenied: "That account isn't on the MajorForm team. Sign in with your @majorform.co Google account.",
  passcode: "That passcode isn't right. Check with the team and try again.",
  Configuration: "Sign-in isn't set up correctly. Check the AUTH_* variables.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = await auth();
  if (session?.user?.id) redirect("/");
  const sp = await searchParams;
  const error = sp.error ? (ERRORS[sp.error] ?? "Sign-in failed. Try again.") : null;

  // Names already used with the passcode, offered as suggestions.
  const known =
    authMode === "passcode"
      ? await db.user.findMany({ where: { email: { endsWith: "@team.local" } }, select: { name: true }, orderBy: { name: "asc" } })
      : [];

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
            {authMode === "google"
              ? "For the MajorForm team. Sign in with your work Google account."
              : "For the MajorForm team. Enter your name and the team passcode."}
          </p>
        </div>
        {error && <div className="error-panel">{error}</div>}

        {authMode === "google" ? (
          <form action={signInGoogle}>
            <input type="hidden" name="next" value={sp.callbackUrl ?? "/"} />
            <button type="submit" className="btn btn-primary btn-block" style={{ minHeight: 44 }}>
              Sign in with Google
            </button>
          </form>
        ) : passcodeMisconfigured ? (
          <div className="error-panel">Sign-in is locked: set TEAM_PASSCODE on the server, then redeploy.</div>
        ) : (
          <form action={signInPasscode} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field">
              <label className="label" htmlFor="name">
                Your name
              </label>
              <input
                id="name"
                name="name"
                className="input"
                autoComplete="name"
                list="known-names"
                placeholder="e.g. Aisyah"
                maxLength={60}
                required
              />
              <datalist id="known-names">
                {known.map((k) => (
                  <option key={k.name} value={k.name} />
                ))}
              </datalist>
            </div>
            {passcodeRequired && (
              <div className="field">
                <label className="label" htmlFor="passcode">
                  Team passcode
                </label>
                <input id="passcode" name="passcode" type="password" className="input" autoComplete="current-password" required />
              </div>
            )}
            <button type="submit" className="btn btn-primary btn-block">
              Sign in
            </button>
            <p className="note" style={{ margin: 0 }}>
              Use the same name each time so your ideas and votes stay yours.
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
