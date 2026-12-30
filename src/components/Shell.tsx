"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Accent } from "@prisma/client";
import { isHex, onColor } from "@/lib/constants";
import { Icon } from "./Icon";
import { ToastProvider } from "./Toast";
import { QuickCapture } from "./QuickCapture";
import { AddClientSheet } from "./AddClientSheet";
import { signOutAction } from "@/app/auth-actions";
import { Avatar } from "./Avatar";
import { ProfileSheet } from "./ProfileSheet";
import { ClientTour } from "./ClientTour";
import { finishTour } from "@/app/profile-actions";
import { NotificationsSheet } from "./Notifications";
import { unreadCount } from "@/app/notification-actions";

export type ShellClient = { id: string; name: string; accent: Accent; color: string | null; editOnly?: boolean; ideaTags?: string[] };
export type ShellUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string | null;
  avatarIcon: string | null;
  isTeam: boolean;
  isAdmin: boolean;
  tourSeen?: boolean;
  /** Unread notifications when the page loaded. */
  unread?: number;
};

type ShellCtx = {
  client: ShellClient;
  clients: ShellClient[];
  user: ShellUser;
  openDrawer: () => void;
  openCapture: () => void;
  startTour: () => void;
};
const Ctx = createContext<ShellCtx | null>(null);
const ADD_CLIENT = "__add_client__";

export function useShell() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useShell outside Shell");
  return c;
}

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  const toggle = useCallback(() => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.add("theme-anim");
    root.dataset.theme = next;
    setTimeout(() => root.classList.remove("theme-anim"), 400);
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  }, []);
  return { theme, toggle };
}

