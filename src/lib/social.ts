import "server-only";

/** Most an export may take up in a prompt, in characters (about 40k tokens). */
const BUDGET = 160_000;
const DROP_KEY = /^(.*_)?(url|urls|src|href|thumbnail|thumbnails|image|images|display_url|video_url|profile_pic.*|avatar.*|cover.*|hash|signature|cursor|token|etag|blob|base64|embed.*)$/i;

/** Strip media links and noise from a MajorSignal export, then trim it to fit a prompt. */
export function compactExport(data: unknown): string {
  for (const [maxArr, maxStr] of [
    [200, 1200],
    [80, 600],
    [40, 300],
    [20, 160],
  ] as const) {
    const text = JSON.stringify(prune(data, maxArr, maxStr, 0));
    if (text.length <= BUDGET) return text;
  }
  return JSON.stringify(prune(data, 12, 120, 0)).slice(0, BUDGET) + " …(cut to fit)";
}

function prune(v: unknown, maxArr: number, maxStr: number, depth: number): unknown {
  if (v == null || v === "") return undefined;
  if (typeof v === "string") {
    if (/^data:|^https?:\/\/\S+$/.test(v)) return undefined;
    return v.length > maxStr ? v.slice(0, maxStr) + "…" : v;
  }
  if (typeof v !== "object") return v;
  if (depth > 12) return undefined;
  if (Array.isArray(v)) {
    const items = v.slice(0, maxArr).map((x) => prune(x, maxArr, maxStr, depth + 1)).filter((x) => x !== undefined);
    if (v.length > maxArr) items.push(`…and ${v.length - maxArr} more`);
    return items.length ? items : undefined;
  }
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (DROP_KEY.test(k)) continue;
    const p = prune(x, maxArr, maxStr, depth + 1);
    if (p !== undefined) out[k] = p;
  }
  return Object.keys(out).length ? out : undefined;
}

const HANDLE_KEY = /^(username|user_name|handle|owner_?username|unique_?id|account(_?name)?|profile(_?name)?)$/i;

/** Best guess at which account and platform an export covers. */
export function detectAccount(data: unknown): { handle: string | null; platform: "instagram" | "tiktok" | null } {
  let handle: string | null = null;
  let platform: "instagram" | "tiktok" | null = null;
  const queue: [unknown, number][] = [[data, 0]];
  while (queue.length && (!handle || !platform)) {
    const [v, d] = queue.shift()!;
    if (!v || typeof v !== "object" || d > 3) continue;
    for (const [k, x] of Object.entries(v)) {
      if (!handle && typeof x === "string" && HANDLE_KEY.test(k) && /^@?[\w.]{2,40}$/.test(x)) handle = x.replace(/^@/, "");
      if (!platform && typeof x === "string" && /platform|network|source|channel/i.test(k)) {
        if (/tik ?tok/i.test(x)) platform = "tiktok";
        else if (/insta/i.test(x)) platform = "instagram";
      }
      if (x && typeof x === "object") queue.push([Array.isArray(x) ? x[0] : x, d + 1]);
    }
  }
  return { handle, platform };
}
