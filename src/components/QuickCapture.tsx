"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { Format, Platform } from "@prisma/client";
import { Sheet } from "./Sheet";
import { useShell } from "./Shell";
import { useToast } from "./Toast";
import { IDEA_FORMATS, IDEA_PLATFORMS, PLATFORM_LABEL, ideaFormats } from "@/lib/constants";
import { createIdea } from "@/app/actions";
import { parseBriefShots } from "@/lib/shots";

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
  rawLinks: "",
  shotList: "",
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
  const [formats, setFormats] = useState<Format[]>(["video"]);
  const [platforms, setPlatforms] = useState<Platform[]>(["ig", "tiktok"]);
  const [aspect, setAspect] = useState<string>("9:16");
  const [f, setF] = useState<Fields>(blank);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  // Remember the last format and platforms (a per-person convenience).
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "null");
      // Older saved prefs hold one format (reel, tiktok...); newer ones a list.
      const saved = ideaFormats({ format: p?.format ?? "video", formats: Array.isArray(p?.formats) ? p.formats : undefined });
      if (saved.length) setFormats(saved);
      if (Array.isArray(p?.platforms)) {
        const plats = p.platforms.filter((x: Platform) => IDEA_PLATFORMS.includes(x));
        if (plats.length) setPlatforms(plats);
      }
      if (p?.aspect) setAspect(p.aspect);
    } catch {}
  }, []);

  const isEdit = type === "edit";
  // An edit always needs footage; so does an idea for an edit-only client, who shoots their own.
  const needsFootage = isEdit || !!target.editOnly;
  const shotCount = f.shotList.trim() ? parseBriefShots(f.shotList).length : 0;

  const togglePlatform = (p: Platform) => setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!f.title.trim()) {
      setError(type === "edit" ? "Give the edit a name" : "Give the idea a title");
      return;
    }
    if (isClient && needsFootage && !f.rawLinks.trim()) {
      setError("Add a link to the raw files so we can start the edit");
      return;
    }
    setError(null);
    start(async () => {
      // Fields hidden in the shorter edit brief aren't sent, even if typed before switching.
      const fields = type === "edit" ? { ...f, objective: "", keyMessage: "", cta: "" } : f;
      const res = await createIdea({ ...fields, clientId, requestType: type, formats, platforms, aspect: aspect as (typeof ASPECTS)[number] });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ formats, platforms, aspect }));
      } catch {}
      toast(isClient ? "Brief sent to MajorForm" : `Idea added to ${target?.name ?? "the board"}`);
      onClose();
      if (isClient) router.push(`/c/${clientId}/ideas/${res.data!.id}`);
      else if (clientId !== client.id) router.push(`/c/${clientId}`);
      else router.refresh();
    });
  };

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
              <strong>Edit only</strong>
              <span>{isClient ? "You send the footage and the idea, we cut it together" : "They send the footage and the idea, we cut it together"}</span>
            </button>
            <button type="button" role="radio" aria-checked={!isEdit} onClick={() => setType("idea")}>
              <strong>Edit + Idea</strong>
              <span>
                {target.editOnly
                  ? isClient
                    ? "You send the footage, we come up with the idea and cut it"
                    : "They send the footage, we come up with the idea and cut it"
                  : "We come up with the idea, shoot and edit"}
              </span>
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
              <select
                id="cap-client"
                className="select"
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  if (clients.find((c) => c.id === e.target.value)?.editOnly) setType("edit");
                }}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {needsFootage && (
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

          {!isEdit && (
            <>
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
            </>
          )}

          <div className="span-2 brief-specs">
            <div className="field">
              <span className="label" id="cap-format">
                Format <span className="note">Pick all that apply</span>
              </span>
              <div className="chips wrap" role="group" aria-labelledby="cap-format">
                {IDEA_FORMATS.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    className="chip"
                    aria-pressed={formats.includes(x.id)}
                    onClick={() =>
                      setFormats((cur) =>
                        cur.includes(x.id) ? (cur.length > 1 ? cur.filter((y) => y !== x.id) : cur) : IDEA_FORMATS.map((f) => f.id).filter((f) => f === x.id || cur.includes(f)),
                      )
                    }
                  >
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
            <div className="field">
              <span className="label" id="cap-platforms">
                Platforms <span className="note">Pick all that apply</span>
              </span>
              <div className="chips wrap" role="group" aria-labelledby="cap-platforms">
                {IDEA_PLATFORMS.map((p) => (
                  <button key={p} type="button" className="chip" aria-pressed={platforms.includes(p)} onClick={() => togglePlatform(p)}>
                    {PLATFORM_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="cap-post">
              Target date
            </label>
            <input id="cap-post" className="input" type="date" value={f.postDate} onChange={set("postDate")} />
            <span className="note">When it should go live</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="cap-due">
              Edit deadline
            </label>
            <input id="cap-due" className="input" type="date" value={f.dueDate} onChange={set("dueDate")} />
            <span className="note">When you need the edit back</span>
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
            <textarea
              id="cap-text"
              className="textarea"
              rows={3}
              placeholder={isEdit ? "Titles, prices, promo codes, the call to action" : "Titles, prices, promo codes, captions to show"}
              value={f.onScreenText}
              onChange={set("onScreenText")}
            />
          </div>

          {!isEdit && (
            <div className="field">
              <label className="label" htmlFor="cap-cta">
                Call to action
              </label>
              <input id="cap-cta" className="input" placeholder="e.g. Order by 20 Dec at littlefarms.com" value={f.cta} onChange={set("cta")} />
            </div>
          )}
          <div className={`field${isEdit ? " span-2" : ""}`}>
            <label className="label" htmlFor="cap-music">
              Music and tone
            </label>
            <input id="cap-music" className="input" placeholder="A song, a vibe, or a link to a reference" value={f.music} onChange={set("music")} />
          </div>

          <div className="field span-2">
            <label className="label" htmlFor="cap-ref">
              Reference links
            </label>
            <textarea id="cap-ref" className="textarea" rows={2} placeholder="TikToks, Reels or anything you like, one per line" value={f.refUrl} onChange={set("refUrl")} />
          </div>

          <div className="field span-2">
            <label className="label" htmlFor="cap-shots">
              Shot list <span className="note">optional</span>
            </label>
            <textarea
              id="cap-shots"
              className="textarea"
              rows={3}
              placeholder={"Particular shots in order, one per line. Or paste from a spreadsheet: shot, then VO, in columns."}
              value={f.shotList}
              onChange={set("shotList")}
            />
            {shotCount > 0 && <span className="note">{shotCount === 1 ? "1 shot" : `${shotCount} shots`} will go on the shotlist. You can change them after sending.</span>}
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
