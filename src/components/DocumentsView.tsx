"use client";

import { useState } from "react";
import { addDocument, addDocumentComment, deleteDocument, deleteDocumentComment, updateDocument } from "@/app/document-actions";
import { fmtAge } from "@/lib/dates";
import { Icon } from "./Icon";
import { PageHeader } from "./PageHeader";
import { useRun } from "./strategy/common";

const CATEGORIES = [
  { id: "raw", label: "Raw files", hint: "Footage and photos to edit" },
  { id: "audio", label: "Audio", hint: "Voiceovers, music, sound effects" },
  { id: "fonts", label: "Fonts", hint: "Font files or download links" },
  { id: "brand", label: "Brand", hint: "Logos, guidelines, colour palettes" },
  { id: "assets", label: "Assets", hint: "Product shots, graphics, music" },
  { id: "other", label: "Other", hint: "Anything else" },
] as const;
type Category = (typeof CATEGORIES)[number]["id"];
const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? "Other";

export type DocItem = {
  id: string;
  title: string;
  url: string;
  category: string;
  note: string | null;
  createdAt: string;
  createdById: string | null;
  by: { name: string; isClient: boolean } | null;
  comments: { id: string; body: string; createdAt: string; user: { id: string; name: string; isClient: boolean } }[];
};

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

export function DocumentsView({ clientId, clientName, docs, viewer }: { clientId: string; clientName: string; docs: DocItem[]; viewer: { id: string; isTeam: boolean } }) {
  const [filter, setFilter] = useState<"all" | Category>("all");
  const [adding, setAdding] = useState(docs.length === 0);
  const shown = filter === "all" ? docs : docs.filter((d) => d.category === filter);
  const count = (c: Category) => docs.filter((d) => d.category === c).length;

  return (
    <>
      <PageHeader
        title="Documents"
        sub={`${clientName} · raw files, fonts and brand assets, shared both ways`}
        action={
          !adding && (
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              <Icon name="plus" size={15} /> Add a link
            </button>
          )
        }
      />
      <div className="content content-narrow">
        {adding && <DocForm clientId={clientId} onDone={() => setAdding(false)} canCancel={docs.length > 0} />}

        {docs.length > 0 && (
          <div className="seg docs-filter" role="group" aria-label="Filter by type">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              All <span className="count">{docs.length}</span>
            </button>
            {CATEGORIES.filter((c) => count(c.id)).map((c) => (
              <button key={c.id} type="button" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
                {c.label} <span className="count">{count(c.id)}</span>
              </button>
            ))}
          </div>
        )}

        {docs.length === 0 && !adding && <div className="card empty">No documents yet. Add a link to raw files, fonts or brand assets.</div>}

        <div className="docs-list">
          {shown.map((d) => (
            <DocCard key={d.id} doc={d} clientId={clientId} viewer={viewer} />
          ))}
        </div>
      </div>
    </>
  );
}

