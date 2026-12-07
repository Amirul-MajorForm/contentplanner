"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Accent } from "@prisma/client";
import { Icon } from "./Icon";
import { ToastProvider } from "./Toast";
import { QuickCapture } from "./QuickCapture";
import { AddClientSheet } from "./AddClientSheet";
import { signOutAction } from "@/app/auth-actions";
import { Avatar } from "./Avatar";
import { ProfileSheet } from "./ProfileSheet";

export type ShellClient = { id: string; name: string; accent: Accent };
export type ShellUser = {
  id: string;
  name: string;
  email: string;
  avatarColor: string | null;
  avatarIcon: string | null;
  isTeam: boolean;
  isAdmin: boolean;
};

type ShellCtx = {
  client: ShellClient;
  clients: ShellClient[];
  user: ShellUser;
  openDrawer: () => void;
  openCapture: () => void;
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
  children,
}: {
  client: ShellClient;
  clients: ShellClient[];
  user: ShellUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [capture, setCapture] = useState(false);
  const [profile, setProfile] = useState(false);
  const [addClient, setAddClient] = useState(false);
  const { theme, toggle } = useTheme();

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
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [user.isTeam]);

  const base = `/c/${client.id}`;
  const section = pathname.startsWith(`${base}/strategy`)
    ? "strategy"
    : pathname.startsWith(`${base}/shoots`)
    ? "shoots"
    : pathname.startsWith(`${base}/edits`)
      ? "edits"
      : pathname.startsWith(`${base}/people`)
        ? "people"
        : "ideas";
  const onDetail = pathname.includes("/ideas/") || /\/edits\/[^/]+/.test(pathname);

  // Client logins get their review tabs only.
  const nav = user.isTeam
    ? [
        { id: "strategy", label: "Strategy", icon: "compass", href: `${base}/strategy` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "calendar", label: "Calendar", icon: "calendar", href: null },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
        { id: "edits", label: "Edits & Approvals", icon: "video", href: `${base}/edits` },
      ]
    : [
        { id: "edits", label: "Edits & Approvals", icon: "video", href: `${base}/edits` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
      ];
  const bottom = user.isTeam
    ? [
        { id: "strategy", label: "Strategy", icon: "compass", href: `${base}/strategy` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
        { id: "edits", label: "Edits", icon: "video", href: `${base}/edits` },
      ]
    : [
        { id: "edits", label: "Edits", icon: "video", href: `${base}/edits` },
        { id: "ideas", label: "Ideas", icon: "bulb", href: base },
        { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
      ];

  return (
    <Ctx.Provider
      value={{ client, clients, user, openDrawer: () => setDrawer(true), openCapture: () => setCapture(true) }}
    >
      <ToastProvider>
        <div className={`shell ${onDetail ? "" : "has-bottom-nav"}`}>
          <div className="scrim only-mobile" data-open={drawer} onClick={() => setDrawer(false)} />
          <aside className="sidebar" data-open={drawer} aria-label="Main menu">
            <div className="logo">
              <div className="logo-mark" />
              <span className="logo-word">ContentLab</span>
              <button
                type="button"
                className="close-btn only-mobile"
                style={{ marginLeft: "auto", background: "var(--sb-hover)", color: "var(--sb-text-active)" }}
                onClick={() => setDrawer(false)}
                aria-label="Close menu"
              >
                ×
              </button>
            </div>
            <div>
              <div className="sb-label">{user.isTeam ? "Client" : "Brand"}</div>
              {user.isTeam ? (
              <div className="sb-select-wrap">
                <label htmlFor="client-switch" className="sr-only">
                  Client
                </label>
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
                <Icon name="down" size={16} />
              </div>
              ) : (
                <div className="sb-brand">{client.name}</div>
              )}
            </div>
            <nav>
              <div className="sb-label">Main menu</div>
              <div className="nav">
                {nav.map((n) =>
                  n.href ? (
                    <Link
                      key={n.id}
                      href={n.href}
                      className="nav-item"
                      aria-current={section === n.id ? "page" : undefined}
                    >
                      <Icon name={n.icon} />
                      {n.label}
                    </Link>
                  ) : (
                    <span key={n.id} className="nav-item" aria-disabled="true">
                      <Icon name={n.icon} />
                      {n.label}
                      <span className="nav-soon">Soon</span>
                    </span>
                  ),
                )}
              </div>
            </nav>
            <div className="sb-bottom">
              {user.isTeam && (
                <Link href={`${base}/people`} className="nav-item" aria-current={section === "people" ? "page" : undefined}>
                  <Icon name="users" />
                  People
                </Link>
              )}
              <button type="button" className="nav-item" onClick={toggle}>
                <Icon name={theme === "dark" ? "sun" : "moon"} />
                {theme === "dark" ? "Light mode" : "Dark mode"}
              </button>
              <form action={signOutAction}>
                <button type="submit" className="nav-item" title={user.email}>
                  <Icon name="logout" />
                  Sign out
                </button>
              </form>
              <button
                type="button"
                className="nav-item sb-me"
                title="Change your name, colour and icon"
                onClick={() => {
                  setDrawer(false);
                  setProfile(true);
                }}
              >
                <Avatar user={user} size={24} />
                <span className="sb-me-name">{user.name}</span>
                <Icon name="pencil" size={14} />
              </button>
            </div>
          </aside>

          <div className="main">{children}</div>

          {!onDetail && (
            <nav className={`bottom-nav${bottom.length === 3 ? " three" : ""}`} aria-label="Sections">
              {bottom.map((b) => (
                <Link key={b.id} href={b.href} aria-current={section === b.id ? "page" : undefined}>
                  <Icon name={b.icon} size={22} />
                  {b.label}
                </Link>
              ))}
            </nav>
          )}

          {capture && user.isTeam && <QuickCapture onClose={() => setCapture(false)} />}
          {addClient && <AddClientSheet onClose={() => setAddClient(false)} />}
          {profile && <ProfileSheet user={user} onClose={() => setProfile(false)} />}
        </div>
      </ToastProvider>
    </Ctx.Provider>
  );
}
