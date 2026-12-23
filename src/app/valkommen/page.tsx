import type { Metadata } from "next";
import { getOwnImages, requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { Welcome } from "./welcome";

export const metadata: Metadata = { title: "Välkommen", robots: { index: false } };

export default async function WelcomePage() {
  const user = await requireUser("/valkommen");
  const supabase = await createClient();
  const [{ data }, images] = await Promise.all([supabase.from("profiles").select("display_name,city").eq("id", user.id).single(), getOwnImages(user.id)]);
  return <Welcome name={data?.display_name ?? ""} city={data?.city ?? ""} images={images} />;
}