function DocForm({ clientId, doc, onDone, canCancel = true }: { clientId: string; doc?: DocItem; onDone: () => void; canCancel?: boolean }) {
  const [url, setUrl] = useState(doc?.url ?? "");
  const [title, setTitle] = useState(doc?.title ?? "");
  const [category, setCategory] = useState<Category>((doc?.category as Category) ?? "raw");
  const [note, setNote] = useState(doc?.note ?? "");
  const save = useRun();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { url, title, category, note };
    save.run(() => (doc ? updateDocument(doc.id, input) : addDocument(clientId, input)), () => {
      if (!doc) {
        setUrl("");
        setTitle("");
        setNote("");
      }
      onDone();
    }, doc ? "Saved" : "Link added");
  };
  const id = doc?.id ?? "new";
  return (
    <form className="card docs-form" onSubmit={submit}>
      <div className="field">
        <label className="label" htmlFor={`doc-url-${id}`}>
          Link
        </label>
        <input
          id={`doc-url-${id}`}
          className="input"
          inputMode="url"
          required
          autoFocus={!doc}
          placeholder="Google Drive, Dropbox, WeTransfer, Frame.io or any link"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="docs-form-row">
        <div className="field">
          <label className="label" htmlFor={`doc-title-${id}`}>
            Name
          </label>
          <input id={`doc-title-${id}`} className="input" maxLength={200} placeholder="e.g. Hamper shoot raws, 12 Dec" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <span className="label" id={`doc-cat-${id}`}>
            Type
          </span>
          <div className="chips wrap" role="radiogroup" aria-labelledby={`doc-cat-${id}`}>
            {CATEGORIES.map((c) => (
              <button key={c.id} type="button" className="chip" role="radio" aria-checked={category === c.id} aria-pressed={category === c.id} title={c.hint} onClick={() => setCategory(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor={`doc-note-${id}`}>
          Note
        </label>
        <textarea id={`doc-note-${id}`} className="textarea" rows={2} placeholder="What's in it, which idea it's for, passwords go elsewhere" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="docs-form-foot">
        {canCancel && (
          <button type="button" className="btn" onClick={onDone}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={save.pending || !url.trim()}>
          {save.pending ? "Saving…" : doc ? "Save" : "Add link"}
        </button>
      </div>
    </form>
  );
}

function DocCard({ doc: d, clientId, viewer }: { doc: DocItem; clientId: string; viewer: { id: string; isTeam: boolean } }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const post = useRun();
  const del = useRun();
  const canEdit = viewer.isTeam || d.createdById === viewer.id;

  if (editing) return <DocForm clientId={clientId} doc={d} onDone={() => setEditing(false)} />;

  return (
    <article className="card docs-card">
      <div className="docs-main">
        <span className={`docs-icon cat-${d.category}`} aria-hidden="true">
          <Icon name={d.category === "raw" ? "video" : d.category === "fonts" ? "text" : d.category === "brand" ? "image" : "file"} size={18} />
        </span>
        <div className="docs-body">
          <div className="docs-title-row">
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="docs-title">
              {d.title} <Icon name="external" size={13} />
            </a>
            <span className="pill pill-ended">{catLabel(d.category)}</span>
          </div>
          <div className="docs-meta">
            {host(d.url)} · {d.by ? `${d.by.name}${d.by.isClient ? "" : " (MajorForm)"}` : "Someone"} · {fmtAge(d.createdAt)}
          </div>
          {d.note && <p className="docs-note">{d.note}</p>}
        </div>
        {canEdit && (
          <div className="docs-actions">
            <button type="button" className="icon-btn" aria-label={`Edit ${d.title}`} title="Edit" onClick={() => setEditing(true)}>
              <Icon name="pencil" size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove ${d.title}`}
              title="Remove"
              disabled={del.pending}
              onClick={() => confirm(`Remove "${d.title}"? The file itself stays where it is.`) && del.run(() => deleteDocument(d.id), undefined, "Removed")}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>
        )}
      </div>

      <button type="button" className="btn-link docs-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {d.comments.length ? `${d.comments.length} comment${d.comments.length === 1 ? "" : "s"}` : "Comment"}
      </button>

      {open && (
        <div className="docs-thread">
          {d.comments.map((c) => (
            <div key={c.id} className="docs-comment">
              <div className="docs-comment-head">
                <strong>{c.user.name}</strong>
                {!c.user.isClient && <span className="docs-mf">MajorForm</span>}
                <span className="muted">{fmtAge(c.createdAt)}</span>
                {(c.user.id === viewer.id || viewer.isTeam) && (
                  <button type="button" className="btn-link" onClick={() => del.run(() => deleteDocumentComment(c.id))}>
                    Delete
                  </button>
                )}
              </div>
              <p>{c.body}</p>
            </div>
          ))}
          <form
            className="docs-compose"
            onSubmit={(e) => {
              e.preventDefault();
              if (body.trim()) post.run(() => addDocumentComment(d.id, body), () => setBody(""));
            }}
          >
            <label className="sr-only" htmlFor={`doc-c-${d.id}`}>
              Comment on {d.title}
            </label>
            <textarea
              id={`doc-c-${d.id}`}
              className="textarea"
              rows={2}
              placeholder="Leave a comment"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
            <button type="submit" className="btn btn-primary" disabled={post.pending || !body.trim()}>
              {post.pending ? "Posting…" : "Comment"}
            </button>
          </form>
        </div>
      )}
    </article>
  );
}
