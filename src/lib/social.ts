import "server-only";
import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { ConversationDetail, ConversationSummary, Interest, ListingSummary, Ongoing, Profile, ProfileImage } from "./shared";
import { createClient, getUser } from "./supabase";

async function read<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  // Ett avstängt konto ska få se beslutet och kunna överklaga, inte en felsida.
  if (error?.message === "suspended") {
    const { suspension } = await getUnread();
    redirect(suspension ? `/beslut/${suspension}` : "/kontakt");
  }
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}
const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);

// Konton från Google, Apple och liknande saknar intyg om ålder tills man gjort klart det sista steget.
export const isComplete = cache(async () => Boolean((await read<{ age_confirmed: boolean } | null>("my_account"))?.age_confirmed));
export async function ensureComplete(user: User | null, path: string) {
  // Uppgiften i kontot sparar en fråga. Databasen avgör alltid vad man faktiskt får göra.
  if (user && user.user_metadata.age_confirmed !== "true" && !(await isComplete())) redirect(`/slutfor?till=${encodeURIComponent(path)}`);
}

export async function requireUser(path: string, { complete = true } = {}) {
  const user = await getUser();
  if (!user) redirect(`/logga-in?till=${encodeURIComponent(path)}`);
  if (complete) await ensureComplete(user, path);
  return user;
}

export const getConversations = cache(() => read<ConversationSummary[]>("my_conversations"));
export const getConversation = (id: string) => (isId(id) ? read<ConversationDetail | null>("get_conversation", { p_id: id }) : null);
export const getMyInterests = () => read<Interest[]>("my_interests");
export const getMyOngoing = () => read<Interest[]>("my_ongoing");
export const getInterest = (id: string) => (isId(id) ? read<Interest | null>("get_interest", { p_interest: id }) : null);
export const getInterestCounts = () => read<Record<string, number>>("my_interest_counts");
export const getProfile = cache(async (id: string) => (isId(id) ? read<Profile | null>("get_profile", { p_id: id }) : null));

export async function getListingInterests(id: string): Promise<Interest[] | null> {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listing_interests", { p_listing: id });
  if (error?.message === "not_found") return null;
  if (error) throw new Error(`listing_interests: ${error.message}`);
  return data;
}

const nothing = { messages: 0, notifications: 0, suspended: false as boolean | null, suspension: null as string | null, staff: false };
export const getUnread = cache(async (): Promise<typeof nothing> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("unread_counts");
  return (data ?? nothing) as typeof nothing;
});
export async function getFavoriteIds(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("favorites").select("listing_id").limit(1000);
  return ((data ?? []) as { listing_id: string }[]).map((f) => f.listing_id);
}
export type Decision = {
  id: string; target_type: string; target_id: string; heading: string | null; action: string; reason: string; created_at: string;
  appeal: string | null; appeal_answer: string | null; appeal_granted: boolean | null;
};
export const getDecisions = cache(() => read<Decision[]>("my_decisions"));
export const getFavorites = () => read<{ listings: ListingSummary[]; ongoing: Ongoing[]; ended: string[] }>("my_favorites");
export const getProfileListings = (id: string) => read<ListingSummary[]>("profile_listings", { p_id: id });

export async function getOwnImages(user: string): Promise<ProfileImage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profile_images").select("id,kind,upload_path,caption,review_state").eq("user_id", user).order("created_at");
  if (error) throw new Error(`Profilbilder: ${error.message}`);
  return data as ProfileImage[];
}