"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setClientColor, setClientEditOnly } from "@/app/client-actions";
import { CLIENT_COLORS, isHex } from "@/lib/constants";
import { deleteDeck, deleteLogo, finishDeckUpload, finishLogoUpload, renameDeck, saveBrandKit, startDeckUpload, startLogoUpload, updateLogo } from "@/app/brand-actions";
import { COLOR_ROLES, FONT_ROLES, emptyVoice, type BrandColor, type BrandFont, type BrandVoice } from "@/lib/brand";
import { fmtAge } from "@/lib/dates";
import { Icon } from "./Icon";
import { PageHeader } from "./PageHeader";
import { useToast } from "./Toast";
import { useRun } from "./strategy/common";

export type LogoItem = { id: string; name: string; bg: string; url: string; ext: string };
export type DeckItem = { id: string; name: string; size: number; url: string; by: string | null; at: string };
export type KitData = {
  colors: BrandColor[];
  fonts: BrandFont[];
  voice: BrandVoice;
  imagery: string;
  guideUrl: string;
  notes: string;
  logos: LogoItem[];
  decks: DeckItem[];
  updatedAt: string | null;
  updatedBy: string | null;
};

const ACCEPT = "image/png,image/svg+xml,image/jpeg,image/webp";

export function BrandKitView({
  clientId,
  clientName,
  kit,
  appColor,
  editOnly,
}: {
  clientId: string;
  clientName: string;
  kit: KitData;
  appColor?: string | null;
  editOnly?: boolean;
}) {
  const empty = !kit.logos.length && !kit.decks.length && !kit.colors.length && !kit.fonts.length && !kit.voice.tone && !kit.voice.weAvoid;
  return (
    <>
      <PageHeader
        title="Brand kit"
        sub={`${clientName} · logos, colours, fonts and voice in one place${kit.updatedAt ? ` · updated ${fmtAge(kit.updatedAt)}${kit.updatedBy ? ` by ${kit.updatedBy}` : ""}` : ""}`}
        action={
          kit.guideUrl || kit.decks.length ? (
            <a className="btn" href={kit.guideUrl || kit.decks[0].url} target="_blank" rel="noopener noreferrer">
              <Icon name="external" size={15} /> {kit.guideUrl ? "Brand guidelines" : "Brand deck"}
            </a>
          ) : null
        }
      />
      <div className="content brand">
        {empty && (
          <p className="note brand-intro">
            Fill this in once and everyone works from the same kit. The voice and colours also go to Claude, so strategy, ideas and carousels come out on brand.
          </p>
        )}
        {editOnly !== undefined && <Workflow clientId={clientId} clientName={clientName} editOnly={editOnly} />}
        {appColor !== undefined && <AppColor clientId={clientId} color={appColor} />}
        <Logos clientId={clientId} logos={kit.logos} />
        <Decks clientId={clientId} decks={kit.decks} />
        <Colors clientId={clientId} colors={kit.colors} />
        <Fonts clientId={clientId} fonts={kit.fonts} />
        <Voice clientId={clientId} voice={kit.voice} />
        <Imagery clientId={clientId} kit={kit} />
      </div>
    </>
  );
}

