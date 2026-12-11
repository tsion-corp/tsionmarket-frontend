import type { NextRequest } from "next/server";
import {
  migrationServiceEnabled,
  forwardMigration,
  notConfigured,
  unauthorized,
} from "@/lib/server/migration";
import { upstreamBlocked } from "@/lib/server/wallet-upgrade";
import { resolveClerkUpgradeSession } from "@/lib/server/clerk-session";

// For a person who never had an account here: gives their new Clerk account a
// platform id. Deliberately separate from the link and never automatic, so
// someone migrating from the old account always arrives without one.
export async function POST(req: NextRequest) {
  const blocked = upstreamBlocked();
  if (blocked) return blocked;
  if (!migrationServiceEnabled()) return notConfigured();
  const clerkSession = await resolveClerkUpgradeSession(req);
  if (!clerkSession) return unauthorized();
  const clerkToken = clerkSession.token;
  return forwardMigration("/clerk/provision", {
    method: "POST",
    headers: { authorization: `Bearer ${clerkToken}` },
    body: "{}",
  });
}
