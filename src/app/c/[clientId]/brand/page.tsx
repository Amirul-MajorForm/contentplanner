import { notFound } from "next/navigation";
import { canSeeClient, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { emptyVoice, type BrandColor, type BrandFont, type BrandVoice } from "@/lib/brand";
import { sameOriginUrl } from "@/lib/storage";
import { BrandKitView } from "@/components/BrandKitView";

export const metadata = { title: "Brand kit" };

export default async function BrandPage({ params }: { params: Promise<{ clientId: string }> }) {
  const user = await requireUser();
  const { clientId } = await params;
  if (!canSeeClient(user, clientId)) notFound();
  const client = await db.client.findUnique({
    where: { id: clientId },
    select: { name: true, color: true, editOnly: true, brandKit: {
        include: {
          logos: { where: { uploaded: true }, orderBy: { createdAt: "asc" } },
          decks: { where: { uploaded: true }, orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
        },
      },
    },
  });
  if (!client) notFound();
  const k = client.brandKit;
  const by = k?.updatedById ? await db.user.findUnique({ where: { id: k.updatedById }, select: { name: true } }) : null;

  return (
    <BrandKitView
      clientId={clientId}
      clientName={client.name}
      appColor={user.isTeam ? client.color : undefined}
      editOnly={user.isTeam ? client.editOnly : undefined}
      kit={{
        colors: (k?.colors ?? []) as BrandColor[],
        fonts: (k?.fonts ?? []) as BrandFont[],
        voice: { ...emptyVoice, ...((k?.voice ?? {}) as Partial<BrandVoice>) },
        imagery: k?.imagery ?? "",
        guideUrl: k?.guideUrl ?? "",
        notes: k?.notes ?? "",
        updatedAt: k?.updatedById ? k.updatedAt.toISOString() : null,
        updatedBy: by?.name ?? null,
        decks: (k?.decks ?? []).map((d) => ({
          id: d.id,
          name: d.name,
          size: d.sizeBytes,
          url: sameOriginUrl(d.key),
          by: d.uploadedBy?.name ?? null,
          at: d.createdAt.toISOString(),
        })),
        logos: (k?.logos ?? []).map((l) => ({ id: l.id, name: l.name, bg: l.bg, url: sameOriginUrl(l.key), ext: l.key.slice(l.key.lastIndexOf(".") + 1) })),
      }}
    />
  );
}
