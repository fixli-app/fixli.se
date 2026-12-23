import type { Metadata } from "next";
import { getCategories } from "@/lib/listings";
import { requireUser } from "@/lib/social";
import { createClient } from "@/lib/supabase";
import { notFound } from "next/navigation";
import type { Watch } from "@/lib/shared";
import { WatchForm } from "../watch-form";

export const metadata: Metadata = { title: "Ändra bevakning", robots: { index: false } };

export default async function EditWatch({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/bevakningar/${id}`);
  const supabase = await createClient();
  const [categories, { data }, { data: settings }] = await Promise.all([getCategories(), supabase.rpc("my_watches"), supabase.from("notification_settings").select("push_enabled").eq("user_id", user.id).single()]);
  const watch = (data as Watch[] | null)?.find((w) => w.id === id);
  if (!watch) notFound();
  return <div className="wrap max-w-4xl pt-8 lg:pt-12"><h1 className="mb-8 text-3xl font-extrabold sm:text-4xl">Ändra bevakning</h1><WatchForm initial={watch} categories={categories} pushOn={Boolean(settings?.push_enabled)} /></div>;
}