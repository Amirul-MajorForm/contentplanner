"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth";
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
  const c = await db.client.create({ data: { name } });
  revalidatePath("/", "layout");
  return { ok: true, data: { id: c.id } };
}
