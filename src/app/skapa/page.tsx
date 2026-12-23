import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { mailReady } from "@/lib/email";
import { getCategories, type OwnListing } from "@/lib/listings";
import { ensureComplete, getProfile } from "@/lib/social";
import type { OwnImage } from "@/lib/shared";
import { createClient, getUser } from "@/lib/supabase";
import { ListingFormLoader } from "./form-loader";

export const metadata: Metadata = {
  title: "Skapa annons",
  description: "Berätta vad du behöver hjälp med eller vad du kan hjälpa till med. Det är gratis.",
};

export default async function CreatePage({ searchParams }: PageProps<"/skapa">) {
  const { id, kopia, fraga, text } = await searchParams;
  const [categories, user] = await Promise.all([getCategories(), getUser()]);
  await ensureComplete(user, typeof text === "string" ? `/skapa?text=${encodeURIComponent(text.slice(0, 600))}` : "/skapa");
  let initial: OwnListing | null = null;
  let images: OwnImage[] = [];
  if (typeof id === "string") {
    if (!user) redirect(`/logga-in?till=${encodeURIComponent(`/skapa?id=${id}`)}`);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_my_listing", { p_id: id });
    if (error || !data) notFound();
    initial = data;
    const found = await supabase.from("listing_images").select("id,upload_path,alt,review_state").eq("listing_id", id).order("sort");
    images = (found.data ?? []) as OwnImage[];
  }
  // "Gör om" fyller i formuläret med en tidigare annons, men skapar en ny.
  if (typeof kopia === "string" && user) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("get_my_listing", { p_id: kopia });
    if (data) initial = { ...data, id: null, timing: data.timing === "date" ? "flexible" : data.timing, starts_on: null };
  }
  const asked = initial && !initial.id && typeof fraga === "string" ? await getProfile(fraga) : null;
  return (
    <div className="wrap pt-8 lg:pt-12">
      <ListingFormLoader key={initial?.id ?? "ny"} text={typeof text === "string" ? text.slice(0, 600) : ""} categories={categories} initial={initial} initialImages={images} asked={asked && { id: asked.id, name: asked.display_name }} userEmail={user?.email ?? null} guests={mailReady || Boolean(process.env.NEXT_PUBLIC_DEMO)} />
    </div>
  );
}