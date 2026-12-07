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

export type ShellClient = { id: string; name: string; accent: Accent };
export type ShellUser = { id: string; name: string; email: string; open?: boolean };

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
    document.documentElement.dataset.theme = next;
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
      if (e.key === "n") {
        e.preventDefault();
        setCapture(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const base = `/c/${client.id}`;
  const section = pathname.startsWith(`${base}/strategy`)
    ? "strategy"
    : pathname.startsWith(`${base}/shoots`)
    ? "shoots"
    : pathname.startsWith(`${base}/edits`)
      ? "edits"
      : "ideas";
  const onDetail = pathname.includes("/ideas/") || /\/edits\/[^/]+/.test(pathname);

  const nav = [
    { id: "strategy", label: "Strategy", icon: "compass", href: `${base}/strategy` },
    { id: "ideas", label: "Ideas", icon: "bulb", href: base },
    { id: "calendar", label: "Calendar", icon: "calendar", href: null },
    { id: "shoots", label: "Shoots", icon: "camera", href: `${base}/shoots` },
    { id: "edits", label: "Edits & Approvals", icon: "video", href: `${base}/edits` },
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
              <div className="sb-label">Client</div>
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
              <button type="button" className="nav-item" onClick={toggle}>
                <Icon name={theme === "dark" ? "sun" : "moon"} />
                {theme === "dark" ? "Light mode" : "Dark mode"}
              </button>
              {!user.open && (
              <form action={signOutAction}>
                <button type="submit" className="nav-item" title={user.email}>
                  <Icon name="logout" />
                  Sign out <span style={{ marginLeft: "auto", fontSize: 12 }}>{user.name.split(" ")[0]}</span>
                </button>
              </form>
              )}
            </div>
          </aside>

          <div className="main">{children}</div>

          {!onDetail && (
            <nav className="bottom-nav" aria-label="Sections">
              <Link href={`${base}/strategy`} aria-current={section === "strategy" ? "page" : undefined}>
                <Icon name="compass" size={22} />
                Strategy
              </Link>
              <Link href={base} aria-current={section === "ideas" ? "page" : undefined}>
                <Icon name="bulb" size={22} />
                Ideas
              </Link>
              <Link href={`${base}/shoots`} aria-current={section === "shoots" ? "page" : undefined}>
                <Icon name="camera" size={22} />
                Shoots
              </Link>
              <Link href={`${base}/edits`} aria-current={section === "edits" ? "page" : undefined}>
                <Icon name="video" size={22} />
                Edits
              </Link>
            </nav>
          )}

          {capture && <QuickCapture onClose={() => setCapture(false)} />}
          {addClient && <AddClientSheet onClose={() => setAddClient(false)} />}
        </div>
      </ToastProvider>
    </Ctx.Provider>
  );
}
