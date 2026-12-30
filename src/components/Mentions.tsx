"use client";

import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { encodeMentions, parseMentions, type MentionPerson } from "@/lib/mentions";

/** Stored comment text with tags shown as "@Name"; tags of the viewer stand out. */
export function MentionText({ body, meId }: { body: string; meId?: string }) {
  return (
    <>
      {parseMentions(body).map((p, i) =>
        "text" in p ? (
          <span key={i}>{p.text}</span>
        ) : (
          <span key={i} className={`mention${p.id === meId ? " me" : ""}`}>
            @{p.name}
          </span>
        ),
      )}
    </>
  );
}

export type MentionBoxHandle = {
  /** What was typed, with picked tags encoded for storage. */
  value: () => string;
  clear: () => void;
  focus: () => void;
};

type Props = {
  people: MentionPerson[];
  id?: string;
  rows?: number;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  onTextChange?: (typed: string) => void;
  onFocus?: () => void;
  /** Cmd/Ctrl+Enter */
  onSubmit?: () => void;
  onEscape?: () => void;
};

/**
 * A textarea where typing "@" lists the people who can be tagged.
 * Arrow keys move, Enter or Tab picks, Escape closes the list.
 */
export const MentionBox = forwardRef<MentionBoxHandle, Props>(function MentionBox(
  { people, id, rows = 2, placeholder, autoFocus, className = "textarea", onTextChange, onFocus, onSubmit, onEscape },
  ref,
) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<MentionPerson[]>([]);
  const [query, setQuery] = useState<{ q: string; start: number } | null>(null);
  const [hi, setHi] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({
    value: () => encodeMentions(text, picked),
    clear: () => {
      setText("");
      setPicked([]);
      setQuery(null);
      onTextChange?.("");
    },
    focus: () => ta.current?.focus(),
  }));

  const matches = useMemo(() => {
    if (!query) return [];
    const q = query.q.toLowerCase();
    return people.filter((p) => p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || p.name.toLowerCase().startsWith(q)).slice(0, 6);
  }, [query, people]);

  const change = (value: string, caret: number) => {
    setText(value);
    onTextChange?.(value);
    // An "@" at the start or after a space, followed by up to 30 characters without a line break.
    const m = /(^|\s)@([^\s@]{0,30}(?: [^\s@]{0,30})?)$/.exec(value.slice(0, caret));
    if (m && people.length) {
      setQuery({ q: m[2], start: caret - m[2].length - 1 });
      setHi(0);
    } else setQuery(null);
  };

  const pick = (p: MentionPerson) => {
    if (!query || !ta.current) return;
    const caret = ta.current.selectionStart;
    const next = `${text.slice(0, query.start)}@${p.name} ${text.slice(caret)}`;
    const pos = query.start + p.name.length + 2;
    setText(next);
    onTextChange?.(next);
    setPicked((cur) => (cur.some((x) => x.id === p.id) ? cur : [...cur, p]));
    setQuery(null);
    requestAnimationFrame(() => {
      ta.current?.focus();
      ta.current?.setSelectionRange(pos, pos);
    });
  };

  const open = query !== null && matches.length > 0;

  return (
    <div className="mention-box">
      <textarea
        ref={ta}
        id={id}
        className={className}
        rows={rows}
        autoFocus={autoFocus}
        value={text}
        placeholder={placeholder}
        onFocus={onFocus}
        onBlur={() => setTimeout(() => setQuery(null), 120)}
        onChange={(e) => change(e.target.value, e.target.selectionStart)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setHi((h) => (h + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(matches[hi]);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setQuery(null);
              return;
            }
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit?.();
          if (e.key === "Escape") onEscape?.();
        }}
        aria-autocomplete="list"
        aria-expanded={open}
      />
      {open && (
        <div className="mention-list" role="listbox" aria-label="Tag someone">
          {matches.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={i === hi}
              className="mention-opt"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setHi(i)}
            >
              <span>{p.name}</span>
              <span className="note">{p.isClient ? "Client" : "Team"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
