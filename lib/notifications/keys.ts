// Query cache keys shared by the two notification inbox hooks. Exported so a
// realtime frame can invalidate both stores without importing either hook.

export const NOTIFICATION_INBOX_KEY = "notification-inbox";
export const SERVICE_NOTIFICATIONS_KEY = "service-notifications";
