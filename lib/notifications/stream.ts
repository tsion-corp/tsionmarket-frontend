// The notification realtime contract with the ws-gateway.
//
// The gateway accepts the access token as a query parameter because a browser
// cannot set headers on a WebSocket upgrade, and the frame types below are the
// two the platform publishes onto a user's topic: the notification service's
// "notification" and user-management's "notificationCreated".

const DEFAULT_WS_BASE = "wss://ws.tsionark.com";

export function notificationSocketUrl(
  baseUrl: string | null | undefined,
  accessToken: string | null | undefined
): string | null {
  const token = accessToken?.trim();
  if (!token) return null;
  const raw = (baseUrl ?? "").trim() || DEFAULT_WS_BASE;
  let normalized = raw.replace(/\/+$/, "");
  if (/^https:\/\//i.test(normalized)) normalized = `wss://${normalized.slice(8)}`;
  else if (/^http:\/\//i.test(normalized)) normalized = `ws://${normalized.slice(7)}`;
  else if (!/^wss?:\/\//i.test(normalized)) normalized = `wss://${normalized}`;
  try {
    const url = new URL(normalized);
    if (url.protocol !== "wss:" && url.protocol !== "ws:") return null;
    if (!url.host) return null;
    url.searchParams.set("token", token);
    return url.toString();
  } catch {
    return null;
  }
}

export function isNotificationFrame(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  try {
    const frame = JSON.parse(raw) as { type?: unknown };
    return frame.type === "notification" || frame.type === "notificationCreated";
  } catch {
    return false;
  }
}
