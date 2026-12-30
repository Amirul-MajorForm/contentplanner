import { notFound } from "next/navigation";
import { mentionPeople } from "@/lib/ideas";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getEditForReview } from "@/lib/edits";
import { ReviewView } from "@/components/edits/ReviewView";

export async function generateMetadata({ params }: { params: Promise<{ editId: string }> }) {
  const { editId } = await params;
  const e = await db.edit.findUnique({ where: { id: editId }, select: { title: true } });
  return { title: e?.title ?? "Edit" };
}

export default async function EditReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string; editId: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const user = await requireUser();
  const { clientId, editId } = await params;
  const { v } = await searchParams;
  const edit = await getEditForReview(editId, v ? Number(v) : undefined, !user.isTeam);
  if (!edit || edit.clientId !== clientId) notFound();
  const ideas = await db.idea.findMany({
    where: { clientId, stage: { not: "archived" }, ...(user.isTeam ? {} : { sharedWithClient: true }) },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true },
  });
  return <ReviewView clientId={clientId} meId={user.id} isTeam={user.isTeam} ideas={ideas} edit={edit} people={await mentionPeople(clientId)} />;
}
