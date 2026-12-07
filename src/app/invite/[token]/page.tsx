import { db } from "@/lib/db";
import { hashToken } from "@/lib/secrets";
import { AuthCard } from "@/components/AuthCard";
import { InviteForm } from "@/components/AuthForms";

export const metadata = { title: "Join ContentLab" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const u = await db.user.findUnique({ where: { inviteTokenHash: hashToken(token) }, include: { client: { select: { name: true } } } });
  if (!u || u.disabled || !u.inviteExpiresAt || u.inviteExpiresAt < new Date()) {
    return (
      <AuthCard title="Link expired" sub="This link has expired or was already used.">
        <p className="note" style={{ margin: 0 }}>Ask your MajorForm contact to send you a new one.</p>
        <a href="/login" className="btn btn-block">Go to sign in</a>
      </AuthCard>
    );
  }
  const reset = Boolean(u.passwordHash);
  const sub = reset
    ? "Choose a new password for your account."
    : u.role === "client"
      ? `You've been invited to review ${u.client?.name ?? "your brand"}'s content with MajorForm.`
      : "You've been invited to the MajorForm team workspace.";
  return (
    <AuthCard title={reset ? "Reset your password" : "Welcome to ContentLab"} sub={sub}>
      <InviteForm token={token} name={u.name} email={u.email} />
    </AuthCard>
  );
}
