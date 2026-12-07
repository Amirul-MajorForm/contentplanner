"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth";
import type { ActionResult } from "./actions";

const HandleZ = z
  .string()
  .trim()
  .transform((s) => s.replace(/^@+/, ""))
  .pipe(z.string().regex(/^[A-Za-z0-9._]{0,30}$/, "Handles use letters, numbers, dots and underscores (up to 30)"));

/** Set the Instagram or TikTok handle shown on a client's feed preview. Empty clears it. */
export async function setClientHandle(clientId: string, platform: "ig" | "tiktok", handle: string): Promise<ActionResult> {
  await requireTeam();
  const parsed = HandleZ.safeParse(handle);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the handle" };
  const value = parsed.data || null;
  await db.client.update({
    where: { id: clientId },
    data: platform === "ig" ? { igHandle: value } : { tiktokHandle: value },
  });
  revalidatePath(`/c/${clientId}/feed`);
  return { ok: true };
}
