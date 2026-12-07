import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/PageHeader";

export const metadata = { title: "Edits & Approvals" };

export default async function FrameioPage({ params }: { params: Promise<{ clientId: string }> }) {
  await requireUser();
  const { clientId } = await params;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  return (
    <>
      <PageHeader title="Edits & Approvals" sub={`${client?.name ?? ""} · latest edit per idea`} />
      <div className="content content-narrow">
        <div className="card empty">Video uploads, versions and timecoded comments are coming next. You&apos;ll see each idea&apos;s latest edit here.</div>
        <p className="note" style={{ margin: 0 }}>Upload a cut, add new versions, and review it frame by frame with the team.</p>
      </div>
    </>
  );
}
