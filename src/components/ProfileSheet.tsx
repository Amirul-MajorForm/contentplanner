"use client";

import { useState } from "react";
import { updateProfile } from "@/app/profile-actions";
import { AVATAR_COLORS, AVATAR_ICONS, avatarColor } from "@/lib/avatar";
import { Avatar } from "./Avatar";
import { Sheet } from "./Sheet";
import { useRun } from "./strategy/common";
import type { ShellUser } from "./Shell";

export function ProfileSheet({ user, onClose }: { user: ShellUser; onClose: () => void }) {
  const [name, setName] = useState(user.name);
  const [color, setColor] = useState<string>(avatarColor(user));
  const [icon, setIcon] = useState<string | null>(user.avatarIcon ?? null);
  const save = useRun();
  const preview = { id: user.id, name: name || user.name, avatarColor: color, avatarIcon: icon };
  return (
    <Sheet
      title="Your profile"
      onClose={onClose}
      center
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.pending || !name.trim()}
            onClick={() =>
              save.run(
                () => updateProfile({ name, avatarColor: color as (typeof AVATAR_COLORS)[number], avatarIcon: icon as (typeof AVATAR_ICONS)[number] | null }),
                onClose,
                "Profile saved",
              )
            }
          >
            Save
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="profile-preview">
          <Avatar user={preview} size={64} />
          <div>
            <strong>{preview.name}</strong>
            <div className="note">{user.email}</div>
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="profile-name">Name</label>
          <input id="profile-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </div>
        <fieldset className="field">
          <legend className="label">Colour</legend>
          <div className="swatches">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="swatch"
                style={{ background: c }}
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend className="label">Icon</legend>
          <div className="icon-grid">
            <button type="button" className="icon-pick initials" aria-pressed={icon === null} onClick={() => setIcon(null)} title="Use your initials">
              Aa
            </button>
            {AVATAR_ICONS.map((i) => (
              <button key={i} type="button" className="icon-pick" aria-pressed={icon === i} onClick={() => setIcon(i)}>
                {i}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </Sheet>
  );
}
