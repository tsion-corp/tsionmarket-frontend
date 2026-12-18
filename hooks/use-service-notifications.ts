"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthSession } from "@/hooks/use-auth-session";
import { apiFetch } from "@/lib/api";
import { resolveAuthTokens } from "@/lib/auth-token";
import { NOTIFICATION_INBOX_KEY, SERVICE_NOTIFICATIONS_KEY } from "@/lib/notifications/keys";
import { SERVICE_NOTIFICATION_ROUTES } from "@/lib/notifications/routes";
import { isNotificationFrame, notificationSocketUrl } from "@/lib/notifications/stream";
import type { ServiceInboxPage, ServiceNotification } from "@/lib/notifications/types";

// The second inbox: the notification service, which the vault and the other
// services publish into over the broker. "You won" lands here, not in the
// user-management store the bell has always read.
//
// Kept as its own hook rather than folded into useNotificationInbox: two
// services, two shapes, two read states. Marking a row read here cannot mark
// one read there, and pretending otherwise would lose a badge.
//
// The zod parsers are imported on response rather than statically, the same
// rule use-notification-inbox follows: the bell is in the first-load payload
// of every route, and pulling zod into it broke the budget once already.
async function parsers(): Promise<typeof import("@/lib/notifications/schema")> {
  return import("@/lib/notifications/schema");
}

const PAGE_LIMIT = 50;
const JSON_HEADERS = { "Content-Type": "application/json" } as const;
const PING_MS = 25_000;
const RECONNECT_BASE_MS = 2_000;
const RECONNECT_MAX_MS = 30_000;

const EMPTY: ServiceNotification[] = [];

/** The cache key for one account's service inbox. Exported so tests can address it. */
export function serviceNotificationsKey(userId: string | null) {
  return [SERVICE_NOTIFICATIONS_KEY, userId] as const;
}

async function readPage(): Promise<ServiceInboxPage> {
  const query = new URLSearchParams({ limit: String(PAGE_LIMIT) });
  const res = await apiFetch(
    `${SERVICE_NOTIFICATION_ROUTES.inbox}?${query.toString()}`,
    {},
    { requireAuth: true }
  );
  if (!res.ok) throw new Error(`Could not read your notifications (${res.status})`);
  const body = (await res.json()) as { data?: unknown };
  const { serviceInboxPageSchema } = await parsers();
  return serviceInboxPageSchema.parse(body?.data ?? body);
}

export interface ServiceNotifications {
  items: ServiceNotification[];
  unreadCount: number;
  isLoading: boolean;
  error: unknown;
  markRead(id: string): Promise<void>;
  markAllRead(): Promise<void>;
  refetch(): void;
}

export function useServiceNotifications(): ServiceNotifications {
  const { userId } = useAuthSession();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => serviceNotificationsKey(userId), [userId]);

  // Enabled on sign-in rather than when the bell opens. The read is also what
  // links this wallet to this person on the service side, and a wallet it has
  // never heard from has its notifications DROPPED rather than stored. Waiting
  // for somebody to open the bell would mean the first win is the one lost.
  const query = useQuery({
    queryKey,
    enabled: userId !== null,
    queryFn: readPage,
    staleTime: 30 * 1000,
  });

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey });
  }, [queryClient, queryKey]);

  // Both stores are refetched on a realtime signal: the notification service
  // publishes durable wins as `notification`, and user-management publishes
  // broadcasts as `notificationCreated`. Either way the bell should update
  // without waiting for the next focus or tab reload.
  const invalidateBoth = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: [NOTIFICATION_INBOX_KEY] });
  }, [queryClient, queryKey]);

  // A push from either service is only a signal that the durable inbox has a
  // new row. The worker posts this after showing the notification; refetching
  // is what puts it in the bell.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const worker = navigator.serviceWorker;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (!data || data.type !== "notification") return;
      invalidateBoth();
    };
    worker.addEventListener("message", onMessage);
    return () => worker.removeEventListener("message", onMessage);
  }, [invalidateBoth]);

  // The notification service's ephemeral and durable events travel over the
  // ws-gateway to the person's own topic; the notification service also keeps
  // a shared feed topic. One socket, authenticated with the current access
  // token, turns those frames into a refetch of both inboxes. A reconnect
  // backoff mirrors the other gateway clients, and the inbox queries remain
  // the source of truth if the socket stays down.
  useEffect(() => {
    if (!userId || typeof WebSocket === "undefined") return;

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempts = 0;
    let everConnected = false;

    const stopTimers = () => {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = null;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
    };

    const connect = async () => {
      if (disposed) return;
      let accessToken: string | null = null;
      try {
        ({ accessToken } = await resolveAuthTokens());
      } catch {
        accessToken = null;
      }
      if (disposed || !accessToken) return;

      const url = notificationSocketUrl(
        process.env.NEXT_PUBLIC_WS_GATEWAY_URL ?? process.env.NEXT_PUBLIC_VAULT_WS_URL,
        accessToken
      );
      if (!url) return;

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      socket = ws;

      ws.onopen = () => {
        if (socket !== ws) return;
        attempts = 0;
        ws.send(
          JSON.stringify({
            type: "subscribe",
            topics: [`user:${userId}`, "notification:feed"],
          })
        );
        pingTimer = setInterval(() => {
          if (socket === ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, PING_MS);
        // A reconnect may have missed frames while offline; the first connect
        // already has the initial query in flight.
        if (everConnected) invalidateBoth();
        everConnected = true;
      };

      ws.onmessage = (event) => {
        if (socket !== ws) return;
        if (isNotificationFrame(event.data)) invalidateBoth();
      };

      ws.onclose = () => {
        if (socket !== ws) return;
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = null;
        socket = null;
        if (disposed) return;
        const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempts);
        attempts += 1;
        reconnectTimer = setTimeout(() => {
          void connect();
        }, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    void connect();

    return () => {
      disposed = true;
      stopTimers();
      const ws = socket;
      socket = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
      }
    };
  }, [invalidateBoth, userId]);

  const markRead = useCallback(
    async (id: string) => {
      const res = await apiFetch(
        SERVICE_NOTIFICATION_ROUTES.read(id),
        { method: "POST", headers: JSON_HEADERS },
        { requireAuth: true }
      );
      if (!res.ok) throw new Error(`Could not mark that read (${res.status})`);
      invalidate();
    },
    [invalidate]
  );

  const markAllRead = useCallback(async () => {
    const res = await apiFetch(
      SERVICE_NOTIFICATION_ROUTES.readAll,
      { method: "POST", headers: JSON_HEADERS },
      { requireAuth: true }
    );
    if (!res.ok) throw new Error(`Could not mark those read (${res.status})`);
    invalidate();
  }, [invalidate]);

  return {
    items: query.data?.items ?? EMPTY,
    unreadCount: query.data?.unread ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    markRead,
    markAllRead,
    refetch: invalidate,
  };
}
