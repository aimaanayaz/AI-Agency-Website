"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiLock } from "react-icons/fi";
import { MODULES } from "@/lib/terminal/modules";
import { ToastProvider, api } from "./ui";

// Top bar + page frame for every unlocked terminal page. Nav items come from the module registry.

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/terminal";
  // Short labels keep the bar on one line, even on phones.
  const nav = [{ href: "/terminal", short: "Overview" }, ...MODULES.map((m) => ({ href: m.href, short: m.name.replace(" Engine", "") }))];
  const current = (href: string) => (href === "/terminal" ? path === "/terminal" : path.startsWith(href));

  const lock = async () => {
    await api("lock", { method: "POST" }).catch(() => {});
    window.location.href = "/terminal";
  };

  return (
    <ToastProvider>
      <header className="zt-topbar">
        <div className="zt-topbar-inner">
          <Link href="/terminal" className="zt-brand" aria-label="Z Terminal overview">
            <span className="zt-zmark" aria-hidden>
              Z
            </span>
            <span className="zt-wordmark">Terminal</span>
          </Link>
          <nav className="zt-nav" aria-label="Terminal">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={current(n.href) ? "page" : undefined}>
                {n.short}
              </Link>
            ))}
          </nav>
          <button type="button" className="zt-btn zt-btn-sm zt-btn-ghost zt-lock" onClick={lock} title="Lock this device">
            <FiLock aria-hidden />
            <span>Lock</span>
          </button>
        </div>
      </header>
      {children}
    </ToastProvider>
  );
}
