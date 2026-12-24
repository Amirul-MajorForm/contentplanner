"use client";

import { useTransition } from "react";
import { deleteEdit } from "@/app/edit-actions";
import { Sheet } from "../Sheet";
import { useToast } from "../Toast";

/** Asks before deleting a video, since its versions, comments and uploaded files go for good. */
export function DeleteEditSheet({
  edit,
  onClose,
  onDeleted,
}: {
  edit: { id: string; title: string; versions: number };
  onClose: () => void;
  onDeleted: () => void;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const r = await deleteEdit(edit.id);
      if (!r.ok) return toast(r.error ?? "Couldn't delete the edit", "error");
      toast("Edit deleted");
      onDeleted();
    });
  const v = edit.versions === 1 ? "its video" : `all ${edit.versions} versions`;

  return (
    <Sheet
      title="Delete this edit?"
      center
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, width: "100%" }}>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-delete" style={{ flex: 1 }} onClick={run} disabled={pending} autoFocus>
            {pending ? "Deleting…" : "Delete edit"}
          </button>
        </div>
      }
    >
      <p style={{ margin: 0, lineHeight: 1.5 }}>
        <b>{edit.title}</b> will be deleted with {v}, every comment and drawing on it, and the uploaded files.
      </p>
      <p className="note" style={{ margin: "10px 0 0" }}>
        This can&apos;t be undone. The idea it belongs to stays.
      </p>
    </Sheet>
  );
}
