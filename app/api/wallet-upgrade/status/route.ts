import { auth } from "@clerk/nextjs/server";
import {
  forwardMigration,
  migrationServiceEnabled,
  notConfigured,
  unauthorized,
} from "@/lib/server/migration";
import { upstreamBlocked } from "@/lib/server/wallet-upgrade";

// Only the link service can confirm whether this Clerk account has been set up.
export async function GET() {
  const blocked = upstreamBlocked();
  if (blocked) return blocked;
  const { userId, getToken } = await auth();
  if (!userId) return unauthorized();
  if (!migrationServiceEnabled()) {
    return notConfigured();
  }
  const clerkToken = await getToken();
  if (!clerkToken) return unauthorized();
  return forwardMigration("/clerk/status", {
    method: "GET",
    headers: { authorization: `Bearer ${clerkToken}` },
  });
}
