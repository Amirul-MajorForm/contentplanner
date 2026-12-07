import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listClients } from "@/lib/ideas";
import { AuthCard } from "@/components/AuthCard";
import { signOutAction } from "./auth-actions";

export default async function Home() {
  const user = await requireUser();
  if (!user.isTeam) {
    if (user.clientId) redirect(`/c/${user.clientId}/edits`);
    return (
      <AuthCard title="No brand linked yet" sub="Your login isn't linked to a brand. Ask your MajorForm contact to fix it.">
        <form action={signOutAction}><button className="btn btn-block" type="submit">Sign out</button></form>
      </AuthCard>
    );
  }
  const clients = await listClients();
  const last = (await cookies()).get("lastClient")?.value;
  const target = clients.find((c) => c.id === last) ?? clients[0];
  if (!target) {
    return (
      <main className="content">
        <div className="card empty">No clients yet. Run the seed script or add a client in the database.</div>
      </main>
    );
  }
  redirect(`/c/${target.id}`);
}