export function Shell({
  client,
  clients,
  user,
  initialRail = false,
  children,
}: {
  client: ShellClient;
  clients: ShellClient[];
  user: ShellUser;
  /** Desktop sidebar collapsed to an icon rail (saved in a cookie so it renders right first time). */
  initialRail?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [unread, setUnread] = useState(user.unread ?? 0);
  const [notifOpen, setNotifOpen] = useState(false);
  // Keep the count fresh: on every page change, and every minute while the tab is open.
  useEffect(() => {
    let live = true;
    const check = () => {
      if (document.visibilityState === "visible") unreadCount().then((n) => live && setUnread(n)).catch(() => {});
    };
    check();
    const t = setInterval(check, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [pathname]);
  const [capture, setCapture] = useState(false);
  const [profile, setProfile] = useState(false);
  const [addClient, setAddClient] = useState(false);
  const [tour, setTour] = useState(false);
  const [tourSeen, setTourSeen] = useState(!!user.tourSeen);
  const closeTour = useCallback(() => {
    setTour(false);
    if (!tourSeen) {
      setTourSeen(true);
      void finishTour().catch(() => {});
    }
  }, [tourSeen]);
  const { theme, toggle } = useTheme();
  const [rail, setRail] = useState(initialRail);
  const toggleRail = useCallback(() => {
    setRail((r) => {
      document.cookie = `sb=${r ? "full" : "rail"}; path=/; max-age=31536000; samesite=lax`;
      return !r;
    });
  }, []);
  const clientInitials = client.name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w[0] ?? ""))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    document.cookie = `lastClient=${client.id}; path=/; max-age=31536000; samesite=lax`;
  }, [client.id]);

  // Keyboard: "n" new idea (when not typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "n" && user.isTeam) {
        e.preventDefault();
        setCapture(true);
      }
      if (e.key === "[") {
        e.preventDefault();
        toggleRail();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [user.isTeam, toggleRail]);

  const base = `/c/${client.id}`;
  const section = pathname.startsWith(`${base}/strategy`)
    ? "strategy"
    : pathname.startsWith(`${base}/shoots`)
    ? "shoots"
    : pathname.startsWith(`${base}/feed`)
    ? "feed"
    : pathname.startsWith(`${base}/carousels`)
    ? "carousels"
    : pathname.startsWith(`${base}/documents`)
    ? "documents"
    : pathname.startsWith(`${base}/brand`)
    ? "brand"
    : pathname.startsWith(`${base}/home`)
    ? "home"
    : pathname.startsWith(`${base}/edits`)
      ? "edits"
      : pathname.startsWith(`${base}/people`)
        ? "people"
        : "ideas";
  const startTour = () => {
    setDrawer(false);
    if (section !== "home") router.push(`${base}/home`);
    setTour(true);
  };
  // A client's first visit to Home opens the welcome tour.
  useEffect(() => {
    if (user.isTeam || tourSeen || section !== "home") return;
    const t = setTimeout(() => setTour(true), 450);
    return () => clearTimeout(t);
  }, [user.isTeam, tourSeen, section]);
  const onDetail = pathname.includes("/ideas/") || /\/edits\/[^/]+/.test(pathname) || /\/carousels\/[^/]+/.test(pathname);

  // Client logins get their review tabs only.
  const allNav = user.isTeam
    ? [
        { id: "strategy", label: "Strategy", icon: "compass", href: `${base}/strategy` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "calendar", label: "Calendar", icon: "calendar", href: null },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
        { id: "edits", label: "Edits & Approvals", icon: "video", href: `${base}/edits` },
        { id: "carousels", label: "Carousels", icon: "slides", href: `${base}/carousels` },
        { id: "brand", label: "Brand kit", icon: "palette", href: `${base}/brand` },
        { id: "documents", label: "Documents", icon: "file", href: `${base}/documents` },
        { id: "feed", label: "Feed preview", icon: "grid", href: `${base}/feed` },
      ]
    : [
        { id: "home", label: "Home", icon: "home", href: `${base}/home` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
        { id: "edits", label: "Edits & Approvals", icon: "video", href: `${base}/edits` },
        { id: "brand", label: "Brand kit", icon: "palette", href: `${base}/brand` },
        { id: "documents", label: "Documents", icon: "file", href: `${base}/documents` },
      ];
  const allBottom = user.isTeam
    ? [
        { id: "strategy", label: "Strategy", icon: "compass", href: `${base}/strategy` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
        { id: "edits", label: "Edits", icon: "video", href: `${base}/edits` },
        { id: "feed", label: "Feed", icon: "grid", href: `${base}/feed` },
      ]
    : [
        { id: "home", label: "Home", icon: "home", href: `${base}/home` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
        { id: "edits", label: "Edits", icon: "video", href: `${base}/edits` },
        { id: "documents", label: "Files", icon: "file", href: `${base}/documents` },
      ];

  // Edit-only clients shoot their own footage and bring their own ideas, so
  // Strategy and Shoots don't apply. Documents (where raw files live) takes the
  // free slot in the phone bar.
  const skip = client.editOnly ? new Set(["strategy", "shoots"]) : null;
  const nav = skip ? allNav.filter((n) => !skip.has(n.id)) : allNav;
  const bottom = skip
    ? [
        ...allBottom.filter((n) => !skip.has(n.id)),
        ...(allBottom.some((n) => n.id === "documents") ? [] : [{ id: "documents", label: "Files", icon: "file", href: `${base}/documents` }]),
      ]
    : allBottom;

  return (
    <Ctx.Provider
      value={{ client, clients, user, openDrawer: () => setDrawer(true), openCapture: () => setCapture(true), startTour }}
    >
      <ToastProvider>
        {isHex(client.color) && client.color.toUpperCase() !== "#18181B" && (
          // The client's colour replaces the black highlights, in light and dark mode alike.
          <style>{`:root:root,:root[data-theme]{--ink:${client.color};--on-ink:${onColor(client.color)};--client-color:${client.color}}`}</style>
        )}
        <div className={`shell ${onDetail ? "" : "has-bottom-nav"}`} data-sb={rail ? "rail" : "full"} data-unread={unread > 0 ? "" : undefined}>
          <div className="scrim only-mobile" data-open={drawer} onClick={() => setDrawer(false)} />
          <aside className="sidebar" data-open={drawer} aria-label="Main menu">
            <div className="sb-group sb-top">
              <div className="logo">
                <div className="logo-mark" aria-hidden="true" />
                <span className="logo-word sb-text">ContentLab</span>
                <button
                  type="button"
                  className="sb-collapse only-desktop"
                  onClick={toggleRail}
                  aria-label={rail ? "Expand menu" : "Collapse menu"}
                  aria-pressed={rail}
                  data-tip={rail ? "Expand menu  [" : undefined}
                  title={rail ? undefined : "Collapse menu  ["}
                >
                  <Icon name="sidebar" size={17} />
                </button>
                <button type="button" className="close-btn only-mobile" style={{ marginLeft: "auto" }} onClick={() => setDrawer(false)} aria-label="Close menu">
                  ×
                </button>
              </div>
              {user.isTeam ? (
                <div className="sb-select-wrap" data-tip={rail ? client.name : undefined}>
                  <span className="sb-client-mark" aria-hidden="true">{clientInitials}</span>
                  <span className="sb-client-name sb-text" aria-hidden="true">
                    <span className="sb-client-kicker">Client</span>
                    {client.name}
                  </span>
                  <label htmlFor="client-switch" className="sr-only">Client</label>
                  <select
                    id="client-switch"
                    className="sb-select"
                    value={client.id}
                    onChange={(e) => {
                      if (e.target.value === ADD_CLIENT) {
                        setDrawer(false);
                        return setAddClient(true);
                      }
                      router.push(`/c/${e.target.value}`);
                    }}
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                    <option disabled>──────────</option>
                    <option value={ADD_CLIENT}>+ Add client…</option>
                  </select>
                  <span className="sb-chev sb-text" aria-hidden="true"><Icon name="down" size={15} /></span>
                </div>
              ) : (
                <div className="sb-brand" data-tip={rail ? client.name : undefined}>
                  <span className="sb-client-mark" aria-hidden="true">{clientInitials}</span>
                  <span className="sb-text">{client.name}</span>
                </div>
              )}
            </div>

            <nav className="sb-group sb-nav" aria-label="Sections">
              {nav.map((n) =>
                n.href ? (
                  <Link key={n.id} href={n.href} className="nav-item" data-tour={n.id} aria-current={section === n.id ? "page" : undefined} data-tip={rail ? n.label : undefined}>
                    <Icon name={n.icon} />
                    <span className="sb-text">{n.label}</span>
                  </Link>
                ) : (
                  <span key={n.id} className="nav-item" aria-disabled="true" data-tip={rail ? `${n.label} (soon)` : undefined}>
                    <Icon name={n.icon} />
                    <span className="sb-text">{n.label}</span>
                    <span className="nav-soon sb-text">Soon</span>
                  </span>
                ),
              )}
            </nav>

            <div className="sb-group sb-bottom">
              <button
                type="button"
                className="nav-item"
                onClick={() => {
                  setDrawer(false);
                  setNotifOpen(true);
                }}
                data-tip={rail ? (unread ? `Notifications (${unread})` : "Notifications") : undefined}
                aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
              >
                <span className="notif-icon">
                  <Icon name="bell" />
                  {unread > 0 && <span className="notif-badge">{unread > 99 ? "99+" : unread}</span>}
                </span>
                <span className="sb-text">Notifications</span>
              </button>
              {user.isTeam && (
                <Link href={`${base}/people`} className="nav-item" aria-current={section === "people" ? "page" : undefined} data-tip={rail ? "People" : undefined}>
                  <Icon name="users" />
                  <span className="sb-text">People</span>
                </Link>
              )}
              {!user.isTeam && (
                <button
                  type="button"
                  className="nav-item"
                  data-tip={rail ? "Take the tour" : undefined}
                  onClick={startTour}
                >
                  <Icon name="compass" />
                  <span className="sb-text">Take the tour</span>
                </button>
              )}
              <button type="button" className="nav-item" onClick={toggle} data-tip={rail ? (theme === "dark" ? "Light mode" : "Dark mode") : undefined}>
                <Icon name={theme === "dark" ? "sun" : "moon"} />
                <span className="sb-text">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
              </button>
              <form action={signOutAction}>
                <button type="submit" className="nav-item" title={rail ? undefined : user.email} data-tip={rail ? "Sign out" : undefined}>
                  <Icon name="logout" />
                  <span className="sb-text">Sign out</span>
                </button>
              </form>
              <button
                type="button"
                className="nav-item sb-me"
                title={rail ? undefined : "Change your name, colour and icon"}
                data-tip={rail ? `${user.name} · edit profile` : undefined}
                onClick={() => {
                  setDrawer(false);
                  setProfile(true);
                }}
              >
                <Avatar user={user} size={26} />
                <span className="sb-me-name sb-text">{user.name}</span>
                <span className="sb-text sb-me-edit"><Icon name="pencil" size={14} /></span>
              </button>
            </div>
          </aside>

          <div className="main">{children}</div>

          {!onDetail && (
            <nav className="bottom-nav" aria-label="Sections">
              {bottom.map((b) => (
                <Link key={b.id} href={b.href} data-tour={b.id} aria-current={section === b.id ? "page" : undefined}>
                  <Icon name={b.icon} size={22} />
                  {b.label}
                </Link>
              ))}
            </nav>
          )}

          {capture && <QuickCapture onClose={() => setCapture(false)} />}
          {notifOpen && <NotificationsSheet isTeam={user.isTeam} onClose={() => setNotifOpen(false)} onUnread={setUnread} />}
          {addClient && <AddClientSheet onClose={() => setAddClient(false)} />}
          {tour && <ClientTour firstName={user.name.trim().split(/\s+/)[0] || client.name} onClose={closeTour} />}
          {profile && <ProfileSheet user={user} onClose={() => setProfile(false)} />}
        </div>
      </ToastProvider>
    </Ctx.Provider>
  );
}
