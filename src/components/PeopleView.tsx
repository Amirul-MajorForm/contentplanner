"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Role } from "@prisma/client";
import { inviteUser, newLink, updateAccess } from "@/app/people-actions";
import { fmtAge, fmtDay } from "@/lib/dates";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { PageHeader } from "./PageHeader";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

export type Person = {
  id: string;
  name: string;
  email: string;
  role: Role;
  clientId: string | null;
  disabled: boolean;
  status: "active" | "invited" | "off";
  inviteExpiresAt: string | null;
  lastLoginAt: string | null;
  avatarColor: string | null;
  avatarIcon: string | null;
};
type Brand = { id: string; name: string };

const ROLE_LABEL: Record<Role, string> = { admin: "Admin", member: "Team", client: "Client" };

export function PeopleView({
  me,
  people,
  clients,
  currentClientId,
}: {
  me: { id: string; isAdmin: boolean };
  people: Person[];
  clients: Brand[];
  currentClientId: string;
}) {
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [link, setLink] = useState<{ person: string; email: string; url: string; isClient: boolean } | null>(null);
  const team = people.filter((p) => p.role !== "client");
  const brandName = (id: string | null) => clients.find((c) => c.id === id)?.name ?? "No brand";
  // Current brand first, then the rest alphabetically.
  const byBrand = [...new Set(people.filter((p) => p.role === "client").map((p) => p.clientId))]
    .sort((a, b) => (a === currentClientId ? -1 : b === currentClientId ? 1 : brandName(a).localeCompare(brandName(b))))
    .map((id) => ({ id, name: brandName(id), people: people.filter((p) => p.role === "client" && p.clientId === id) }));

  const canManage = (p: Person) => me.isAdmin || p.role === "client";

  return (
    <>
      <PageHeader
        title="People"
        sub="Team and client logins"
        action={
          <button type="button" className="btn btn-primary" onClick={() => setInviting(true)}>
            <Icon name="plus" /> Invite
          </button>
        }
      />
      <div className="content content-narrow">
        <div className="banner info">
          Team logins see every brand and every tab. Client logins see only their brand: shared ideas, shoots, and edits, where
          they can comment and approve. Notes marked “Team only” are never shown to clients.
        </div>

        <PeopleGroup title="MajorForm team" people={team} me={me.id} canManage={canManage} onEdit={setEditing} />
        {byBrand.map((g) => (
          <PeopleGroup key={g.id ?? "none"} title={`${g.name} · client logins`} people={g.people} me={me.id} canManage={canManage} onEdit={setEditing} />
        ))}
        {byBrand.length === 0 && (
          <div className="card empty">No client logins yet. Use Invite and choose “Client” to give a brand access.</div>
        )}
      </div>

      {inviting && (
        <InviteSheet
          isAdmin={me.isAdmin}
          clients={clients}
          defaultClientId={currentClientId}
          onClose={() => setInviting(false)}
          onLink={(l) => {
            setInviting(false);
            setLink(l);
          }}
        />
      )}
      {editing && (
        <EditSheet
          person={editing}
          isAdmin={me.isAdmin}
          isMe={editing.id === me.id}
          clients={clients}
          onClose={() => setEditing(null)}
          onLink={(url) => {
            setLink({ person: editing.name, email: editing.email, url, isClient: editing.role === "client" });
            setEditing(null);
          }}
        />
      )}
      {link && <LinkSheet {...link} onClose={() => setLink(null)} />}
    </>
  );
}

