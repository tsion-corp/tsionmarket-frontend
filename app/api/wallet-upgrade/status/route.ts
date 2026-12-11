import type { NextRequest } from "next/server";
import {
  forwardMigration,
  migrationServiceEnabled,
  notConfigured,
  unauthorized,
} from "@/lib/server/migration";
import { upstreamBlocked } from "@/lib/server/wallet-upgrade";
import { resolveClerkUpgradeSession } from "@/lib/server/clerk-session";

// Only the link service can confirm whether this Clerk account has been set up.
export async function GET(req: NextRequest) {
  const blocked = upstreamBlocked();
  if (blocked) return blocked;
  const clerkSession = await resolveClerkUpgradeSession(req);
  if (!clerkSession) return unauthorized();
  if (!migrationServiceEnabled()) {
    return notConfigured();
  }
  const clerkToken = clerkSession.token;
  return forwardMigration("/clerk/status", {
    method: "GET",
    headers: { authorization: `Bearer ${clerkToken}` },
  });
}
