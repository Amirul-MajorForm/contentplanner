"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markNotificationsRead, myNotifications, type NotificationItem } from "@/app/notification-actions";
import { fmtAge } from "@/lib/dates";
import { Sheet } from "./Sheet";

/** The list of times you were tagged or replied to. Opening it doesn't mark anything read; clicking an item does. */
export function NotificationsSheet({ onClose, onUnread, isTeam }: { onClose: () => void; onUnread: (n: number) => void; isTeam: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [, start] = useTransition();

  useEffect(() => {
    myNotifications().then((r) => {
      setItems(r.items);
      onUnread(r.unread);
    });
  }, [onUnread]);

  const open = (n: NotificationItem) => {
    if (!n.read) {
      setItems((xs) => xs?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
      start(async () => {
        await markNotificationsRead(n.id);
      });
      onUnread(Math.max(0, (items?.filter((x) => !x.read).length ?? 1) - 1));
    }
    onClose();
    router.push(n.href);
  };

  const unread = items?.filter((x) => !x.read).length ?? 0;

  return (
    <Sheet title="Notifications" center onClose={onClose}>
      <div className="notif-head">
        <span className="note">{items === null ? "Loading…" : unread ? `${unread} unread` : "You're all caught up."}</span>
        {unread > 0 && (
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setItems((xs) => xs?.map((x) => ({ ...x, read: true })) ?? null);
              onUnread(0);
              start(async () => {
                await markNotificationsRead();
              });
            }}
          >
            Mark all read
          </button>
        )}
      </div>
      {items?.length === 0 && <div className="note notif-empty">When someone tags you with @ or replies to your comment, it shows up here.</div>}
      <div className="notif-list">
        {items?.map((n) => (
          <button key={n.id} type="button" className={`notif ${n.read ? "" : "unread"}`} onClick={() => open(n)}>
            <span className="notif-dot" aria-hidden="true" />
            <span className="notif-body">
              <span className="notif-line">
                <strong>{n.actor}</strong> {n.type === "mention" ? "tagged you on" : "replied on"} <strong>{n.title}</strong>
              </span>
              <span className="notif-snippet">“{n.snippet}”</span>
              <span className="note">
                {isTeam ? `${n.clientName} · ` : ""}
                {fmtAge(n.createdAt)}
              </span>
            </span>
            {!n.read && <span className="sr-only">Unread</span>}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
