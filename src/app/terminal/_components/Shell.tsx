"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiLock } from "react-icons/fi";
import { MODULES } from "@/lib/terminal/modules";
import { ToastProvider, api } from "./ui";

// Top bar + page frame for every unlocked terminal page. Nav items come from the module registry.

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/terminal";
  const nav = [{ href: "/terminal", name: "Overview" }, ...MODULES.map((m) => ({ href: m.href, name: m.name }))];
  const current = (href: string) => (href === "/terminal" ? path === "/terminal" : path.startsWith(href));

  const lock = async () => {
    await api("lock", { method: "POST" }).catch(() => {});
    window.location.href = "/terminal";
  };

  return (
    <ToastProvider>
      <header className="zt-topbar">
        <Link href="/terminal" className="zt-brand" aria-label="Z Terminal overview">
          <span className="zt-zmark" aria-hidden>
            Z
          </span>
          <span className="zt-wordmark">Terminal</span>
        </Link>
        <nav className="zt-nav" aria-label="Terminal">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={current(n.href) ? "page" : undefined}>
              {n.name}
            </Link>
          ))}
        </nav>
        <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost zt-lock" onClick={lock} title="Lock this device">
          <FiLock aria-hidden />
          <span>Lock</span>
        </button>
      </header>
      <nav className="zt-subnav" aria-label="Terminal sections">
        {nav.map((n) => (
          <Link key={n.href} href={n.href} aria-current={current(n.href) ? "page" : undefined}>
            {n.name}
          </Link>
        ))}
      </nav>
      {children}
    </ToastProvider>
  );
}
