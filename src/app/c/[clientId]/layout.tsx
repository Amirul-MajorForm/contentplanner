import { notFound } from "next/navigation";
import { authMode, requireUser } from "@/lib/auth";
import { listClients } from "@/lib/ideas";
import { Shell } from "@/components/Shell";

export default async function ClientLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ clientId: string }>;
}) {
  const user = await requireUser();
  const { clientId } = await params;
  const clients = await listClients();
  const client = clients.find((c) => c.id === clientId);
  if (!client) notFound();
  const slim = (c: (typeof clients)[number]) => ({ id: c.id, name: c.name, accent: c.accent });
  return (
    <Shell client={slim(client)} clients={clients.map(slim)} user={{ ...user, open: authMode === "open" }}>
      {children}
    </Shell>
  );
}
