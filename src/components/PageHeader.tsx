"use client";

import { Icon } from "./Icon";
import { useShell } from "./Shell";

export function PageHeader({ title, sub, action }: { title: string; sub: string; action?: React.ReactNode }) {
  const { openDrawer } = useShell();
  return (
    <header className="header">
      <div className="header-row">
        <button type="button" className="icon-btn alt only-mobile" onClick={openDrawer} aria-label="Open menu">
          <Icon name="menu" size={20} />
        </button>
        <div className="header-title">
          <h1>{title}</h1>
          <div className="sub">{sub}</div>
        </div>
        {action}
      </div>
    </header>
  );
}
