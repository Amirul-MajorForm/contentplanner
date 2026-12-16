import { notFound } from "next/navigation";
import { canSeeClient, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DocumentsView } from "@/components/DocumentsView";

export const metadata = { title: "Documents" };

export default async function DocumentsPage({ params }: { params: Promise<{ clientId: string }> }) {
  const user = await requireUser();
  const { clientId } = await params;
  if (!canSeeClient(user, clientId)) notFound();
  const [client, docs] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { name: true } }),
    db.document.findMany({
      where: { clientId },
      orderBy: { createdAt: "desc" },
      include: {
        createdBy: { select: { name: true, role: true } },
        comments: { orderBy: { createdAt: "asc" }, include: { user: { select: { id: true, name: true, role: true } } } },
      },
    }),
  ]);
  if (!client) notFound();

  return (
    <DocumentsView
      clientId={clientId}
      clientName={client.name}
      viewer={{ id: user.id, isTeam: user.isTeam }}
      docs={docs.map((d) => ({
        id: d.id,
        title: d.title,
        url: d.url,
        category: d.category,
        note: d.note,
        createdAt: d.createdAt.toISOString(),
        createdById: d.createdById,
        by: d.createdBy ? { name: d.createdBy.name, isClient: d.createdBy.role === "client" } : null,
        comments: d.comments.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.createdAt.toISOString(),
          user: { id: c.user.id, name: c.user.name, isClient: c.user.role === "client" },
        })),
      }))}
    />
  );
}
