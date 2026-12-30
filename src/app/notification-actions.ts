"use server";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { ActionResult } from "./actions";

export type NotificationItem = {
  id: string;
  type: "mention" | "reply";
  actor: string;
  title: string;
  snippet: string;
  href: string;
  clientName: string;
  read: boolean;
  createdAt: string;
};

/** The signed-in person's latest notifications, newest first, with how many are unread. */
export async function myNotifications(): Promise<{ items: NotificationItem[]; unread: number }> {
  const user = await requireUser();
  const [rows, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id, ...(user.isTeam ? {} : { clientId: user.clientId ?? "" }) },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: { actor: { select: { name: true } }, client: { select: { name: true } } },
    }),
    unreadCount(),
  ]);
  return {
    unread,
    items: rows.map((r) => ({
      id: r.id,
      type: r.type === "reply" ? "reply" : "mention",
      actor: r.actor?.name ?? "Someone",
      title: r.title,
      snippet: r.snippet,
      href: r.href,
      clientName: r.client.name,
      read: !!r.readAt,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function unreadCount(): Promise<number> {
  const user = await requireUser();
  return db.notification.count({ where: { userId: user.id, readAt: null, ...(user.isTeam ? {} : { clientId: user.clientId ?? "" }) } });
}

/** Mark one notification read, or all of them when no id is given. */
export async function markNotificationsRead(id?: string): Promise<ActionResult> {
  const user = await requireUser();
  await db.notification.updateMany({ where: { userId: user.id, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
  return { ok: true };
}
