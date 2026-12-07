"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Sheet } from "./Sheet";
import { useToast } from "./Toast";
import { createClient } from "@/app/client-actions";

export function AddClientSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await createClient(name);
      if (!r.ok) return toast(r.error, "error");
      toast(`${name.trim()} added`);
      onClose();
      router.push(`/c/${r.data!.id}`);
      router.refresh();
    });
  };

  return (
    <Sheet
      title="Add client"
      onClose={onClose}
      footer={
        <button type="submit" form="client-form" className="btn btn-primary btn-block" disabled={pending || !name.trim()}>
          {pending ? "Adding…" : "Add client"}
        </button>
      }
    >
      <form id="client-form" onSubmit={submit} style={{ display: "contents" }}>
        <div className="field">
          <label className="label" htmlFor="client-name">
            Client name
          </label>
          <input
            id="client-name"
            className="input"
            autoFocus
            required
            maxLength={80}
            placeholder="e.g. Little Farms"
            value={name}
            onChange={(e) => setName(e.target.value)}
            enterKeyHint="done"
          />
        </div>
      </form>
    </Sheet>
  );
}
