"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Format, Platform } from "@prisma/client";
import { Sheet } from "./Sheet";
import { useShell } from "./Shell";
import { useToast } from "./Toast";
import { FORMATS, PLATFORMS } from "@/lib/constants";
import { createIdea } from "@/app/actions";

const PREF_KEY = "capture-prefs";

export function QuickCapture({ onClose }: { onClose: () => void }) {
  const { client, clients } = useShell();
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [clientId, setClientId] = useState(client.id);
  const [format, setFormat] = useState<Format>("reel");
  const [platforms, setPlatforms] = useState<Platform[]>(["ig", "tiktok"]);
  const [refUrl, setRefUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [more, setMore] = useState(false);

  // Remember the last format and platforms (a per-person convenience).
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "null");
      if (p?.format) setFormat(p.format);
      if (Array.isArray(p?.platforms)) setPlatforms(p.platforms);
    } catch {}
  }, []);

  const togglePlatform = (p: Platform) =>
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim()) {
      setError("Give the idea a title");
      return;
    }
    setError(null);
    start(async () => {
      const res = await createIdea({ title, clientId, format, platforms, refUrl, notes });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ format, platforms }));
      } catch {}
      const target = clients.find((c) => c.id === clientId);
      toast(`Idea added to ${target?.name ?? "the board"}`);
      onClose();
      if (clientId !== client.id) router.push(`/c/${clientId}`);
      else router.refresh();
    });
  };

  return (
    <Sheet
      title="New idea"
      onClose={onClose}
      footer={
        <button type="submit" form="capture-form" className="btn btn-primary btn-block" disabled={pending}>
          {pending ? "Saving…" : "Save idea"}
        </button>
      }
    >
      <form id="capture-form" onSubmit={submit} style={{ display: "contents" }}>
        <div className="field">
          <label className="label" htmlFor="cap-title">
            Idea
          </label>
          <input
            id="cap-title"
            className="input"
            autoFocus
            required
            maxLength={200}
            placeholder="e.g. POV: oat milk at 7am vs 7pm"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            enterKeyHint="done"
          />
        </div>

        <div className="field">
          <span className="label" id="cap-format">
            Format
          </span>
          <div className="chips wrap" role="group" aria-labelledby="cap-format">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                className="chip"
                aria-pressed={format === f.id}
                onClick={() => setFormat(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="label" id="cap-platforms">
            Platforms
          </span>
          <div className="chips wrap" role="group" aria-labelledby="cap-platforms">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="chip"
                aria-pressed={platforms.includes(p.id)}
                onClick={() => togglePlatform(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="cap-client">
            Client
          </label>
          <select id="cap-client" className="select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {more ? (
          <>
            <div className="field">
              <label className="label" htmlFor="cap-ref">
                Reference link
              </label>
              <input
                id="cap-ref"
                className="input"
                type="url"
                inputMode="url"
                placeholder="Paste a TikTok, Reel or any link"
                value={refUrl}
                onChange={(e) => setRefUrl(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="cap-notes">
                Notes
              </label>
              <textarea
                id="cap-notes"
                className="textarea"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </>
        ) : (
          <button type="button" className="btn-link" style={{ alignSelf: "flex-start" }} onClick={() => setMore(true)}>
            + Add a reference link or notes
          </button>
        )}

        {error && <div className="error-panel">{error}</div>}
        <p className="note" style={{ margin: 0 }}>
          Everything else can be filled in later.
        </p>
      </form>
    </Sheet>
  );
}
