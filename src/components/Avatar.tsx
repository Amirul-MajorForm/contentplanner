import { avatarColor, initials, isAvatarIcon, type AvatarUser } from "@/lib/avatar";

export function Avatar({ user, size }: { user: AvatarUser; size?: number }) {
  const icon = isAvatarIcon(user.avatarIcon) ? user.avatarIcon : null;
  return (
    <span
      className={`avatar${icon ? " emoji" : ""}`}
      aria-hidden="true"
      style={{ background: avatarColor(user), ...(size ? { width: size, height: size, fontSize: Math.round(size * (icon ? 0.55 : 0.4)) } : {}) }}
    >
      {icon ?? initials(user.name)}
    </span>
  );
}
