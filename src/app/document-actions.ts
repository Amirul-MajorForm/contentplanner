"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeClient, requireUser } from "@/lib/auth";
import type { ActionResult } from "./actions";

const NO_ACCESS = { ok: false as const, error: "You don't have access to that." };
const CATEGORIES = ["raw", "audio", "fonts", "brand", "assets", "other"] as const;
const revalidate = (clientId: string) => revalidatePath(`/c/${clientId}/documents`);

const DocZ = z.object({
  title: z.string().trim().max(200),
  url: z
    .string()
    .trim()
    .min(1, "Paste the link")
    .max(2000)
    .transform((s) => (/^https?:\/\//i.test(s) ? s : `https://${s}`))
    .pipe(z.url({ protocol: /^https?$/, message: "That doesn't look like a link" })),
  category: z.enum(CATEGORIES),
  note: z.string().trim().max(2000).optional().default(""),
});

/** A readable name from a link when none was given, e.g. "drive.google.com". */
const nameFromUrl = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
};

export async function addDocument(clientId: string, input: z.input<typeof DocZ>): Promise<ActionResult> {
  const user = await requireUser();
  if (!canSeeClient(user, clientId)) return NO_ACCESS;
  const p = DocZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form" };
  await db.document.create({
    data: { clientId, title: p.data.title || nameFromUrl(p.data.url), url: p.data.url, category: p.data.category, note: p.data.note || null, createdById: user.id },
  });
  revalidate(clientId);
  return { ok: true };
}

export async function updateDocument(id: string, input: z.input<typeof DocZ>): Promise<ActionResult> {
  const user = await requireUser();
  const doc = await db.document.findUnique({ where: { id }, select: { clientId: true, createdById: true } });
  if (!doc || !canSeeClient(user, doc.clientId)) return NO_ACCESS;
  if (!user.isTeam && doc.createdById !== user.id) return { ok: false, error: "Only MajorForm or whoever added it can change this." };
  const p = DocZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form" };
  await db.document.update({
    where: { id },
    data: { title: p.data.title || nameFromUrl(p.data.url), url: p.data.url, category: p.data.category, note: p.data.note || null },
  });
  revalidate(doc.clientId);
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const doc = await db.document.findUnique({ where: { id }, select: { clientId: true, createdById: true } });
  if (!doc || !canSeeClient(user, doc.clientId)) return NO_ACCESS;
  if (!user.isTeam && doc.createdById !== user.id) return { ok: false, error: "Only MajorForm or whoever added it can remove this." };
  await db.document.delete({ where: { id } });
  revalidate(doc.clientId);
  return { ok: true };
}

export async function addDocumentComment(documentId: string, body: string): Promise<ActionResult> {
  const user = await requireUser();
  const doc = await db.document.findUnique({ where: { id: documentId }, select: { clientId: true } });
  if (!doc || !canSeeClient(user, doc.clientId)) return NO_ACCESS;
  const text = body.trim().slice(0, 4000);
  if (!text) return { ok: false, error: "Write a comment first" };
  await db.documentComment.create({ data: { documentId, userId: user.id, body: text } });
  revalidate(doc.clientId);
  return { ok: true };
}

export async function deleteDocumentComment(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = await db.documentComment.findUnique({ where: { id }, select: { userId: true, document: { select: { clientId: true } } } });
  if (!c || !canSeeClient(user, c.document.clientId)) return NO_ACCESS;
  if (c.userId !== user.id && !user.isTeam) return { ok: false, error: "You can only delete your own comments." };
  await db.documentComment.delete({ where: { id } });
  revalidate(c.document.clientId);
  return { ok: true };
}
