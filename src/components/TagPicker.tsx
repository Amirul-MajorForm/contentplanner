"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { addClientTag, removeClientTag, setIdeaTags } from "@/app/tag-actions";
import { Icon } from "./Icon";
import { useShell } from "./Shell";
import { useToast } from "./Toast";

const TONES = 7;
/** A tag keeps its colour by its place in the brand's list. */
export const tagTone = (options: string[], tag: string) => {
  const i = options.indexOf(tag);
  return `tag-c${(i < 0 ? 0 : i) % TONES}`;
};

export function TagChips({ tags, options }: { tags: string[]; options: string[] }) {
  if (!tags.length) return null;
  return (
    <>
      {tags.map((t) => (
        <span key={t} className={`idea-tag ${tagTone(options, t)}`}>
          {t}
        </span>
      ))}
    </>
  );
}

/**
 * The tags on an idea, plus a button that opens a checklist of the brand's tags.
 * Team and client both tick tags; only the team adds new ones to the brand or removes them.
 */
export function TagPicker({ ideaId, tags: initial }: { ideaId: string; tags: string[] }) {
  const { client, user } = useShell();
  const toast = useToast();
  const [options, setOptions] = useState<string[]>(client.ideaTags ?? []);
  const [tags, setTags] = useState(initial);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [armed, setArmed] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [, start] = useTransition();
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const isTeam = user.isTeam;

  // Follow fresh server data by value, not by array identity (a new array arrives on every render).
  const initialKey = initial.join("\u0000");
  const optionsKey = (client.ideaTags ?? []).join("\u0000");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setTags(initial), [initialKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setOptions(client.ideaTags ?? []), [optionsKey]);

  // Fixed position under the button, kept on screen; closes on scroll so it never floats away from its row.
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const w = 248;
    const h = popRef.current?.offsetHeight ?? 260;
    const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    const top = r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6;
    setPos({ top, left });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      setArmed(null);
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !btnRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        btnRef.current?.focus();
      }
    };
    const onScroll = (e: Event) => {
      if (!popRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const save = (next: string[]) => {
    const before = tags;
    setTags(next);
    start(async () => {
      const r = await setIdeaTags(ideaId, next);
      if (!r.ok) {
        setTags(before);
        toast(r.error ?? "Couldn't save the tags", "error");
      }
    });
  };
  const toggle = (t: string) => save(tags.includes(t) ? tags.filter((x) => x !== t) : options.filter((o) => o === t || tags.includes(o)));

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    setDraft("");
    start(async () => {
      const r = await addClientTag(client.id, name);
      if (!r.ok || !r.data) return toast(r.ok ? "Couldn't add the tag" : r.error, "error");
      const stored = r.data.name;
      const nextOptions = options.includes(stored) ? options : [...options, stored];
      setOptions(nextOptions);
      if (!tags.includes(stored)) {
        const next = nextOptions.filter((o) => o === stored || tags.includes(o));
        setTags(next);
        const s = await setIdeaTags(ideaId, next);
        if (!s.ok) toast(s.error, "error");
      }
    });
  };

  const remove = (t: string) => {
    if (armed !== t) return setArmed(t);
    setArmed(null);
    setOptions((o) => o.filter((x) => x !== t));
    setTags((x) => x.filter((y) => y !== t));
    start(async () => {
      const r = await removeClientTag(client.id, t);
      if (!r.ok) toast(r.error, "error");
      else toast(`Removed ${t} from ${client.name}`);
    });
  };

  // Clients can't add tags, so with none set up there is nothing to pick.
  if (!isTeam && options.length === 0) return <TagChips tags={tags} options={options} />;

  return (
    <span className="tag-picker">
      <TagChips tags={tags} options={options} />
      <button
        ref={btnRef}
        type="button"
        className={`tag-add${tags.length ? " icon" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={tags.length ? "Change tags" : "Add a tag"}
        title={tags.length ? "Change tags" : undefined}
      >
        {tags.length ? <Icon name="pencil" size={12} /> : <><Icon name="plus" size={12} /> Tag</>}
      </button>
      {open && createPortal(
        <div ref={popRef} className="tag-pop" role="group" aria-label="Tags" style={pos ?? { visibility: "hidden" }}>
          <div className="tag-pop-head">Tags for {client.name}</div>
          {options.length === 0 && <div className="tag-pop-empty">No tags yet. Add the first one below.</div>}
          <div className="tag-pop-list">
            {options.map((t) => (
              <div key={t} className="tag-opt">
                <label>
                  <input type="checkbox" checked={tags.includes(t)} onChange={() => toggle(t)} />
                  <span className={`idea-tag ${tagTone(options, t)}`}>{t}</span>
                </label>
                {isTeam && (
                  <button
                    type="button"
                    className={`tag-opt-x${armed === t ? " armed" : ""}`}
                    onClick={() => remove(t)}
                    aria-label={armed === t ? `Confirm removing ${t} from every idea` : `Remove ${t} from ${client.name}`}
                    title={armed === t ? "Click again to remove it from every idea" : `Remove from ${client.name}`}
                  >
                    {armed === t ? "Remove?" : <Icon name="x" size={13} />}
                  </button>
                )}
              </div>
            ))}
          </div>
          {isTeam && (
            <form
              className="tag-pop-new"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <input
                className="input"
                value={draft}
                maxLength={30}
                placeholder="New tag"
                aria-label="New tag name"
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="submit" className="btn" disabled={!draft.trim()}>
                Add
              </button>
            </form>
          )}
        </div>,
        // Rendered on <body>: the cards lift on hover, and a transformed parent would throw off a fixed position.
        document.body,
      )}
    </span>
  );
}
