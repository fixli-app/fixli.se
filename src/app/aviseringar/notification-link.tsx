"use client";

import Link from "next/link";
import { readNotification } from "@/app/meddelanden/actions";

export function NotificationLink({ id, unread, ...props }: { id: string; unread: boolean } & React.ComponentProps<typeof Link>) {
  return <Link {...props} onClick={() => unread && void readNotification(id)} />;
}