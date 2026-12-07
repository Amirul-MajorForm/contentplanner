/** Profile looks: a colour and either initials or an emoji. Shared by server and client. */
export const AVATAR_COLORS = [
  "#E11D48", "#EA580C", "#D97706", "#65A30D", "#059669", "#0891B2",
  "#2563EB", "#4F46E5", "#7C3AED", "#C026D3", "#DB2777", "#475569",
] as const;

export const AVATAR_ICONS = [
  "😀", "😎", "🤓", "🥳", "🤠", "👻", "🦊", "🐼", "🐯", "🐸", "🐙", "🦄",
  "🐶", "🐱", "🌸", "🌵", "🍀", "🔥", "⚡", "🌈", "☕", "🍩", "🎬", "📸",
  "🎨", "🎧", "🚀", "⭐", "💎", "🎯",
] as const;

export type AvatarUser = { id: string; name: string; avatarColor?: string | null; avatarIcon?: string | null };

export function avatarColor(u: AvatarUser) {
  if (u.avatarColor && (AVATAR_COLORS as readonly string[]).includes(u.avatarColor)) return u.avatarColor;
  let h = 0;
  for (const ch of u.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export const isAvatarIcon = (s: string | null | undefined): s is string =>
  !!s && (AVATAR_ICONS as readonly string[]).includes(s);
