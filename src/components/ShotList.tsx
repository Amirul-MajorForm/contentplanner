"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addShot, deleteShot, updateShot, type ShotPatch, type ShotRow } from "@/app/shot-actions";
import { Icon } from "./Icon";
import { useToast } from "./Toast";

export const SHOT_TYPES = ["B-Roll", "Medium", "Wide"] as const;
type TickKey = "done" | "voDone" | "editDone";
const TICKS: [TickKey, string][] = [
  ["done", "Shot done"],
  ["voDone", "VO done"],
  ["editDone", "Edit done"],
];

/** The shotlist as a production tracker: team edits every cell, clients see progress read-only. */
export function ShotList({ ideaId, shots, canEdit }: { ideaId: string; shots: ShotRow[]; canEdit: boolean }) {
  const [rows, setRows] = useState(shots);
  useEffect(() => setRows(shots), [shots]);
  const [adding, startAdd] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const focusId = useRef<string | null>(null);

  const save = async (id: string, patch: ShotPatch) => {
    const before = rows;
    setRows((rs) => rs.map((r) => (r.id === id ? ({ ...r, ...patch } as ShotRow) : r)));
    const res = await updateShot(id, patch);
    if (!res.ok) {
      setRows(before);
      toast(res.error, "error");
    }
  };

  const add = (afterId?: string) =>
    startAdd(async () => {
      const res = await addShot(ideaId, afterId);
      if (!res.ok) return toast(res.error, "error");
      focusId.current = res.data!.shot.id;
      const i = afterId ? rows.findIndex((r) => r.id === afterId) + 1 : rows.length;
      setRows((rs) => [...rs.slice(0, i), res.data!.shot, ...rs.slice(i)]);
      router.refresh();
    });

  const remove = async (r: ShotRow) => {
    if (!confirm(`Delete "${r.title}"?`)) return;
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    const res = await deleteShot(r.id);
    if (!res.ok) toast(res.error, "error");
    router.refresh();
  };

  const count = (k: TickKey) => rows.filter((r) => r[k]).length;

  return (
    <div className="shots">
      <div className="shots-top">
        <div className="shots-tally" aria-live="polite">
          {TICKS.map(([k, label]) => (
            <span key={k} className={rows.length && count(k) === rows.length ? "all" : ""}>
              {label.replace(" done", "")} <b>{count(k)}</b>/{rows.length}
            </span>
          ))}
        </div>
        {canEdit && (
          <button type="button" className="btn" disabled={adding} onClick={() => add()}>
            <Icon name="plus" size={14} /> Add shot
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="note">No shots yet.{canEdit ? " Add the first one." : ""}</p>
      ) : (
        <div className="shots-scroll" tabIndex={0} aria-label="Shotlist">
          <table className="shots-table">
            <thead>
              <tr>
                <th className="c-n">#</th>
                <th className="c-shot">Shot</th>
                {TICKS.map(([k, label]) => (
                  <th key={k} className="c-tick">{label}</th>
                ))}
                <th className="c-type">Shot type</th>
                <th className="c-loc">Location</th>
                <th className="c-vo">VO</th>
                <th className="c-ref">Reference / Drive</th>
                <th className="c-com">Comments</th>
                {canEdit && <th className="c-act"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={r.done && r.voDone && r.editDone ? "complete" : ""}>
                  <td className="c-n">{i + 1}</td>
                  <td className="c-shot">
                    <Cell value={r.title} edit={canEdit} multiline label={`Shot ${i + 1} description`} autoFocus={focusId.current === r.id} required onSave={(v) => save(r.id, { title: v })} />
                  </td>
                  {TICKS.map(([k, label]) => (
                    <td key={k} className="c-tick">
                      <input
                        type="checkbox"
                        className="shots-check"
                        checked={r[k]}
                        disabled={!canEdit}
                        aria-label={`Shot ${i + 1} ${label.toLowerCase()}`}
                        onChange={(e) => save(r.id, { [k]: e.target.checked })}
                      />
                    </td>
                  ))}
                  <td className="c-type">
                    {canEdit ? (
                      <select className="shots-input" aria-label={`Shot ${i + 1} type`} value={r.shotType ?? ""} onChange={(e) => save(r.id, { shotType: e.target.value })}>
                        <option value="">Choose</option>
                        {SHOT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        {r.shotType && !SHOT_TYPES.includes(r.shotType as (typeof SHOT_TYPES)[number]) && <option value={r.shotType}>{r.shotType}</option>}
                      </select>
                    ) : (
                      r.shotType
                    )}
                  </td>
                  <td className="c-loc">
                    <Cell value={r.location ?? ""} edit={canEdit} label={`Shot ${i + 1} location`} placeholder="Where" onSave={(v) => save(r.id, { location: v })} />
                  </td>
                  <td className="c-vo">
                    <Cell value={r.notes ?? ""} edit={canEdit} multiline label={`Shot ${i + 1} voiceover`} placeholder="Voiceover line" onSave={(v) => save(r.id, { notes: v })} />
                  </td>
                  <td className="c-ref">
                    <div className="shots-ref">
                      {canEdit && <Cell value={r.refUrl ?? ""} edit label={`Shot ${i + 1} reference link`} placeholder="Paste a link" onSave={(v) => save(r.id, { refUrl: v })} />}
                      {r.refUrl && (
                        <a href={r.refUrl} target="_blank" rel="noreferrer" className="shots-open" title={r.refUrl}>
                          {canEdit ? <Icon name="external" size={14} /> : <>Open <Icon name="external" size={12} /></>}
                          {canEdit && <span className="sr-only">Open link</span>}
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="c-com">
                    <Cell value={r.comments ?? ""} edit={canEdit} multiline label={`Shot ${i + 1} comments`} placeholder="Notes for the crew" onSave={(v) => save(r.id, { comments: v })} />
                  </td>
                  {canEdit && (
                    <td className="c-act">
                      <div className="shots-actions">
                        <button type="button" className="icon-btn" title="Add a shot below" aria-label={`Add a shot below shot ${i + 1}`} disabled={adding} onClick={() => add(r.id)}>
                          <Icon name="plus" size={14} />
                        </button>
                        <button type="button" className="icon-btn" title="Delete shot" aria-label={`Delete shot ${i + 1}`} onClick={() => remove(r)}>
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** An inline field that saves when you leave it. */
function Cell({
  value,
  edit,
  multiline,
  label,
  placeholder,
  required,
  autoFocus,
  onSave,
}: {
  value: string;
  edit: boolean;
  multiline?: boolean;
  label: string;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  onSave: (v: string) => void;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  // Long text shows as one line; it opens up while you edit it.
  const [open, setOpen] = useState(!!autoFocus);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [v, open]);
  if (!edit) return <span className="shots-text" title={value || undefined}>{value}</span>;
  const commit = () => {
    setOpen(false);
    const next = v.trim();
    if (next === value.trim()) return;
    if (required && !next) return setV(value);
    onSave(next);
  };
  if (multiline && !open)
    return (
      <button type="button" className={`shots-line${v ? "" : " empty"}`} aria-label={`${label}: ${v || "empty"}. Edit`} title={v || undefined} onClick={() => setOpen(true)} onFocus={() => setOpen(true)}>
        {v || placeholder || ""}
      </button>
    );
  const common = {
    className: "shots-input",
    "aria-label": label,
    placeholder,
    value: v,
    autoFocus: autoFocus || (multiline && open),
    onBlur: commit,
  };
  return multiline ? (
    <textarea
      {...common}
      ref={ref}
      rows={1}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") setV(value);
      }}
    />
  ) : (
    <input
      {...common}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setV(value);
      }}
    />
  );
}
