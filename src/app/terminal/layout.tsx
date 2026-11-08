import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { isUnlockedPage, pinConfigured } from "@/lib/terminal/auth";
import { Gate } from "./_components/Gate";
import { Shell } from "./_components/Shell";
import "./terminal.css";

// Z Terminal: Aimaan's private control room for the agency's automations, at zaid.agency/terminal.
// Every page under /terminal goes through this layout, so the PIN check lives here once.
// Full documentation: terminal/README.md in the repo root.

const mono = localFont({ src: "../fonts/GeistMonoVF.woff", variable: "--zt-mono", weight: "100 900" });

export const metadata: Metadata = {
  title: "Z Terminal",
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = { themeColor: "#0a0a0b" };

export default async function TerminalLayout({ children }: { children: React.ReactNode }) {
  const unlocked = await isUnlockedPage();
  return (
    <div className={`zt ${mono.variable}`}>
      {unlocked ? <Shell>{children}</Shell> : <Gate configured={pinConfigured()} />}
    </div>
  );
}
