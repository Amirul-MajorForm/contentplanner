/** All dates are shown in Singapore time, formatted like "Thu 4 Dec". */
export const TZ = "Asia/Singapore";
const SGT_OFFSET_MS = 8 * 3600 * 1000; // Singapore has no DST.

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short" });
const monthFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, month: "long" });

type D = Date | string | null | undefined;
const toDate = (d: D) => (d == null ? null : typeof d === "string" ? new Date(d) : d);

/** "Thu 4 Dec" */
export function fmtDay(d: D) {
  const x = toDate(d);
  if (!x) return "—";
  const parts = Object.fromEntries(dayFmt.formatToParts(x).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day} ${parts.month}`;
}

export function monthName(d: Date = new Date()) {
  return monthFmt.format(d);
}

/** Days since the Unix epoch, counted in Singapore. */
function sgtDayNumber(d: Date) {
  return Math.floor((d.getTime() + SGT_OFFSET_MS) / 86400000);
}

export function isTodaySgt(d: D) {
  const x = toDate(d);
  return !!x && sgtDayNumber(x) === sgtDayNumber(new Date());
}

export function daysFromToday(d: D) {
  const x = toDate(d);
  if (!x) return null;
  return sgtDayNumber(x) - sgtDayNumber(new Date());
}

/** "20m", "2h", "Yesterday", "Mon", "2 weeks ago", "Thu 4 Dec" */
export function fmtAge(d: D) {
  const x = toDate(d);
  if (!x) return "—";
  const mins = Math.floor((Date.now() - x.getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const days = -(daysFromToday(x) ?? 0);
  if (days === 0) return `${Math.floor(mins / 60)}h ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return weekdayFmt.format(x);
  if (days < 28) return `${Math.floor(days / 7)} week${days < 14 ? "" : "s"} ago`;
  return fmtDay(x);
}

/** yyyy-mm-dd in Singapore, for <input type="date">. */
export function toDateInput(d: D) {
  const x = toDate(d);
  if (!x) return "";
  return new Date(x.getTime() + SGT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Parse yyyy-mm-dd as midday Singapore time (keeps the day stable in any zone). */
export function fromDateInput(s: string | null | undefined) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12 - 8, 0, 0));
}

const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const yearFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric" });

/** "Mon 7 Dec 2026, 3:42 pm" style stamp; the year only when it isn't this year. */
export function fmtStamp(d: D) {
  const x = toDate(d);
  if (!x) return "—";
  const year = yearFmt.format(x);
  const day = fmtDay(x) + (year !== yearFmt.format(new Date()) ? ` ${year}` : "");
  return `${day}, ${timeFmt.format(x).replace(/\s?(am|pm)$/i, (m) => " " + m.trim().toLowerCase())}`;
}

const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", hourCycle: "h23" });

/** "Good morning" / "Good afternoon" / "Good evening", in Singapore time. */
export function greeting(d: Date = new Date()) {
  const h = Number(hourFmt.format(d));
  return h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 18 ? "Good afternoon" : "Good evening";
}
