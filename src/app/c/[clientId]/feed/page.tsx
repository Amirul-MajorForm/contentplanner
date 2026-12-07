import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { viewUrl } from "@/lib/storage";
import { FeedPreview, type FeedTile } from "@/components/FeedPreview";

export const metadata = { title: "Feed preview" };

export default async function FeedPage({ params }: { params: Promise<{ clientId: string }> }) {
  const user = await requireUser();
  const { clientId } = await params;
  const [client, ideas] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { name: true, igHandle: true, tiktokHandle: true } }),
    db.idea.findMany({
      where: {
        clientId,
        stage: { not: "archived" },
        OR: [{ postDate: { not: null } }, { stage: "posted" }],
        ...(user.isTeam ? {} : { sharedWithClient: true }),
      },
      orderBy: [{ postDate: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      select: {
        id: true,
        title: true,
        format: true,
        platforms: true,
        stage: true,
        postDate: true,
        edits: {
          where: user.isTeam ? {} : { sharedWithClient: true },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: {
            id: true,
            caption: true,
            status: true,
            versions: {
              where: { uploaded: true },
              orderBy: { number: "desc" },
              take: 1,
              select: { thumbKey: true },
            },
          },
        },
      },
    }),
  ]);
  if (!client) return null;

  const tiles: FeedTile[] = await Promise.all(
    ideas.map(async (i) => {
      const edit = i.edits[0];
      const thumbKey = edit?.versions[0]?.thumbKey;
      return {
        id: i.id,
        title: i.title,
        format: i.format,
        platforms: i.platforms,
        stage: i.stage,
        postDate: i.postDate?.toISOString() ?? null,
        thumbUrl: thumbKey ? await viewUrl(thumbKey) : null,
        editId: edit?.id ?? null,
        approved: edit?.status === "approved",
        caption: edit?.caption ?? null,
      };
    }),
  );

  const undated = user.isTeam
    ? await db.idea.count({ where: { clientId, stage: { in: ["shortlist", "confirmed"] }, postDate: null } })
    : 0;

  return (
    <FeedPreview
      clientId={clientId}
      clientName={client.name}
      handles={{ ig: client.igHandle, tiktok: client.tiktokHandle }}
      tiles={tiles}
      isTeam={user.isTeam}
      undated={undated}
    />
  );
}
