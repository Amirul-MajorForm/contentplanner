"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth";
import { AiError, generate } from "@/lib/ai";
import { buildContext, getStrategy } from "@/lib/strategy";
import { platformName } from "@/lib/mcif";
import { deleteObject, deletePrefix, ensureBucketCors, objectSize, sameOriginUrl, uploadTarget } from "@/lib/storage";
import {
  ASPECTS,
  CAROUSEL_MODULE,
  FORMAT_IDS,
  PointersOutZ,
  SLIDE_FORMATS,
  SlideInZ,
  SlidesOutZ,
  SlideOutZ,
  newSlideId,
  type Pointers,
  type Slide,
} from "@/lib/carousel";
import type { ActionResult } from "./actions";

const json = (v: unknown) => v as Prisma.InputJsonValue;
const revalidate = (clientId: string) => revalidatePath(`/c/${clientId}/carousels`, "layout");

async function run<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AiError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

async function loadCarousel(id: string) {
  const c = await db.carousel.findUnique({
    where: { id },
    include: {
      client: { select: { name: true } },
      idea: { select: { title: true, hook: true, keyMessage: true, cta: true, notes: true, format: true } },
    },
  });
  if (!c) throw new AiError("That carousel no longer exists.");
  return c;
}

// ==========================================================================
// CRUD
// ==========================================================================

export async function createCarousel(clientId: string, ideaId?: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireTeam();
    let title = "Untitled carousel";
    let topic = "";
    if (ideaId) {
      const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true, title: true, hook: true } });
      if (!idea || idea.clientId !== clientId) return { ok: false, error: "That idea no longer exists" };
      title = idea.title;
      topic = idea.hook?.trim() || idea.title;
    }
    const c = await db.carousel.create({ data: { clientId, ideaId: ideaId || null, title, topic, createdById: user.id } });
    revalidate(clientId);
    return { ok: true, data: { id: c.id } };
  });
}

const PatchZ = z
  .object({
    title: z.string().trim().max(200),
    topic: z.string().max(2000),
    ideaId: z.string().max(40).nullable(),
    format: z.enum(FORMAT_IDS),
    slideCount: z.number().int().min(3).max(10),
    aspect: z.enum(ASPECTS.map((a) => a.id) as [string, ...string[]]),
    accent: z.string().regex(/^#[0-9a-f]{6}$/i),
    slides: z.array(SlideInZ).max(20),
    caption: z.string().max(5000),
    pointers: z.object({
      hooks: z.array(z.object({ text: z.string().max(500), picked: z.boolean() })).max(20),
      points: z.array(z.object({ text: z.string().max(500), picked: z.boolean() })).max(30),
    }),
  })
  .partial();

/** Autosave from the studio. */
export async function saveCarousel(id: string, patch: z.input<typeof PatchZ>): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const p = PatchZ.safeParse(patch);
    if (!p.success) return { ok: false, error: "Couldn't save that change" };
    const c = await db.carousel.findUnique({ where: { id }, select: { clientId: true } });
    if (!c) return { ok: false, error: "That carousel no longer exists" };
    if (p.data.ideaId) {
      const idea = await db.idea.findUnique({ where: { id: p.data.ideaId }, select: { clientId: true } });
      if (!idea || idea.clientId !== c.clientId) return { ok: false, error: "That idea no longer exists" };
    }
    const { slides, pointers, title, ...rest } = p.data;
    await db.carousel.update({
      where: { id },
      data: {
        ...rest,
        ...(title !== undefined ? { title: title || "Untitled carousel" } : {}),
        ...(slides ? { slides: json(slides) } : {}),
        ...(pointers ? { pointers: json(pointers) } : {}),
      },
    });
    return { ok: true };
  });
}

export async function deleteCarousel(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const c = await db.carousel.findUnique({ where: { id }, select: { clientId: true } });
    if (!c) return { ok: true };
    await db.carousel.delete({ where: { id } });
    await deletePrefix(`carousels/${id}/`).catch((e) => console.error("Couldn't clear carousel files", e));
    revalidate(c.clientId);
    return { ok: true };
  });
}

export async function duplicateCarousel(id: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireTeam();
    const c = await db.carousel.findUnique({ where: { id } });
    if (!c) return { ok: false, error: "That carousel no longer exists" };
    // Photos stay with the original; the copy keeps the text and layout.
    const slides = (c.slides as Slide[]).map((s) => ({ ...s, photoId: null }));
    const copy = await db.carousel.create({
      data: {
        clientId: c.clientId,
        ideaId: c.ideaId,
        title: `${c.title} (copy)`.slice(0, 200),
        topic: c.topic,
        format: c.format,
        slideCount: c.slideCount,
        aspect: c.aspect,
        accent: c.accent,
        pointers: c.pointers ?? Prisma.DbNull,
        slides: json(slides),
        caption: c.caption,
        createdById: user.id,
      },
    });
    revalidate(c.clientId);
    return { ok: true, data: { id: copy.id } };
  });
}

