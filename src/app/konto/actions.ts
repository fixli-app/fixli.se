"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { explain, failure } from "@/lib/errors";
import { imageFiles, publishImage, readImage, removeFiles } from "@/lib/images";
import type { ActionResult } from "@/lib/shared";
import { createClient, createServiceClient, getUser } from "@/lib/supabase";

const no = (error: string) => ({ ok: false, error }) as const;

export async function uploadProfileImage(kind: "avatar" | "portfolio", caption: string, form: FormData): Promise<ActionResult<{ review: boolean }>> {
  const user = await getUser();
  if (!user) return no(explain("not_signed_in"));
  if (kind !== "avatar" && kind !== "portfolio") return no(explain("not_found"));
  const image = await readImage(form, kind === "avatar");
  if (!image) return no("Bilden gick inte att läsa. Välj en annan.");
  const supabase = await createClient();
  if (kind === "avatar") {
    // Ett tidigare försök som inte godkänts ersätts av det nya.
    const { data: old } = await supabase.from("profile_images").select("id,upload_path").eq("user_id", user.id).eq("kind", "avatar").neq("review_state", "clear");
    for (const image of (old ?? []) as { id: string; upload_path: string }[]) {
      await supabase.from("profile_images").delete().eq("id", image.id);
      await removeFiles([image.upload_path]);
    }
  }
  const base = `${user.id}/${crypto.randomUUID()}`;
  const [large, small] = imageFiles(base);
  for (const [name, data] of [[large, image.large], [small, image.small]] as const) {
    const { error } = await supabase.storage.from("uploads").upload(name, data, { contentType: "image/webp" });
    if (error) return no("Bilden gick inte att spara. Försök igen.");
  }
  const { data, error } = await supabase.rpc("add_profile_image", { p_kind: kind, p_upload_path: base, p_caption: caption.slice(0, 120) });
  if (error || !data.ok) {
    await removeFiles([base]);
    if (error?.message === "too_many_images") return no("Du kan ha högst tolv bilder.");
    return error ? failure(error) : no(explain(data.error));
  }
  const { data: trusted } = await createServiceClient().rpc("image_trusted", { p_user: user.id });
  if (trusted) await publishImage(data.id, base, "profile_images");
  revalidatePath("/", "layout");
  return { ok: true, review: !trusted };
}

export async function deleteProfileImage(id: string): Promise<ActionResult> {
  const user = await getUser();
  if (!user || !z.uuid().safeParse(id).success) return no(explain("not_found"));
  const supabase = await createClient();
  const { data } = await supabase.from("profile_images").select("upload_path").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!data) return no(explain("not_found"));
  const { error } = await supabase.from("profile_images").delete().eq("id", id);
  if (error) return failure(error);
  await removeFiles([data.upload_path]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setFavorite(listing: string, on: boolean): Promise<ActionResult> {
  const user = await getUser();
  if (!user || !z.uuid().safeParse(listing).success) return no(explain("not_signed_in"));
  const supabase = await createClient();
  const { error } = on
    ? await supabase.from("favorites").insert({ user_id: user.id, listing_id: listing })
    : await supabase.from("favorites").delete().eq("user_id", user.id).eq("listing_id", listing);
  // Redan sparad i en annan flik är inget fel.
  if (error && error.code !== "23505") return failure(error);
  return { ok: true };
}

export async function clearEndedFavorites(): Promise<void> {
  const user = await getUser();
  if (!user) return;
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_favorites");
  for (const id of ((data?.ended ?? []) as string[]).slice(0, 200)) {
    await supabase.from("favorites").delete().eq("user_id", user.id).eq("listing_id", id);
  }
  revalidatePath("/sparade");
}
