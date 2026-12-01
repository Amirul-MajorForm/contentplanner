import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listClients } from "@/lib/ideas";

export default async function Home() {
  await requireUser();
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
