"use client";

import { PerpsSection } from "@/features/trade";

// Perps uses the same AppShell as Spot: the shared sidebar, topbar and mobile
// tab bar stay mounted across the trading screens. The route-specific work is
// only the perpetuals desk itself.
export default function PerpsPage() {
  return <PerpsSection heading={false} />;
}
