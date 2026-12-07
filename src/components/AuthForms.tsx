"use client";

import { useActionState } from "react";
import { acceptInviteAction, loginAction, setupAction, type FormState } from "@/app/auth-actions";
import { MIN_PASSWORD } from "@/lib/secrets-shared";

function Field({ id, label, ...rest }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} name={id} className="input" {...rest} />
    </div>
  );
}

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" className="btn btn-primary btn-block" style={{ minHeight: 44 }} disabled={pending}>
      {pending ? "One moment…" : children}
    </button>
  );
}

function Error({ state }: { state: FormState }) {
  return state?.error ? <div className="error-panel" role="alert">{state.error}</div> : null;
}

export function LoginForm({ next, initialError }: { next: string; initialError: string | null }) {
  const [state, action, pending] = useActionState(loginAction, initialError ? { error: initialError } : undefined);
  return (
    <form action={action} className="stack">
      <Error state={state} />
      <input type="hidden" name="next" value={next} />
      <Field id="email" label="Email" type="email" autoComplete="email" required autoFocus={!state?.values?.email} defaultValue={state?.values?.email} />
      <Field id="password" label="Password" type="password" autoComplete="current-password" required autoFocus={!!state?.values?.email} />
      <Submit pending={pending}>Sign in</Submit>
      <p className="note" style={{ margin: 0 }}>Forgot your password? Ask your MajorForm contact for a new sign-in link.</p>
    </form>
  );
}

export function SetupForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(setupAction, undefined);
  return (
    <form action={action} className="stack">
      <Error state={state} />
      <input type="hidden" name="code" value={code} />
      <Field id="name" label="Your name" autoComplete="name" required autoFocus defaultValue={state?.values?.name} />
      <Field id="email" label="Work email" type="email" autoComplete="email" required defaultValue={state?.values?.email} />
      <Field id="password" label="Password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
      <Field id="confirm" label="Password again" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
      <Submit pending={pending}>Create admin account</Submit>
    </form>
  );
}

export function InviteForm({ token, name, email }: { token: string; name: string; email: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction, undefined);
  return (
    <form action={action} className="stack">
      <Error state={state} />
      <input type="hidden" name="token" value={token} />
      <Field id="email" label="Email" value={email} readOnly disabled />
      <Field id="name" label="Your name" defaultValue={state?.values?.name ?? name} autoComplete="name" required />
      <Field id="password" label="Choose a password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required autoFocus />
      <Field id="confirm" label="Password again" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
      <Submit pending={pending}>Save and sign in</Submit>
    </form>
  );
}
