import { redirect } from "next/navigation";
import { setupDone } from "@/lib/auth";
import { setupCode } from "@/lib/secrets";
import { AuthCard } from "@/components/AuthCard";
import { SetupForm } from "@/components/AuthForms";

export const metadata = { title: "Set up ContentLab" };

export default async function SetupPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (await setupDone()) redirect("/login");
  const code = (await searchParams).code ?? "";
  if (code !== setupCode()) {
    return (
      <AuthCard title="Set up ContentLab" sub="Create the first admin account.">
        <div className="banner info" style={{ flexDirection: "column", alignItems: "flex-start" }}>
          <span>
            For safety, setup needs the private link printed in the server logs. On Railway: open the service, then
            Deployments, the latest deployment, View logs, and look for the line starting “First-time setup”.
          </span>
        </div>
        {code && <div className="error-panel">That setup link isn&apos;t valid. Copy the full link from the logs.</div>}
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Set up ContentLab" sub="Create the first admin account. You can invite your team and clients next.">
      <SetupForm code={code} />
    </AuthCard>
  );
}
