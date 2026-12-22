"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { AVATAR_COLORS, AVATAR_ICONS } from "@/lib/avatar";
import type { ActionResult } from "./actions";

const ProfileZ = z.object({
  name: z.string().trim().min(1, "Add your name.").max(60, "Keep your name under 60 characters."),
  avatarColor: z.enum(AVATAR_COLORS).nullable(),
  avatarIcon: z.enum(AVATAR_ICONS).nullable(),
});

/** Anyone can change their own name, colour and icon. */
export async function updateProfile(input: z.input<typeof ProfileZ>): Promise<ActionResult> {
  const me = await requireUser();
  const p = ProfileZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check your profile." };
  await db.user.update({ where: { id: me.id }, data: p.data });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The client welcome tour was finished or skipped, so it doesn't open again on its own. */
export async function finishTour(): Promise<void> {
  const me = await requireUser();
  await db.user.update({ where: { id: me.id }, data: { tourSeenAt: new Date() } });
}