function Section({ title, sub, editing, onEdit, children }: { title: string; sub: string; editing: boolean; onEdit: () => void; children: React.ReactNode }) {
  return (
    <section className="card brand-sec">
      <div className="brand-sec-head">
        <div>
          <h2>{title}</h2>
          <p className="note">{sub}</p>
        </div>
        {!editing && (
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            <Icon name="pencil" size={14} /> Edit
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function FormFoot({ pending, onCancel }: { pending: boolean; onCancel: () => void }) {
  return (
    <div className="brand-foot">
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}

// --------------------------------------------------------------------------
// Logos
// --------------------------------------------------------------------------

function imageSize(file: File): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || null, height: img.naturalHeight || null });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve({ width: null, height: null });
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

async function put(t: { direct: string | null; proxy: string }, file: File) {
  const send = (url: string) => fetch(url, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
  if (t.direct) {
    try {
      if ((await send(t.direct)).ok) return;
    } catch {}
  }
  if (!(await send(t.proxy)).ok) throw new Error("Upload failed");
}

function Logos({ clientId, logos }: { clientId: string; logos: LogoItem[] }) {
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  const upload = async (files: File[]) => {
    const ok = files.filter((f) => ACCEPT.split(",").includes(f.type));
    if (ok.length < files.length) toast("Logos need to be PNG, SVG, JPG or WebP", "error");
    if (!ok.length) return;
    setBusy(ok.length);
    let done = 0;
    for (const f of ok) {
      try {
        const dims = await imageSize(f);
        const start = await startLogoUpload(clientId, { name: f.name, type: f.type, size: f.size, ...dims });
        if (!start.ok) {
          toast(start.error, "error");
          continue;
        }
        await put(start.data!.target, f);
        const fin = await finishLogoUpload(start.data!.logoId);
        if (!fin.ok) toast(fin.error, "error");
        else done++;
      } catch {
        toast(`${f.name} didn't upload. Try again.`, "error");
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (done) toast(done === 1 ? "Logo added" : `${done} logos added`);
    router.refresh();
  };

  return (
    <section
      className={`card brand-sec${over ? " drop-over" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="brand-sec-head">
        <div>
          <h2>Logos</h2>
          <p className="note">PNG, SVG, JPG or WebP. Drop files anywhere on this card.</p>
        </div>
        <button type="button" className="btn btn-sm" disabled={busy > 0} onClick={() => input.current?.click()}>
          <Icon name="plus" size={14} /> {busy ? `Uploading ${busy}…` : "Upload"}
        </button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          aria-label="Upload logo files"
          onChange={(e) => {
            upload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
      {logos.length === 0 ? (
        <button type="button" className="brand-drop" onClick={() => input.current?.click()}>
          <Icon name="image" size={22} />
          <span>Drop the main logo, wordmark, icon and any light or dark versions</span>
        </button>
      ) : (
        <div className="brand-logos">
          {logos.map((l) => (
            <LogoTile key={l.id} logo={l} />
          ))}
        </div>
      )}
    </section>
  );
}

const fmtSize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

/** Brand deck and guidelines PDFs. Anyone on the brand can add, rename or remove them. */
function Decks({ clientId, decks }: { clientId: string; decks: DeckItem[] }) {
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  const upload = async (files: File[]) => {
    const ok = files.filter(isPdf);
    if (ok.length < files.length) toast("Brand decks need to be a PDF", "error");
    if (!ok.length) return;
    setBusy(ok.length);
    let done = 0;
    for (const f of ok) {
      try {
        const start = await startDeckUpload(clientId, { name: f.name, type: f.type || "application/pdf", size: f.size });
        if (!start.ok) {
          toast(start.error, "error");
          continue;
        }
        await put(start.data!.target, new File([f], f.name, { type: "application/pdf" }));
        const fin = await finishDeckUpload(start.data!.deckId);
        if (!fin.ok) toast(fin.error, "error");
        else done++;
      } catch {
        toast(`${f.name} didn't upload. Try again.`, "error");
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (done) toast(done === 1 ? "PDF added" : `${done} PDFs added`);
    router.refresh();
  };

  return (
    <section
      className={`card brand-sec${over ? " drop-over" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        upload(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="brand-sec-head">
        <div>
          <h2>Brand deck</h2>
          <p className="note">The brand deck or guidelines as a PDF, up to 50MB. Drop files anywhere on this card.</p>
        </div>
        <button type="button" className="btn btn-sm" disabled={busy > 0} onClick={() => input.current?.click()}>
          <Icon name="plus" size={14} /> {busy ? `Uploading ${busy}…` : "Upload PDF"}
        </button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          aria-label="Upload brand deck PDF"
          onChange={(e) => {
            upload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
      {decks.length === 0 ? (
        <button type="button" className="brand-drop" onClick={() => input.current?.click()}>
          <Icon name="file" size={22} />
          <span>Drop the brand deck or guidelines PDF here</span>
        </button>
      ) : (
        <ul className="brand-decks">
          {decks.map((d) => (
            <DeckRow key={d.id} deck={d} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DeckRow({ deck: d }: { deck: DeckItem }) {
  const [name, setName] = useState(d.name);
  const act = useRun();
  useEffect(() => setName(d.name), [d.name]);
  return (
    <li className="brand-deck" aria-busy={act.pending}>
      <a className="brand-deck-icon" href={d.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${d.name}`}>
        <Icon name="file" size={20} />
        <span>PDF</span>
      </a>
      <div className="brand-deck-main">
        <input
          className="brand-deck-name"
          value={name}
          aria-label="PDF name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== d.name) act.run(() => renameDeck(d.id, name));
            else setName(d.name);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setName(d.name);
              e.currentTarget.blur();
            }
          }}
        />
        <span className="note">
          {fmtSize(d.size)} · added {fmtAge(d.at).replace(/^Just/, "just")}
          {d.by ? ` by ${d.by}` : ""}
        </span>
      </div>
      <a className="btn btn-sm" href={d.url} target="_blank" rel="noopener noreferrer">
        <Icon name="external" size={14} /> Open
      </a>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Remove ${d.name}`}
        title="Remove"
        onClick={() => {
          if (confirm(`Remove "${d.name}" from the brand kit?`)) act.run(() => deleteDeck(d.id), undefined, "PDF removed");
        }}
      >
        <Icon name="trash" size={16} />
      </button>
    </li>
  );
}

function LogoTile({ logo: l }: { logo: LogoItem }) {
  const [name, setName] = useState(l.name);
  const act = useRun();
  useEffect(() => setName(l.name), [l.name]);
  const dark = l.bg === "dark";
  return (
    <figure className="brand-logo">
      <div className={`brand-logo-img${dark ? " dark" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={l.url} alt={l.name} loading="lazy" />
      </div>
      <figcaption>
        <label className="sr-only" htmlFor={`logo-${l.id}`}>
          Logo name
        </label>
        <input
          id={`logo-${l.id}`}
          className="brand-logo-name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== l.name && act.run(() => updateLogo(l.id, { name }))}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <span className="brand-logo-ext">{l.ext.toUpperCase()}</span>
        <div className="brand-logo-acts">
          <button
            type="button"
            className="icon-btn"
            aria-label={dark ? "Show on a light background" : "Show on a dark background"}
            title={dark ? "Light background" : "Dark background"}
            onClick={() => act.run(() => updateLogo(l.id, { bg: dark ? "light" : "dark" }))}
          >
            <Icon name={dark ? "sun" : "moon"} size={14} />
          </button>
          <a className="icon-btn" href={l.url} download={`${l.name}.${l.ext}`} aria-label={`Download ${l.name}`} title="Download">
            <Icon name="download" size={14} />
          </a>
          <button
            type="button"
            className="icon-btn"
            aria-label={`Delete ${l.name}`}
            title="Delete"
            disabled={act.pending}
            onClick={() => confirm(`Delete ${l.name}?`) && act.run(() => deleteLogo(l.id), undefined, "Logo deleted")}
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
      </figcaption>
    </figure>
  );
}

// --------------------------------------------------------------------------
// Colours
// --------------------------------------------------------------------------

const fullHex = (h: string) => (/^#[0-9a-f]{3}$/i.test(h) ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h);
/** Dark text on light swatches and the other way round. */
function inkOn(hex: string) {
  const h = fullHex(hex).slice(1);
  if (h.length !== 6) return "#111";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? "#111" : "#fff";
}

function Colors({ clientId, colors }: { clientId: string; colors: BrandColor[] }) {
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const copy = (hex: string) => {
    navigator.clipboard?.writeText(hex).then(
      () => toast(`Copied ${hex}`),
      () => toast("Couldn't copy", "error"),
    );
  };
  return (
    <Section title="Colours" sub="Click a swatch to copy its hex code." editing={editing} onEdit={() => setEditing(true)}>
      {editing ? (
        <ColorForm clientId={clientId} colors={colors} onDone={() => setEditing(false)} />
      ) : colors.length === 0 ? (
        <p className="brand-empty">No colours yet.</p>
      ) : (
        <div className="brand-swatches">
          {colors.map((c, i) => (
            <button key={i} type="button" className="brand-swatch" onClick={() => copy(c.hex)} aria-label={`Copy ${c.name || c.hex} ${c.hex}`}>
              <span className="chip-color" style={{ background: c.hex, color: inkOn(c.hex) }}>
                <Icon name="copy" size={14} />
              </span>
              <span className="brand-swatch-name">{c.name || c.role || "Colour"}</span>
              <span className="brand-swatch-meta">
                {c.hex}
                {c.role && c.name ? ` · ${c.role}` : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

function ColorForm({ clientId, colors, onDone }: { clientId: string; colors: BrandColor[]; onDone: () => void }) {
  const [rows, setRows] = useState<BrandColor[]>(colors.length ? colors : [{ name: "", hex: "#000000", role: "Primary" }]);
  const save = useRun();
  const set = (i: number, p: Partial<BrandColor>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <form
      className="brand-form"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(() => saveBrandKit(clientId, { colors: rows.filter((r) => r.hex.trim()) }), onDone, "Colours saved");
      }}
    >
      {rows.map((c, i) => (
        <div key={i} className="brand-color-row">
          <input
            type="color"
            className="brand-color-pick"
            aria-label={`Colour ${i + 1}`}
            value={/^#[0-9a-f]{6}$/i.test(fullHex(c.hex)) ? fullHex(c.hex) : "#000000"}
            onChange={(e) => set(i, { hex: e.target.value.toUpperCase() })}
          />
          <input className="input mono" aria-label={`Hex code ${i + 1}`} value={c.hex} maxLength={7} onChange={(e) => set(i, { hex: e.target.value })} />
          <input className="input c-name" aria-label={`Colour name ${i + 1}`} placeholder="Name, e.g. Farm green" value={c.name} maxLength={60} onChange={(e) => set(i, { name: e.target.value })} />
          <select className="input c-role" aria-label={`Role ${i + 1}`} value={c.role} onChange={(e) => set(i, { role: e.target.value })}>
            <option value="">No role</option>
            {COLOR_ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <button type="button" className="icon-btn" aria-label={`Remove colour ${i + 1}`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {rows.length < 16 && (
        <button type="button" className="btn-link brand-add" onClick={() => setRows((r) => [...r, { name: "", hex: "#FFFFFF", role: "" }])}>
          <Icon name="plus" size={14} /> Add a colour
        </button>
      )}
      <FormFoot pending={save.pending} onCancel={onDone} />
    </form>
  );
}

// --------------------------------------------------------------------------
// Fonts
// --------------------------------------------------------------------------

/** Loads the family from Google Fonts for the preview. Unknown names fall back quietly. */
function useGoogleFont(name: string) {
  useEffect(() => {
    const family = name.trim();
    if (!family || !/^[\w\s-]+$/.test(family)) return;
    const id = `gf-${family.replace(/\s+/g, "-").toLowerCase()}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@400;700&display=swap`;
    document.head.appendChild(link);
  }, [name]);
}

function FontCard({ f }: { f: BrandFont }) {
  useGoogleFont(f.name);
  return (
    <div className="brand-font">
      <div className="brand-font-sample" style={{ fontFamily: `"${f.name}", var(--font-body)` }}>
        <span className="brand-font-aa">Aa</span>
        <span className="brand-font-line">The quick brown fox jumps over the lazy dog</span>
      </div>
      <div className="brand-font-meta">
        <strong>{f.name}</strong>
        {f.role && <span className="pill pill-ended">{f.role}</span>}
        {f.url && (
          <a className="btn-link" href={f.url} target="_blank" rel="noopener noreferrer">
            <Icon name="download" size={13} /> Font files
          </a>
        )}
      </div>
      {f.note && <p className="note">{f.note}</p>}
    </div>
  );
}

function Fonts({ clientId, fonts }: { clientId: string; fonts: BrandFont[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <Section title="Fonts" sub="Previews load from Google Fonts when the name matches. Link the files for anything custom." editing={editing} onEdit={() => setEditing(true)}>
      {editing ? (
        <FontForm clientId={clientId} fonts={fonts} onDone={() => setEditing(false)} />
      ) : fonts.length === 0 ? (
        <p className="brand-empty">No fonts yet.</p>
      ) : (
        <div className="brand-fonts">
          {fonts.map((f, i) => (
            <FontCard key={i} f={f} />
          ))}
        </div>
      )}
    </Section>
  );
}

function FontForm({ clientId, fonts, onDone }: { clientId: string; fonts: BrandFont[]; onDone: () => void }) {
  const [rows, setRows] = useState<BrandFont[]>(fonts.length ? fonts : [{ name: "", role: "Headings", url: "", note: "" }]);
  const save = useRun();
  const set = (i: number, p: Partial<BrandFont>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <form
      className="brand-form"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(() => saveBrandKit(clientId, { fonts: rows.filter((r) => r.name.trim()) }), onDone, "Fonts saved");
      }}
    >
      {rows.map((f, i) => (
        <div key={i} className="brand-font-row">
          <input className="input" aria-label={`Font name ${i + 1}`} placeholder="Font name, e.g. Playfair Display" value={f.name} maxLength={80} onChange={(e) => set(i, { name: e.target.value })} />
          <select className="input" aria-label={`Used for ${i + 1}`} value={f.role} onChange={(e) => set(i, { role: e.target.value })}>
            <option value="">Any use</option>
            {FONT_ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <input className="input" inputMode="url" aria-label={`Link to font files ${i + 1}`} placeholder="Link to the font files (optional)" value={f.url} onChange={(e) => set(i, { url: e.target.value })} />
          <input className="input" aria-label={`Note ${i + 1}`} placeholder="Note, e.g. Bold for headlines only" value={f.note} maxLength={300} onChange={(e) => set(i, { note: e.target.value })} />
          <button type="button" className="icon-btn" aria-label={`Remove font ${i + 1}`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {rows.length < 8 && (
        <button type="button" className="btn-link brand-add" onClick={() => setRows((r) => [...r, { name: "", role: "Body", url: "", note: "" }])}>
          <Icon name="plus" size={14} /> Add a font
        </button>
      )}
      <FormFoot pending={save.pending} onCancel={onDone} />
    </form>
  );
}

// --------------------------------------------------------------------------
// Voice
// --------------------------------------------------------------------------

const VOICE_FIELDS: { k: keyof BrandVoice; label: string; ph: string; rows: number }[] = [
  { k: "tone", label: "Tone", ph: "e.g. Warm, plain-spoken, a bit cheeky. Talks like a friend who knows food.", rows: 2 },
  { k: "weSay", label: "We say", ph: "Words, phrases and habits that sound like us, one per line", rows: 4 },
  { k: "weAvoid", label: "We avoid", ph: "Words, topics and styles that are off-brand, one per line. Claude treats these as hard rules.", rows: 4 },
  { k: "sample", label: "A line that sounds like us", ph: "Paste a caption or line the brand loves", rows: 2 },
];

function Voice({ clientId, voice }: { clientId: string; voice: BrandVoice }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(voice);
  const save = useRun();
  const filled = VOICE_FIELDS.filter((f) => voice[f.k]);
  return (
    <Section title="Voice" sub="Claude follows this in every hook, script, caption and slide." editing={editing} onEdit={() => (setV(voice), setEditing(true))}>
      {editing ? (
        <form
          className="brand-form"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => saveBrandKit(clientId, { voice: v }), () => setEditing(false), "Voice saved");
          }}
        >
          <div className="brand-voice-grid">
            {VOICE_FIELDS.map((f) => (
              <div key={f.k} className="field">
                <label className="label" htmlFor={`voice-${f.k}`}>
                  {f.label}
                </label>
                <textarea id={`voice-${f.k}`} className="textarea" rows={f.rows} placeholder={f.ph} value={v[f.k]} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
              </div>
            ))}
          </div>
          <FormFoot pending={save.pending} onCancel={() => setEditing(false)} />
        </form>
      ) : filled.length === 0 ? (
        <p className="brand-empty">No voice notes yet.</p>
      ) : (
        <div className="brand-voice-grid">
          {filled.map((f) => (
            <div key={f.k} className={`brand-voice-item${f.k === "weAvoid" ? " avoid" : ""}`}>
              <span className="label">{f.label}</span>
              <p className="pre">{voice[f.k]}</p>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

// --------------------------------------------------------------------------
// Imagery, guidelines and notes
// --------------------------------------------------------------------------

function Imagery({ clientId, kit }: { clientId: string; kit: KitData }) {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ imagery: kit.imagery, guideUrl: kit.guideUrl, notes: kit.notes });
  const save = useRun();
  const any = kit.imagery || kit.guideUrl || kit.notes;
  return (
    <Section
      title="Imagery and guidelines"
      sub="How photos and video should look, plus a link to the full guidelines."
      editing={editing}
      onEdit={() => (setF({ imagery: kit.imagery, guideUrl: kit.guideUrl, notes: kit.notes }), setEditing(true))}
    >
      {editing ? (
        <form
          className="brand-form"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => saveBrandKit(clientId, f), () => setEditing(false), "Saved");
          }}
        >
          <div className="field">
            <label className="label" htmlFor="brand-imagery">
              Photography and video
            </label>
            <textarea id="brand-imagery" className="textarea" rows={3} placeholder="e.g. Natural daylight, real farmers, produce in hands, no stock models, no heavy filters" value={f.imagery} onChange={(e) => setF({ ...f, imagery: e.target.value })} />
          </div>
          <div className="field">
            <label className="label" htmlFor="brand-guide">
              Brand guidelines link
            </label>
            <input id="brand-guide" className="input" inputMode="url" placeholder="Link to the PDF or Drive folder" value={f.guideUrl} onChange={(e) => setF({ ...f, guideUrl: e.target.value })} />
          </div>
          <div className="field">
            <label className="label" htmlFor="brand-notes">
              Other notes
            </label>
            <textarea id="brand-notes" className="textarea" rows={2} placeholder="Logo clear space, legal lines, competitor names to avoid" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </div>
          <FormFoot pending={save.pending} onCancel={() => setEditing(false)} />
        </form>
      ) : !any ? (
        <p className="brand-empty">Nothing here yet.</p>
      ) : (
        <div className="brand-voice-grid">
          {kit.imagery && (
            <div className="brand-voice-item">
              <span className="label">Photography and video</span>
              <p className="pre">{kit.imagery}</p>
            </div>
          )}
          {kit.notes && (
            <div className="brand-voice-item">
              <span className="label">Other notes</span>
              <p className="pre">{kit.notes}</p>
            </div>
          )}
          {kit.guideUrl && (
            <div className="brand-voice-item">
              <span className="label">Guidelines</span>
              <a className="btn-link" href={kit.guideUrl} target="_blank" rel="noopener noreferrer">
                <Icon name="external" size={13} /> Open the brand guidelines
              </a>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

// --------------------------------------------------------------------------
// How we work with this client (team only): full service or edit only
// --------------------------------------------------------------------------

const WORKFLOWS = [
  { edit: false, title: "Full service", desc: "We plan the strategy, come up with ideas, shoot and edit." },
  { edit: true, title: "Edit only", desc: "They shoot and send the footage, we edit. Hides Strategy and Shoots, and their briefs go straight to confirmed." },
] as const;

function Workflow({ clientId, clientName, editOnly }: { clientId: string; clientName: string; editOnly: boolean }) {
  const { pending, run } = useRun();
  return (
    <section className="card brand-sec" aria-busy={pending}>
      <div className="brand-sec-head">
        <div>
          <h2>How we work with {clientName}</h2>
          <p className="note">Sets which tabs show for everyone on this client. Only the team sees this setting.</p>
        </div>
      </div>
      <div className="brief-types" role="radiogroup" aria-label="How we work with this client">
        {WORKFLOWS.map((w) => (
          <button
            key={w.title}
            type="button"
            role="radio"
            aria-checked={editOnly === w.edit}
            disabled={pending}
            onClick={() => editOnly !== w.edit && run(() => setClientEditOnly(clientId, w.edit), undefined, `${clientName} is now ${w.title.toLowerCase()}`)}
          >
            <strong>{w.title}</strong>
            <span>{w.desc}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

// --------------------------------------------------------------------------
// ContentLab colour (team only): tells clients apart at a glance
// --------------------------------------------------------------------------

function AppColor({ clientId, color }: { clientId: string; color: string | null }) {
  const { pending, run } = useRun();
  const [custom, setCustom] = useState(color ?? "#18181B");
  useEffect(() => setCustom(color ?? "#18181B"), [color]);
  const pick = (hex: string) => hex.toUpperCase() !== (color ?? "").toUpperCase() && run(() => setClientColor(clientId, hex), undefined, "Colour updated");
  const inPalette = CLIENT_COLORS.some((c) => c.hex.toUpperCase() === (color ?? "").toUpperCase());
  return (
    <section className="card brand-sec brand-app-color" aria-busy={pending}>
      <div className="brand-sec-head">
        <div>
          <h2>Colour in ContentLab</h2>
          <p className="note">Highlights the menu, tabs and client badge so you can tell clients apart. Only the team sees this setting.</p>
        </div>
      </div>
      <div className="app-colors" role="radiogroup" aria-label="Client colour">
        {CLIENT_COLORS.map((c) => {
          const on = c.hex.toUpperCase() === (color ?? "").toUpperCase();
          return (
            <button key={c.hex} type="button" role="radio" aria-checked={on} className="app-color" style={{ background: c.hex }} title={c.name} aria-label={c.name} disabled={pending} onClick={() => pick(c.hex)}>
              {on && <Icon name="check" size={16} />}
            </button>
          );
        })}
        <label className={`app-color app-color-custom${color && !inPalette ? " on" : ""}`} title="Custom colour" style={color && !inPalette ? { background: color } : undefined}>
          <span className="sr-only">Custom colour</span>
          <input type="color" value={isHex(custom) ? custom : "#18181B"} onChange={(e) => setCustom(e.target.value)} onBlur={() => pick(custom)} />
          {color && !inPalette ? <Icon name="check" size={16} /> : <Icon name="plus" size={16} />}
        </label>
      </div>
    </section>
  );
}
