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
const ASPECTS = ["9:16", "4:5", "1:1", "16:9"] as const;
type RequestType = "edit" | "idea";

const blank = {
  title: "",
  objective: "",
  keyMessage: "",
  cta: "",
  postDate: "",
  dueDate: "",
  mustInclude: "",
  onScreenText: "",
  music: "",
  avoid: "",
  rawLinks: "",
  refUrl: "",
  notes: "",
};
type Fields = typeof blank;

/**
 * New idea or brief. The team uses it to log ideas; client logins use it to brief
 * MajorForm, for example "here are our raw files, cut us a reel".
 */
export function QuickCapture({ onClose }: { onClose: () => void }) {
  const { client, clients, user } = useShell();
  const isClient = !user.isTeam;
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState<RequestType>(isClient || client.editOnly ? "edit" : "idea");
  const [clientId, setClientId] = useState(client.id);
  const target = clients.find((c) => c.id === clientId) ?? client;
  const [format, setFormat] = useState<Format>("reel");
  const [platforms, setPlatforms] = useState<Platform[]>(["ig", "tiktok"]);
  const [aspect, setAspect] = useState<string>("9:16");
  const [f, setF] = useState<Fields>(blank);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  // Remember the last format and platforms (a per-person convenience).
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "null");
      if (p?.format) setFormat(p.format);
      if (Array.isArray(p?.platforms)) setPlatforms(p.platforms);
      if (p?.aspect) setAspect(p.aspect);
    } catch {}
  }, []);

  const togglePlatform = (p: Platform) => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!f.title.trim()) {
      setError(type === "edit" ? "Give the edit a name" : "Give the idea a title");
      return;
    }
    if (isClient && type === "edit" && !f.rawLinks.trim()) {
      setError("Add a link to the raw files so we can start the edit");
      return;
    }
    setError(null);
    start(async () => {
      const res = await createIdea({ ...f, clientId, requestType: type, format, platforms, aspect: aspect as (typeof ASPECTS)[number] });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ format, platforms, aspect }));
      } catch {}
      toast(isClient ? "Brief sent to MajorForm" : `Idea added to ${target?.name ?? "the board"}`);
      onClose();
      if (isClient) router.push(`/c/${clientId}/ideas/${res.data!.id}`);
      else if (clientId !== client.id) router.push(`/c/${clientId}`);
      else router.refresh();
    });
  };

  const isEdit = type === "edit";

  return (
    <Sheet
      title={isClient ? "Brief MajorForm" : "New idea or brief"}
      onClose={onClose}
      xl
      footer={
        <button type="submit" form="capture-form" className="btn btn-primary btn-block" disabled={pending}>
          {pending ? "Sending…" : isClient ? "Send brief" : "Save"}
        </button>
      }
    >
      <form id="capture-form" onSubmit={submit} className="brief-form">
        <div className="field">
          <span className="label" id="cap-type">
            What do you need?
          </span>
          <div className="brief-types" role="radiogroup" aria-labelledby="cap-type">
            <button type="button" role="radio" aria-checked={isEdit} onClick={() => setType("edit")}>
              <strong>An edit from our footage</strong>
              <span>You send raw files and videos, we cut them together</span>
            </button>
            <button type="button" role="radio" aria-checked={!isEdit} onClick={() => setType("idea")}>
              <strong>A new idea</strong>
              <span>{target.editOnly ? "A concept for us to develop and cut from your footage" : "A concept for us to develop, shoot and edit"}</span>
            </button>
          </div>
        </div>

        <div className="brief-grid">
          <div className="field span-2">
            <label className="label" htmlFor="cap-title">
              {isEdit ? "Name of the edit" : "Idea"}
            </label>
            <input
              id="cap-title"
              className="input"
              autoFocus
              required
              maxLength={200}
              placeholder={isEdit ? "e.g. Christmas hamper launch reel" : "e.g. POV: oat milk at 7am vs 7pm"}
              value={f.title}
              onChange={set("title")}
            />
          </div>

          {!isClient && (
            <div className="field span-2">
              <label className="label" htmlFor="cap-client">
                Client
              </label>
              <select id="cap-client" className="select" value={clientId} onChange={(e) => {
                  setClientId(e.target.value);
                  if (clients.find((c) => c.id === e.target.value)?.editOnly) setType("edit");
                }}>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isEdit && (
            <div className="field span-2 brief-raw">
              <label className="label" htmlFor="cap-raw">
                Raw files and footage {isClient && <span className="req">required</span>}
              </label>
              <textarea
                id="cap-raw"
                className="textarea"
                rows={2}
                placeholder="Google Drive, Dropbox or WeTransfer links, one per line"
                value={f.rawLinks}
                onChange={set("rawLinks")}
              />
              <span className="note">Make sure the folder is shared so anyone with the link can view.</span>
            </div>
          )}

          <div className="field">
            <label className="label" htmlFor="cap-obj">
              Objective
            </label>
            <textarea id="cap-obj" className="textarea" rows={2} placeholder="What should this achieve? e.g. drive hamper pre-orders" value={f.objective} onChange={set("objective")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="cap-msg">
              Key message
            </label>
            <textarea id="cap-msg" className="textarea" rows={2} placeholder="The one thing viewers should remember" value={f.keyMessage} onChange={set("keyMessage")} />
          </div>

          <div className="field">
            <span className="label" id="cap-format">
              Format
            </span>
            <div className="chips wrap" role="group" aria-labelledby="cap-format">
              {FORMATS.map((x) => (
                <button key={x.id} type="button" className="chip" aria-pressed={format === x.id} onClick={() => setFormat(x.id)}>
                  {x.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label" id="cap-aspect">
              Size
            </span>
            <div className="chips wrap" role="group" aria-labelledby="cap-aspect">
              {ASPECTS.map((a) => (
                <button key={a} type="button" className="chip" aria-pressed={aspect === a} onClick={() => setAspect(aspect === a ? "" : a)}>
                  {a}
                </button>
              ))}
            </div>
          </div>
          <div className="field span-2">
            <span className="label" id="cap-platforms">
              Platforms
            </span>
            <div className="chips wrap" role="group" aria-labelledby="cap-platforms">
              {PLATFORMS.map((p) => (
                <button key={p.id} type="button" className="chip" aria-pressed={platforms.includes(p.id)} onClick={() => togglePlatform(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="cap-post">
              Target post date
            </label>
            <input id="cap-post" className="input" type="date" value={f.postDate} onChange={set("postDate")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="cap-due">
              {isEdit ? "Need the edit by" : "Deadline"}
            </label>
            <input id="cap-due" className="input" type="date" value={f.dueDate} onChange={set("dueDate")} />
          </div>

          <div className="field">
            <label className="label" htmlFor="cap-must">
              {isEdit ? "Must-include shots or products" : "Must include"}
            </label>
            <textarea id="cap-must" className="textarea" rows={3} placeholder="Products, people, moments or clips that have to be in it" value={f.mustInclude} onChange={set("mustInclude")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="cap-text">
              On-screen text
            </label>
            <textarea id="cap-text" className="textarea" rows={3} placeholder="Titles, prices, promo codes, captions to show" value={f.onScreenText} onChange={set("onScreenText")} />
          </div>

          <div className="field">
            <label className="label" htmlFor="cap-cta">
              Call to action
            </label>
            <input id="cap-cta" className="input" placeholder="e.g. Order by 20 Dec at littlefarms.com" value={f.cta} onChange={set("cta")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="cap-music">
              Music and tone
            </label>
            <input id="cap-music" className="input" placeholder="A song, a vibe, or a link to a reference" value={f.music} onChange={set("music")} />
          </div>

          <div className="field">
            <label className="label" htmlFor="cap-ref">
              Reference links
            </label>
            <textarea id="cap-ref" className="textarea" rows={2} placeholder="TikToks, Reels or anything you like, one per line" value={f.refUrl} onChange={set("refUrl")} />
          </div>
          <div className="field">
            <label className="label" htmlFor="cap-avoid">
              Anything to avoid
            </label>
            <textarea id="cap-avoid" className="textarea" rows={2} placeholder="Claims, words, competitors, shots we can't use" value={f.avoid} onChange={set("avoid")} />
          </div>

          <div className="field span-2">
            <label className="label" htmlFor="cap-notes">
              Anything else
            </label>
            <textarea id="cap-notes" className="textarea" rows={2} value={f.notes} onChange={set("notes")} />
          </div>
        </div>

        {error && <div className="error-panel">{error}</div>}
        <p className="note" style={{ margin: 0 }}>
          {isClient ? "Only the name is required. The more you fill in, the fewer questions we'll have." : "Only the title is required. Everything else can be filled in later."}
        </p>
      </form>
    </Sheet>
  );
}
