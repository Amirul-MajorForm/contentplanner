import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/PageHeader";

export const metadata = { title: "Frame.io cuts" };

export default async function FrameioPage({ params }: { params: Promise<{ clientId: string }> }) {
  await requireUser();
  const { clientId } = await params;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  return (
    <>
      <PageHeader title="Frame.io cuts" sub={`${client?.name ?? ""} · latest cut per idea`} />
      <div className="content content-narrow">
        <div className="card empty">Frame.io links arrive in phase 3. You&apos;ll see each idea&apos;s latest cut here.</div>
        <p className="note" style={{ margin: 0 }}>Thumbnails and comment counts are pulled from Frame.io.</p>
      </div>
    </>
  );
}
