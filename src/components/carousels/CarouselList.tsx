"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createCarousel, deleteCarousel, duplicateCarousel } from "@/app/carousel-actions";
import type { Slide } from "@/lib/carousel";
import { fmtDay } from "@/lib/dates";
import { Icon } from "../Icon";
import { PageHeader } from "../PageHeader";
import { useRun } from "../strategy/common";
import { SlideThumb, type PhotoRef } from "./SlideView";

type Row = {
  id: string;
  title: string;
  idea: { id: string; title: string } | null;
  count: number;
  aspect: string;
  accent: string;
  updatedAt: Date;
  cover: Slide | null;
  coverPhoto: PhotoRef | null;
};

export function CarouselList({ clientId, carousels, handle }: { clientId: string; carousels: Row[]; handle: { name: string; at: string } }) {
  const router = useRouter();
  const create = useRun();
  const act = useRun();
  const open = (id: string) => router.push(`/c/${clientId}/carousels/${id}`);
  const newOne = () => create.run(() => createCarousel(clientId), (d) => d && open(d.id));

  return (
    <>
      <PageHeader
        title="Carousels"
        sub="Slides built from a brief, in the client's voice. Link one to an idea when it's for a planned post."
        action={
          <button type="button" className="btn btn-primary" onClick={newOne} disabled={create.pending}>
            <Icon name="plus" size={15} /> {create.pending ? "Creating…" : "New carousel"}
          </button>
        }
      />
      <div className="content">
        {carousels.length === 0 ? (
          <div className="card cl-empty">
            <Icon name="slides" size={28} />
            <h2>No carousels yet</h2>
            <p>Start one from a topic, or open a carousel idea and build it from there. Claude suggests hooks and talking points, then writes the slides.</p>
            <button type="button" className="btn btn-primary" onClick={newOne} disabled={create.pending}>New carousel</button>
          </div>
        ) : (
          <div className="cl-grid">
            {carousels.map((c) => (
              <article key={c.id} className="card cl-card">
                <Link href={`/c/${clientId}/carousels/${c.id}`} className="cl-cover" aria-label={`Open ${c.title}`}>
                  {c.cover ? (
                    <SlideThumb slide={c.cover} aspect={c.aspect} accent={c.accent} photo={c.coverPhoto} handle={handle} index={0} total={c.count} width={220} />
                  ) : (
                    <span className="cl-blank"><Icon name="slides" size={22} />Empty</span>
                  )}
                </Link>
                <div className="cl-meta">
                  <Link href={`/c/${clientId}/carousels/${c.id}`} className="cl-title">{c.title}</Link>
                  <span className="note">
                    {c.count} slide{c.count === 1 ? "" : "s"} · {c.aspect} · {fmtDay(c.updatedAt)}
                  </span>
                  {c.idea && (
                    <Link href={`/c/${clientId}/ideas/${c.idea.id}`} className="cl-idea"><Icon name="bulb" size={13} />{c.idea.title}</Link>
                  )}
                </div>
                <div className="cl-actions">
                  <button type="button" className="icon-btn alt" aria-label={`Duplicate ${c.title}`} disabled={act.pending} onClick={() => act.run(() => duplicateCarousel(c.id), undefined, "Duplicated")}>
                    <Icon name="file" size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn alt"
                    aria-label={`Delete ${c.title}`}
                    disabled={act.pending}
                    onClick={() => confirm(`Delete "${c.title}" and its photos? This can't be undone.`) && act.run(() => deleteCarousel(c.id), undefined, "Carousel deleted")}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
