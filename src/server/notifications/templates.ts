import type { NotificationKind } from "@prisma/client";

/** Owner alert kinds: they exist only on the PUSH channel. */
export type OwnerPushKind = "OWNER_NEW_BOOKING" | "OWNER_BOOKING_CANCELLED";
/** Kinds sent to the customer (all by push since US23). */
export type CustomerNotificationKind = Exclude<NotificationKind, OwnerPushKind>;
