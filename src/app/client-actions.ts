"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth";
import { CLIENT_COLORS, isHex } from "@/lib/constants";
import type { ActionResult } from "./actions";

const NameZ = z.string().trim().min(1, "Give the client a name").max(80, "Keep the name under 80 characters");

export async function createClient(rawName: string): Promise<ActionResult<{ id: string }>> {
  await requireTeam();
  const parsed = NameZ.safeParse(rawName);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const name = parsed.data.replace(/\s+/g, " ");
  const clash = await db.client.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
  if (clash) {
    if (!clash.archived) return { ok: false, error: `${clash.name} is already a client` };
    await db.client.update({ where: { id: clash.id }, data: { archived: false } });
    revalidatePath("/", "layout");
    return { ok: true, data: { id: clash.id } };
  }
  // New clients get the palette colour fewest other clients use.
  const used = await db.client.groupBy({ by: ["color"], where: { archived: false }, _count: true });
  const uses = (hex: string) => used.find((u) => u.color === hex)?._count ?? 0;
  const color = CLIENT_COLORS.slice(0, -1).reduce((best, c) => (uses(c.hex) < uses(best.hex) ? c : best)).hex;
  const c = await db.client.create({ data: { name, color } });
  revalidatePath("/", "layout");
  return { ok: true, data: { id: c.id } };
}

/** The highlight colour that tells this client apart in ContentLab. Team only. */
export async function setClientEditOnly(clientId: string, editOnly: boolean): Promise<ActionResult> {
  await requireTeam();
  await db.client.update({ where: { id: clientId }, data: { editOnly } });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setClientColor(clientId: string, hex: string): Promise<ActionResult> {
  await requireTeam();
  if (!isHex(hex)) return { ok: false, error: "Pick a colour" };
  await db.client.update({ where: { id: clientId }, data: { color: hex.toUpperCase() } });
  revalidatePath("/", "layout");
  return { ok: true };
}
