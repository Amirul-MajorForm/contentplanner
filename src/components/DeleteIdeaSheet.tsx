"use client";

import { useTransition } from "react";
import { deleteIdea } from "@/app/actions";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";

/** Asks before deleting, because a deleted idea can't be brought back (archive can). */
export function DeleteIdeaSheet({
  idea,
  onClose,
  onDeleted,
}: {
  idea: { id: string; title: string };
  onClose: () => void;
  onDeleted: () => void;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const r = await deleteIdea(idea.id);
      if (!r.ok) return toast(r.error ?? "Couldn't delete the idea", "error");
      toast("Idea deleted");
      onDeleted();
    });

  return (
    <Sheet
      title="Delete this idea?"
      center
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, width: "100%" }}>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-delete" style={{ flex: 1 }} onClick={run} disabled={pending} autoFocus>
            {pending ? "Deleting…" : "Delete idea"}
          </button>
        </div>
      }
    >
      <p style={{ margin: 0, lineHeight: 1.5 }}>
        <b>{idea.title}</b> will be deleted with its comments, votes and shot list. Any edits or carousels made from it are kept.
      </p>
      <p className="note" style={{ margin: "10px 0 0" }}>
        This can&apos;t be undone. To hide an idea without losing it, archive it instead.
      </p>
    </Sheet>
  );
}
