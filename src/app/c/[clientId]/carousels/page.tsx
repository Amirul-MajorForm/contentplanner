import { notFound } from "next/navigation";
import { requireTeamPage } from "@/lib/auth";
import { db } from "@/lib/db";
import { sameOriginUrl } from "@/lib/storage";
import type { Slide } from "@/lib/carousel";
import { CarouselList } from "@/components/carousels/CarouselList";

export const metadata = { title: "Carousels" };

export default async function CarouselsPage({ params }: { params: Promise<{ clientId: string }> }) {
  await requireTeamPage();
  const { clientId } = await params;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true, igHandle: true } });
  if (!client) notFound();
  const rows = await db.carousel.findMany({
    where: { clientId },
    orderBy: { updatedAt: "desc" },
    include: { idea: { select: { id: true, title: true } }, photos: { where: { uploaded: true }, select: { id: true, key: true } } },
  });
  return (
    <CarouselList
      clientId={clientId}
      handle={{ name: client.name, at: client.igHandle || client.name.toLowerCase().replace(/[^a-z0-9]+/g, "") }}
      carousels={rows.map((c) => {
        const slides = c.slides as Slide[];
        const cover = slides[0] ?? null;
        const photo = cover?.photoId ? c.photos.find((p) => p.id === cover.photoId) : null;
        return {
          id: c.id,
          title: c.title,
          idea: c.idea,
          count: slides.length,
          aspect: c.aspect,
          accent: c.accent,
          updatedAt: c.updatedAt,
          cover,
          coverPhoto: photo ? { id: photo.id, url: sameOriginUrl(photo.key) } : null,
        };
      })}
    />
  );
}