// ==========================================================================
// Photos (resized to JPEG in the browser, served same-origin so slides can export)
// ==========================================================================

export async function startPhotoUpload(
  carouselId: string,
  dims: { width: number; height: number },
): Promise<ActionResult<{ photoId: string; target: { direct: string | null; proxy: string } }>> {
  return run(async () => {
    await requireTeam();
    const c = await db.carousel.findUnique({ where: { id: carouselId }, select: { id: true, _count: { select: { photos: true } } } });
    if (!c) return { ok: false, error: "That carousel no longer exists" };
    if (c._count.photos >= 40) return { ok: false, error: "That's 40 photos. Remove some first." };
    const key = `carousels/${carouselId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const photo = await db.carouselPhoto.create({
      data: { carouselId, key, width: Math.round(dims.width) || null, height: Math.round(dims.height) || null },
    });
    const target = await uploadTarget(key, "image/jpeg");
    if (!(await ensureBucketCors((await headers()).get("origin")))) target.direct = null;
    return { ok: true, data: { photoId: photo.id, target } };
  });
}

export async function finishPhotoUpload(photoId: string): Promise<ActionResult<{ id: string; url: string; width: number | null; height: number | null }>> {
  return run(async () => {
    await requireTeam();
    const p = await db.carouselPhoto.findUnique({ where: { id: photoId } });
    if (!p) return { ok: false, error: "That photo no longer exists" };
    if ((await objectSize(p.key)) == null) {
      await db.carouselPhoto.delete({ where: { id: p.id } });
      return { ok: false, error: "The photo didn't arrive. Try again." };
    }
    await db.carouselPhoto.update({ where: { id: p.id }, data: { uploaded: true } });
    return { ok: true, data: { id: p.id, url: sameOriginUrl(p.key), width: p.width, height: p.height } };
  });
}

export async function deletePhoto(photoId: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const p = await db.carouselPhoto.findUnique({ where: { id: photoId }, include: { carousel: { select: { slides: true, id: true } } } });
    if (!p) return { ok: true };
    const slides = (p.carousel.slides as Slide[]).map((s) => (s.photoId === p.id ? { ...s, photoId: null } : s));
    await db.$transaction([
      db.carouselPhoto.delete({ where: { id: p.id } }),
      db.carousel.update({ where: { id: p.carousel.id }, data: { slides: json(slides) } }),
    ]);
    await deleteObject(p.key).catch(() => {});
    return { ok: true };
  });
}

// ==========================================================================
// Claude
// ==========================================================================

async function briefFor(c: Awaited<ReturnType<typeof loadCarousel>>) {
  const s = await getStrategy(c.clientId);
  const idea = c.idea;
  const lines = [
    buildContext(c.client.name, s, "pillars"),
    "\n## Carousel brief",
    `Topic: ${c.topic.trim() || c.title}`,
    idea
      ? `Linked idea: ${idea.title}${idea.hook ? `\nHook: ${idea.hook}` : ""}${idea.keyMessage ? `\nKey message: ${idea.keyMessage}` : ""}${idea.cta ? `\nCTA: ${idea.cta}` : ""}${idea.notes ? `\nNotes: ${idea.notes}` : ""}`
      : "",
    s.platforms.length ? `Platforms: ${s.platforms.map(platformName).join(", ")}` : "",
  ];
  return { context: lines.filter(Boolean).join("\n"), fun: s.funLevel };
}

const formatName = (id: string) => SLIDE_FORMATS.find((f) => f.id === id)?.name ?? id;

export async function generatePointers(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const c = await loadCarousel(id);
    if (!c.topic.trim() && !c.idea) return { ok: false, error: "Add a topic first" };
    const { context, fun } = await briefFor(c);
    const prev = c.pointers as Pointers | null;
    const keep = prev ? [...prev.hooks, ...prev.points].filter((p) => p.picked).map((p) => p.text) : [];
    const out = await generate({
      module: CAROUSEL_MODULE,
      context,
      task: `Research this carousel topic using the brief and strategy. Suggest 5 cover hooks and 8 talking points the team can choose from: specific, surprising and useful, with no generic advice.${
        keep.length ? `\n\nThe team already picked these; suggest different ones:\n${keep.map((k) => `- ${k}`).join("\n")}` : ""
      }`,
      schema: PointersOutZ,
      effort: "medium",
      fun,
    });
    const picked = prev ? { hooks: prev.hooks.filter((p) => p.picked), points: prev.points.filter((p) => p.picked) } : { hooks: [], points: [] };
    const next: Pointers = {
      hooks: [...picked.hooks, ...out.hooks.slice(0, 6).map((text) => ({ text, picked: false }))],
      points: [...picked.points, ...out.points.slice(0, 10).map((text) => ({ text, picked: false }))],
    };
    await db.carousel.update({ where: { id }, data: { pointers: json(next) } });
    return { ok: true };
  });
}

export async function buildSlides(id: string, notes?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const c = await loadCarousel(id);
    if (!c.topic.trim() && !c.idea) return { ok: false, error: "Add a topic first" };
    const { context, fun } = await briefFor(c);
    const p = c.pointers as Pointers | null;
    const hooks = p?.hooks.filter((x) => x.picked).map((x) => x.text) ?? [];
    const points = p?.points.filter((x) => x.picked).map((x) => x.text) ?? [];
    const out = await generate({
      module: CAROUSEL_MODULE,
      context,
      task: `Write a ${c.slideCount}-slide carousel. Default format: ${formatName(c.format)} (${c.format}); use it for most slides, and switch format only where another clearly reads better.${
        hooks.length ? `\n\nUse this cover hook, or tighten it:\n${hooks.map((h) => `- ${h}`).join("\n")}` : ""
      }${points.length ? `\n\nCover these talking points, in a sensible order:\n${points.map((h) => `- ${h}`).join("\n")}` : ""}${
        notes?.trim() ? `\n\nDirection from the team:\n<team_notes>${notes.trim()}</team_notes>` : ""
      }\n\nReturn exactly ${c.slideCount} slides and a caption.`,
      schema: SlidesOutZ,
      effort: "medium",
      fun,
    });
    // Keep the photos already placed, slide by slide.
    // Keep the photos and styling already set, slide by slide, and the old text for undo.
    const old = c.slides as Slide[];
    const slides: Slide[] = out.slides.slice(0, 10).map((s, i) => ({
      id: newSlideId(),
      ...s,
      items: s.items.slice(0, 12),
      photoId: old[i]?.photoId ?? null,
      ...(old[i]?.style ? { style: old[i].style } : {}),
    }));
    await db.carousel.update({
      where: { id },
      data: {
        slides: json(slides),
        caption: out.caption,
        previous: old.length ? json({ slides: old, caption: c.caption }) : Prisma.DbNull,
      },
    });
    return { ok: true };
  });
}

/** Put back the slides and caption from before the last regenerate. */
export async function undoRegenerate(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const c = await db.carousel.findUnique({ where: { id }, select: { previous: true, slides: true, caption: true } });
    const prev = c?.previous as { slides: Slide[]; caption: string } | null;
    if (!c || !prev) return { ok: false, error: "There's nothing to undo" };
    await db.carousel.update({
      where: { id },
      data: { slides: json(prev.slides), caption: prev.caption, previous: json({ slides: c.slides, caption: c.caption }) },
    });
    return { ok: true };
  });
}

export async function rewriteSlide(id: string, slideId: string, notes: string): Promise<ActionResult<{ slide: Slide }>> {
  return run(async () => {
    await requireTeam();
    const c = await loadCarousel(id);
    const slides = c.slides as Slide[];
    const i = slides.findIndex((s) => s.id === slideId);
    if (i < 0) return { ok: false, error: "That slide has changed. Refresh and try again." };
    const { context, fun } = await briefFor(c);
    const outline = slides.map((s, n) => `${n + 1}. [${s.format}] ${s.title} ${s.body}`.trim()).join("\n");
    const out = await generate({
      module: CAROUSEL_MODULE,
      context,
      task: `Rewrite slide ${i + 1} of this carousel. Keep it consistent with the slides around it.\n\nCarousel so far:\n${outline}${
        notes.trim() ? `\n\nWhat to change:\n<team_notes>${notes.trim()}</team_notes>` : ""
      }`,
      schema: SlideOutZ,
      effort: "low",
      fun,
    });
    const slide: Slide = { ...slides[i], ...out, items: out.items.slice(0, 12) };
    slides[i] = slide;
    await db.carousel.update({ where: { id }, data: { slides: json(slides) } });
    return { ok: true, data: { slide } };
  });
}
