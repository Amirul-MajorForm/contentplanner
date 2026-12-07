import { notFound } from "next/navigation";
import { requireTeamPage } from "@/lib/auth";
import { db } from "@/lib/db";
import { aiEnabled } from "@/lib/ai";
import { sameOriginUrl } from "@/lib/storage";
import type { Pointers, Slide, SlideFormat } from "@/lib/carousel";
import { Studio } from "@/components/carousels/Studio";

export const metadata = { title: "Carousel studio" };

export default async function CarouselStudioPage({ params }: { params: Promise<{ clientId: string; carouselId: string }> }) {
  await requireTeamPage();
  const { clientId, carouselId } = await params;
  const [c, client, ideas] = await Promise.all([
    db.carousel.findUnique({ where: { id: carouselId }, include: { photos: { where: { uploaded: true }, orderBy: { createdAt: "asc" } } } }),
    db.client.findUnique({ where: { id: clientId }, select: { name: true, igHandle: true } }),
    db.idea.findMany({ where: { clientId, stage: { not: "archived" } }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true }, take: 200 }),
  ]);
  if (!c || !client || c.clientId !== clientId) notFound();
  return (
    <Studio
      clientId={clientId}
      aiOn={aiEnabled()}
      ideas={ideas}
      handle={{ name: client.name, at: client.igHandle || client.name.toLowerCase().replace(/[^a-z0-9]+/g, "") }}
      photos={c.photos.map((p) => ({ id: p.id, url: sameOriginUrl(p.key) }))}
      carousel={{
        id: c.id,
        title: c.title,
        topic: c.topic,
        ideaId: c.ideaId,
        format: c.format as SlideFormat,
        slideCount: c.slideCount,
        aspect: c.aspect,
        accent: c.accent,
        pointers: c.pointers as Pointers | null,
        slides: c.slides as Slide[],
        caption: c.caption,
        hasPrevious: c.previous != null,
        updatedAt: c.updatedAt.toISOString(),
      }}
    />
  );
}
