"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeClient, requireTeam, requireUser } from "@/lib/auth";
import type { ActionResult } from "./actions";

const TagZ = z.string().trim().min(1, "Name the tag.").max(30, "Keep tags under 30 characters.");
const MAX_TAGS = 20;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Team and client both pick an idea's tags, from the brand's list. Clients can only tag ideas they can see. */
export async function setIdeaTags(ideaId: string, tags: string[]): Promise<ActionResult> {
  const user = await requireUser();
  const idea = await db.idea.findUnique({
    where: { id: ideaId },
    select: { clientId: true, sharedWithClient: true, fromClient: true, client: { select: { ideaTags: true } } },
  });
  if (!idea || !canSeeClient(user, idea.clientId)) return { ok: false, error: "That idea no longer exists" };
  if (!user.isTeam && !idea.sharedWithClient && !idea.fromClient) return { ok: false, error: "That idea no longer exists" };
  const allowed = idea.client.ideaTags;
  const clean = allowed.filter((t) => tags.some((x) => same(x, t)));
  await db.idea.update({ where: { id: ideaId }, data: { tags: clean } });
  revalidatePath(`/c/${idea.clientId}`, "layout");
  return { ok: true };
}

/** Team only: add a tag to the brand's list. Returns the name as stored (an existing tag keeps its spelling). */
export async function addClientTag(clientId: string, name: string): Promise<ActionResult<{ name: string }>> {
  await requireTeam();
  const p = TagZ.safeParse(name);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the tag name." };
  const client = await db.client.findUnique({ where: { id: clientId }, select: { ideaTags: true } });
  if (!client) return { ok: false, error: "That client no longer exists" };
  const existing = client.ideaTags.find((t) => same(t, p.data));
  if (existing) return { ok: true, data: { name: existing } };
  if (client.ideaTags.length >= MAX_TAGS) return { ok: false, error: `A brand can have up to ${MAX_TAGS} tags.` };
  await db.client.update({ where: { id: clientId }, data: { ideaTags: [...client.ideaTags, p.data] } });
  revalidatePath(`/c/${clientId}`, "layout");
  return { ok: true, data: { name: p.data } };
}

/** Team only: take a tag off the brand's list and off every idea that has it. */
export async function removeClientTag(clientId: string, name: string): Promise<ActionResult> {
  await requireTeam();
  const client = await db.client.findUnique({ where: { id: clientId }, select: { ideaTags: true } });
  if (!client) return { ok: false, error: "That client no longer exists" };
  await db.$transaction([
    db.client.update({ where: { id: clientId }, data: { ideaTags: client.ideaTags.filter((t) => t !== name) } }),
    db.$executeRaw`UPDATE "Idea" SET "tags" = array_remove("tags", ${name}) WHERE "clientId" = ${clientId}`,
  ]);
  revalidatePath(`/c/${clientId}`, "layout");
  return { ok: true };
}