function PeopleGroup({
  title,
  people,
  me,
  canManage,
  onEdit,
}: {
  title: string;
  people: Person[];
  me: string;
  canManage: (p: Person) => boolean;
  onEdit: (p: Person) => void;
}) {
  return (
    <section className="stack" style={{ gap: 8 }}>
      <h2 className="group-label" style={{ margin: "4px 0 0" }}>{title}</h2>
      <div className="card people-list">
        {people.map((p) => (
          <div key={p.id} className={`person ${p.status === "off" ? "off" : ""}`}>
            <Avatar user={p} size={32} />
            <div className="person-main">
              <div className="person-name">
                {p.name}
                {p.id === me && <span className="note"> (you)</span>}
                {p.role === "admin" && <span className="pill pill-accent">Admin</span>}
              </div>
              <div className="note person-sub">{p.email}</div>
            </div>
            <span className={`pill ${p.status === "active" ? "pill-live" : p.status === "invited" ? "pill-paused" : "pill-ended"}`}>
              {p.status === "active"
                ? p.lastLoginAt
                  ? `Active · ${fmtAge(p.lastLoginAt)}`
                  : "Active"
                : p.status === "invited"
                  ? p.inviteExpiresAt && new Date(p.inviteExpiresAt) > new Date()
                    ? `Invited · link until ${fmtDay(p.inviteExpiresAt)}`
                    : "Invite expired"
                  : "Access off"}
            </span>
            {canManage(p) && (
              <button type="button" className="btn" onClick={() => onEdit(p)}>
                Manage
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function RolePicker({
  role,
  setRole,
  isAdmin,
  clientId,
  setClientId,
  clients,
}: {
  role: Role;
  setRole: (r: Role) => void;
  isAdmin: boolean;
  clientId: string;
  setClientId: (id: string) => void;
  clients: Brand[];
}) {
  const options: { id: Role; label: string; note: string }[] = [
    { id: "client", label: "Client", note: "One brand: shared ideas, shoots and edits. Can comment and approve." },
    ...(isAdmin
      ? ([
          { id: "member", label: "Team member", note: "All brands and tabs. Can invite client logins." },
          { id: "admin", label: "Admin", note: "Everything, plus managing team accounts." },
        ] as const)
      : []),
  ];
  return (
    <>
      <div className="field">
        <span className="label">Access</span>
        <div className="option-list card">
          {options.map((o) => (
            <label key={o.id} className="option" style={{ alignItems: "flex-start", cursor: "pointer" }}>
              <input type="radio" name="role" checked={role === o.id} onChange={() => setRole(o.id)} style={{ marginTop: 4 }} />
              <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}>
                <strong style={{ fontSize: 14 }}>{o.label}</strong>
                <span className="note">{o.note}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      {role === "client" && (
        <div className="field">
          <label className="label" htmlFor="p-brand">Brand</label>
          <select id="p-brand" className="select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}

function InviteSheet({
  isAdmin,
  clients,
  defaultClientId,
  onClose,
  onLink,
}: {
  isAdmin: boolean;
  clients: Brand[];
  defaultClientId: string;
  onClose: () => void;
  onLink: (l: { person: string; email: string; url: string; isClient: boolean }) => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(isAdmin ? "member" : "client");
  const [clientId, setClientId] = useState(defaultClientId);
  const [pending, start] = useTransition();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await inviteUser({ name, email, role, clientId: role === "client" ? clientId : null });
      if (!r.ok) return toast(r.error, "error");
      onLink({ person: name.trim(), email: email.trim(), url: r.data!.link, isClient: role === "client" });
      router.refresh();
    });
  };
  return (
    <Sheet
      title="Invite someone"
      onClose={onClose}
      footer={
        <button type="submit" form="invite-form" className="btn btn-primary btn-block" disabled={pending || !name.trim() || !email.trim()}>
          {pending ? "Creating…" : "Create invite link"}
        </button>
      }
    >
      <form id="invite-form" className="stack" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="p-name">Name</label>
          <input id="p-name" className="input" autoFocus required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="p-email">Email</label>
          <input id="p-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <RolePicker role={role} setRole={setRole} isAdmin={isAdmin} clientId={clientId} setClientId={setClientId} clients={clients} />
        <span className="note">You&apos;ll get a private link to send them. It works once and lasts 14 days.</span>
      </form>
    </Sheet>
  );
}

function EditSheet({
  person,
  isAdmin,
  isMe,
  clients,
  onClose,
  onLink,
}: {
  person: Person;
  isAdmin: boolean;
  isMe: boolean;
  clients: Brand[];
  onClose: () => void;
  onLink: (url: string) => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [role, setRole] = useState<Role>(person.role);
  const [clientId, setClientId] = useState(person.clientId ?? clients[0]?.id ?? "");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, close = true) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return toast(r.error ?? "Couldn't save", "error");
      toast(ok);
      router.refresh();
      if (close) onClose();
    });

  return (
    <Sheet
      title={person.name}
      onClose={onClose}
      footer={
        !isMe && (
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={pending}
            onClick={() => run(() => updateAccess(person.id, { role, clientId: role === "client" ? clientId : null }), "Access updated")}
          >
            Save access
          </button>
        )
      }
    >
      <div className="stack">
        <span className="note">{person.email}</span>
        {!isMe && <RolePicker role={role} setRole={setRole} isAdmin={isAdmin} clientId={clientId} setClientId={setClientId} clients={clients} />}
        <div className="card card-pad stack" style={{ gap: 8 }}>
          <span className="label">{person.status === "active" ? "Password reset" : "Invite link"}</span>
          <span className="note">
            {person.status === "active"
              ? "Forgot their password? Make a reset link and send it to them. Their current password keeps working until they use it."
              : "Make a new link if they lost theirs or it expired. Older links stop working."}
          </span>
          <button
            type="button"
            className="btn"
            disabled={pending || person.status === "off"}
            onClick={() =>
              start(async () => {
                const r = await newLink(person.id);
                if (!r.ok) return toast(r.error, "error");
                onLink(r.data!.link);
                router.refresh();
              })
            }
          >
            <Icon name="link" size={15} /> {person.status === "active" ? "Make reset link" : "Make new invite link"}
          </button>
        </div>
        {!isMe &&
          (person.disabled ? (
            <button type="button" className="btn" disabled={pending} onClick={() => run(() => updateAccess(person.id, { role: person.role, clientId: person.clientId, disabled: false }), "Access turned back on")}>
              Turn access back on
            </button>
          ) : (
            <button
              type="button"
              className="btn-link"
              style={{ color: "var(--bad)", alignSelf: "flex-start" }}
              disabled={pending}
              onClick={() => run(() => updateAccess(person.id, { role: person.role, clientId: person.clientId, disabled: true }), `${person.name} can no longer sign in`)}
            >
              Turn off access
            </button>
          ))}
      </div>
    </Sheet>
  );
}

function LinkSheet({ person, email, url, isClient, onClose }: { person: string; email: string; url: string; isClient: boolean; onClose: () => void }) {
  const toast = useToast();
  const first = person.split(" ")[0] || person;
  const message = `Hi ${first}, here's your ContentLab login${isClient ? " to review your content with MajorForm" : ""}. Open this link to set your password (it works once, for 14 days): ${url}`;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast("Couldn't copy. Select the text and copy it instead.", "error");
    }
  };
  return (
    <Sheet center title="Send this link" onClose={onClose} footer={<button type="button" className="btn btn-primary btn-block" onClick={onClose}>Done</button>}>
      <div className="stack">
        <span className="note">
          Send it to {person} ({email}) by email or WhatsApp. Anyone with the link can set the password, so send it only to them.
        </span>
        <div className="field">
          <label className="label" htmlFor="invite-link">Link</label>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input id="invite-link" className="input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn" onClick={() => copy(url, "Link")}>Copy</button>
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="invite-msg">Message</label>
          <textarea id="invite-msg" className="textarea" rows={4} readOnly value={message} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => copy(message, "Message")}>Copy message</button>
        </div>
      </div>
    </Sheet>
  );
}
