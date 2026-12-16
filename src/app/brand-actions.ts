"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeClient, requireUser } from "@/lib/auth";
import { BrandKitPatchZ, type BrandKitPatch } from "@/lib/brand";
import { deleteObject, ensureBucketCors, objectSize, storageMode, uploadTarget } from "@/lib/storage";
import type { ActionResult } from "./actions";

const NO_ACCESS = { ok: false as const, error: "You don't have access to that." };
const json = (v: unknown) => v as Prisma.InputJsonValue;
const revalidate = (clientId: string) => revalidatePath(`/c/${clientId}/brand`);

/** Logo file types we accept, with the extension the stored key gets. */
const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/svg+xml": "svg", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX_LOGO_BYTES = 10 * 1024 * 1024;

async function kitFor(clientId: string) {
  return db.brandKit.upsert({ where: { clientId }, create: { clientId }, update: {} });
}

async function access(clientId: string) {
  const user = await requireUser();
  return canSeeClient(user, clientId) ? user : null;
}

/** Team and the client's own logins can both keep the kit up to date. */
export async function saveBrandKit(clientId: string, patch: BrandKitPatch): Promise<ActionResult> {
  const user = await access(clientId);
  if (!user) return NO_ACCESS;
  const p = BrandKitPatchZ.safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form" };
  const d = p.data;
  if (d.guideUrl && !/^https?:\/\//i.test(d.guideUrl)) d.guideUrl = `https://${d.guideUrl}`;
  if (d.fonts) d.fonts = d.fonts.map((f) => ({ ...f, url: f.url && !/^https?:\/\//i.test(f.url) ? `https://${f.url}` : f.url }));
  const data: Prisma.BrandKitUncheckedUpdateInput = { updatedById: user.id };
  if (d.colors) data.colors = json(d.colors);
  if (d.fonts) data.fonts = json(d.fonts);
  if (d.voice) data.voice = json(d.voice);
  if (d.imagery !== undefined) data.imagery = d.imagery || null;
  if (d.guideUrl !== undefined) data.guideUrl = d.guideUrl || null;
  if (d.notes !== undefined) data.notes = d.notes || null;
  await db.brandKit.upsert({ where: { clientId }, create: { ...(data as Prisma.BrandKitUncheckedCreateInput), clientId }, update: data });
  revalidate(clientId);
  return { ok: true };
}

const LogoStartZ = z.object({
  name: z.string().trim().max(120),
  type: z.string(),
  size: z.number().int().positive(),
  width: z.number().nullable(),
  height: z.number().nullable(),
});

export async function startLogoUpload(
  clientId: string,
  input: z.input<typeof LogoStartZ>,
): Promise<ActionResult<{ logoId: string; target: { direct: string | null; proxy: string } }>> {
  const user = await access(clientId);
  if (!user) return NO_ACCESS;
  if (storageMode() === "off") return { ok: false, error: "File storage isn't set up yet" };
  const p = LogoStartZ.safeParse(input);
  if (!p.success) return { ok: false, error: "That file couldn't be read" };
  const ext = LOGO_TYPES[p.data.type];
  if (!ext) return { ok: false, error: "Logos need to be PNG, SVG, JPG or WebP" };
  if (p.data.size > MAX_LOGO_BYTES) return { ok: false, error: "Keep logo files under 10MB" };
  const kit = await kitFor(clientId);
  if ((await db.brandLogo.count({ where: { kitId: kit.id } })) >= 24) return { ok: false, error: "That's 24 logos. Remove one first." };
  const key = `brand/${clientId}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const name = p.data.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim() || "Logo";
  const logo = await db.brandLogo.create({
    data: { kitId: kit.id, key, name: name.slice(0, 80), width: p.data.width ? Math.round(p.data.width) : null, height: p.data.height ? Math.round(p.data.height) : null },
  });
  const target = await uploadTarget(key, p.data.type);
  if (!(await ensureBucketCors((await headers()).get("origin")))) target.direct = null;
  return { ok: true, data: { logoId: logo.id, target } };
}

async function logoAccess(logoId: string) {
  const logo = await db.brandLogo.findUnique({ where: { id: logoId }, include: { kit: { select: { clientId: true } } } });
  if (!logo) return null;
  const user = await access(logo.kit.clientId);
  return user ? logo : null;
}

export async function finishLogoUpload(logoId: string): Promise<ActionResult> {
  const logo = await logoAccess(logoId);
  if (!logo) return NO_ACCESS;
  if ((await objectSize(logo.key)) == null) {
    await db.brandLogo.delete({ where: { id: logo.id } });
    return { ok: false, error: "The file didn't arrive. Try again." };
  }
  await db.brandLogo.update({ where: { id: logo.id }, data: { uploaded: true } });
  revalidate(logo.kit.clientId);
  return { ok: true };
}

const LogoPatchZ = z.object({ name: z.string().trim().min(1, "Give the logo a name").max(80), bg: z.enum(["light", "dark"]) }).partial();

export async function updateLogo(logoId: string, patch: z.input<typeof LogoPatchZ>): Promise<ActionResult> {
  const logo = await logoAccess(logoId);
  if (!logo) return NO_ACCESS;
  const p = LogoPatchZ.safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the name" };
  await db.brandLogo.update({ where: { id: logo.id }, data: p.data });
  revalidate(logo.kit.clientId);
  return { ok: true };
}

export async function deleteLogo(logoId: string): Promise<ActionResult> {
  const logo = await logoAccess(logoId);
  if (!logo) return NO_ACCESS;
  await db.brandLogo.delete({ where: { id: logo.id } });
  await deleteObject(logo.key).catch(() => {});
  revalidate(logo.kit.clientId);
  return { ok: true };
}

