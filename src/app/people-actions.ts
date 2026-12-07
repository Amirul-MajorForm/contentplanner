"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTeam, type SessionUser } from "@/lib/auth";
import { newToken } from "@/lib/secrets";
import type { ActionResult } from "./actions";

const INVITE_DAYS = 14;
const RoleZ = z.enum(["admin", "member", "client"]);

async function baseUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}

async function issueLink(userId: string) {
  const { token, hash } = newToken();
  await db.user.update({
    where: { id: userId },
    data: { inviteTokenHash: hash, inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
  });
  return `${(await baseUrl())}/invite/${token}`;
}

/** Members may manage client logins; only admins manage team accounts. */
function mayManage(me: SessionUser, role: "admin" | "member" | "client") {
  return me.isAdmin || role === "client";
}

const InviteZ = z
  .object({
    name: z.string().trim().min(1, "Add their name").max(120),
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
    role: RoleZ,
    clientId: z.string().nullable().optional(),
  })
  .refine((v) => v.role !== "client" || Boolean(v.clientId), { message: "Choose which brand they belong to", path: ["clientId"] });

export async function inviteUser(input: z.input<typeof InviteZ>): Promise<ActionResult<{ link: string }>> {
  const me = await requireTeam();
  const p = InviteZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the details" };
  const { name, email, role } = p.data;
  if (!mayManage(me, role)) return { ok: false, error: "Only admins can add team members." };
  const clientId = role === "client" ? p.data.clientId! : null;
  if (clientId && !(await db.client.findUnique({ where: { id: clientId } }))) return { ok: false, error: "That brand no longer exists" };

  const existing = await db.user.findUnique({ where: { email } });
  if (existing?.passwordHash && !existing.disabled) return { ok: false, error: `${email} already has an account. Use “New link” on their row to reset it.` };
  if (existing && !mayManage(me, existing.role)) return { ok: false, error: "Only admins can change team accounts." };
  const u = existing
    ? await db.user.update({ where: { id: existing.id }, data: { name, role, clientId, disabled: false } })
    : await db.user.create({ data: { name, email, role, clientId } });
  const link = await issueLink(u.id);
  revalidatePath("/", "layout");
  return { ok: true, data: { link } };
}

/** A fresh invite (or password reset) link. Any older link stops working. */
export async function newLink(userId: string): Promise<ActionResult<{ link: string }>> {
  const me = await requireTeam();
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u) return { ok: false, error: "That person no longer exists" };
  if (!mayManage(me, u.role)) return { ok: false, error: "Only admins can reset team accounts." };
  const link = await issueLink(u.id);
  revalidatePath("/", "layout");
  return { ok: true, data: { link } };
}

const AccessZ = z.object({ role: RoleZ, clientId: z.string().nullable().optional(), disabled: z.boolean().optional() });

export async function updateAccess(userId: string, input: z.input<typeof AccessZ>): Promise<ActionResult> {
  const me = await requireTeam();
  const p = AccessZ.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the details" };
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u) return { ok: false, error: "That person no longer exists" };
  if (!mayManage(me, u.role) || !mayManage(me, p.data.role)) return { ok: false, error: "Only admins can change team accounts." };
  if (u.id === me.id && (p.data.disabled || p.data.role !== u.role)) return { ok: false, error: "You can't change your own access." };
  if (p.data.role === "client" && !p.data.clientId) return { ok: false, error: "Choose which brand they belong to" };
  if (u.role === "admin" && (p.data.role !== "admin" || p.data.disabled)) {
    const admins = await db.user.count({ where: { role: "admin", disabled: false, passwordHash: { not: null } } });
    if (admins <= 1) return { ok: false, error: "Keep at least one admin." };
  }
  await db.user.update({
    where: { id: userId },
    data: {
      role: p.data.role,
      clientId: p.data.role === "client" ? p.data.clientId : null,
      ...(p.data.disabled !== undefined ? { disabled: p.data.disabled, ...(p.data.disabled ? { inviteTokenHash: null, inviteExpiresAt: null } : {}) } : {}),
    },
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
