"use client";

import { usePathname } from "next/navigation";
import { SmoothScroll } from "@/components/SmoothScroll";
import { CustomCursor } from "@/components/ui/CustomCursor";
import { NoiseOverlay } from "@/components/ui/NoiseOverlay";

// The marketing site's feel (Lenis smooth scroll, noise grain, custom cursor) on every page except the
// private tools. Z Terminal (/terminal) is a work surface: native scrolling (so its drawers scroll),
// the normal cursor, no overlay.
const PLAIN_PREFIXES = ["/terminal"];

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "";
  if (PLAIN_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) return <>{children}</>;
  return (
    <SmoothScroll>
      <NoiseOverlay />
      <CustomCursor />
      {children}
    </SmoothScroll>
  );
}
