import "server-only";
import { cache } from "react";
import { requireStaff } from "@/lib/staff";
import { createClient } from "@/lib/supabase";

export type ContentType = "listing" | "image" | "profile" | "message" | "interest" | "review";
export type Target = { heading: string; body: string | null; user_id: string | null; state: string; link?: string | null; path?: string | null; images?: string[]; guest?: boolean };
export type Queue = {
  content: { type: ContentType; id: string; heading: string; body: string | null; user_id: string | null; created_at: string; path: string | null; locked: string | null }[];
  reports: {
    type: ContentType; target_id: string; created_at: string; target: Target | null; locked: string | null; user_name: string | null;
    reports: { id: string; reason: string; details: string; created_at: string; by: string | null; by_id: string | null }[];
  }[];
  appeals: {
    id: string; type: ContentType; target_id: string; action: string; reason: string; appeal: string; appealed_at: string; created_at: string;
    display_name: string | null; user_id: string | null; target: Target | null; locked: string | null; decided_by: string | null;
  }[];
};
export type Overview = Record<"users" | "users_week" | "active_listings" | "listings_week" | "completed" | "ended" | "blocked_texts_week" | "emails_waiting", number> & {
  hours_to_reply: number | null;
  per_day: { day: string; listings: number }[];
};
export type AdminUser = {
  id: string; display_name: string; email: string | null; status: string; created_at: string; confirmed: boolean;
  listings: number; reports: number; blocked: number; decisions: number; roles: string[]; locked: string | null; suspended_reason: string | null;
};
export type StaffMember = {
  id: string; display_name: string; email: string; role: "admin" | "moderator"; since: string; status: string; decisions: number; overturned: number; latest: string | null;
};
export type LogRow = {
  id: number; action: string; target: string; created_at: string; actor_id: string | null; actor: string | null; user_name: string | null; undo: boolean | null;
  data: { type?: ContentType; target_id?: string; heading?: string; body?: string; reason?: string; details?: string; appeal?: string; user_id?: string; user_name?: string; role?: string } & Record<string, unknown>;
};

async function read<T>(name: string, args = {}): Promise<T> {
  await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}
export const getQueue = cache(() => read<Queue>("admin_queue"));
export const getOverview = () => read<Overview>("admin_overview");
export const getUsers = (q: string) => read<AdminUser[]>("admin_users", { p_q: q || null });
export type MailState = Record<"day" | "month" | "per_day" | "per_month" | "left" | "waiting" | "given_up", number> & {
  last_call: string | null; last_account: string | null; errors: { error: string; n: number }[];
};
export type Alerts = {
  last_ok: string | null; down_since: string | null; last_error: string | null; ready: boolean; email: string;
  crashes: { source: "server" | "browser"; place: string; message: string; n: number; last_at: string }[];
};
export const getAlerts = () => read<Alerts>("admin_alerts");
export const getMail = () => read<MailState>("admin_mail");
export const getStaff = () => read<StaffMember[]>("admin_staff");
export const getLog = (actor: string | null, all: boolean) => read<LogRow[]>("admin_log", { p_actor: actor, p_all: all });

export const typeNames: Record<ContentType, string> = {
  listing: "Annons", image: "Bild", profile: "Profil", message: "Meddelande", interest: "Svar på annons", review: "Omdöme",
};
export const reasonNames: Record<string, string> = {
  fraud: "Bedrägeri", harassment: "Hot eller trakasserier", sex: "Sexuellt innehåll", drugs: "Droger", violence: "Våld",
  license: "Saknar behörighet", illegal: "Annat olagligt", spam: "Reklam eller spam", other: "Något annat",
};
