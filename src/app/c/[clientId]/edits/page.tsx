import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listEdits } from "@/lib/edits";
import { storageMode } from "@/lib/storage";
import { EditsView } from "@/components/edits/EditsView";

export const metadata = { title: "Edits & Approvals" };

export default async function EditsPage({ params }: { params: Promise<{ clientId: string }> }) {
  const user = await requireUser();
  const { clientId } = await params;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  if (!client) notFound();
  const [edits, ideas] = await Promise.all([
    listEdits(clientId, undefined, !user.isTeam),
    db.idea.findMany({ where: { clientId, stage: { not: "archived" }, ...(user.isTeam ? {} : { sharedWithClient: true }) }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true } }),
  ]);
  return <EditsView clientId={clientId} clientName={client.name} edits={edits} ideas={ideas} storageOn={storageMode() !== "off"} canUpload={user.isTeam} />;
}
