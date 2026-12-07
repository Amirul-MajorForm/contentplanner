"use client";

import { greeting } from "@/lib/dates";
import { useShell } from "./Shell";

/** "Good morning, Amirul". Server and browser both use Singapore time, so they agree. */
export function Greeting() {
  const { user } = useShell();
  const first = user.name.trim().split(/\s+/)[0];
  return <span suppressHydrationWarning>{greeting()}{first ? `, ${first}` : ""}</span>;
}
