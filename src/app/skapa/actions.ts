"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { explain, failure } from "@/lib/errors";
import type { ActionResult } from "@/lib/shared";
import { listingSchema, type ListingPayload } from "@/lib/listing-schema";
import { imageFiles, publishImage, readImage } from "@/lib/images";
import { createClient, createServiceClient, getUser } from "@/lib/supabase";

export async function publishListing(
  payload: ListingPayload, id: string | null, publish: boolean,
): Promise<ActionResult<{ id: string; short_id: string; slug: string; review: boolean }> & { savedId?: string }> {
  const parsed = listingSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: "Kontrollera uppgifterna i annonsen.", field: String(parsed.error.issues[0]?.path[0] ?? "") };
  }
  const supabase = await createClient();
  const { data: saved, error } = await supabase.rpc("save_listing", { p: parsed.data, p_id: id });
  if (error) return failure(error);
  if (!saved.ok) return { ok: false, error: explain(saved.error), field: saved.field };
  let review = saved.review_state !== "clear";
  if (publish && saved.status === "draft") {
    const { data, error: publishError } = await supabase.rpc("set_listing_status", { p_id: saved.id, p_action: "publish" });
    // Annonsen finns nu som utkast. Klienten får id:t så att nästa försök inte skapar en dubblett.
    if (publishError) return { ...failure(publishError), savedId: saved.id };
    review = data.review_state !== "clear";
  }
  revalidatePath("/", "layout");
  return { ok: true, id: saved.id, short_id: saved.short_id, slug: saved.slug, review };
}

export async function changeStatus(id: string, action: "publish" | "pause" | "complete" | "remove" | "extend"): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: explain("not_found") };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_listing_status", { p_id: id, p_action: action });
  if (error) return failure(error);
  revalidatePath("/", "layout");
  return { ok: true };
}

export type Contacts = Partial<Record<"phone" | "email" | "other" | "address", string>>;

export async function revealContacts(id: string): Promise<ActionResult<{ contacts: Contacts }>> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: explain("not_found") };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_listing_contacts", { p_listing: id });
  if (error) return failure(error);
  return { ok: true, contacts: data };
}

export async function uploadImage(listing: string, sort: number, form: FormData): Promise<ActionResult<{ review: boolean }>> {
  const user = await getUser();
  if (!user) return { ok: false, error: explain("not_signed_in") };
  if (!z.uuid().safeParse(listing).success) return { ok: false, error: explain("not_found") };
  const supabase = await createClient();
  const { error: denied } = await supabase.rpc("get_my_listing", { p_id: listing });
  if (denied) return failure(denied);

  const image = await readImage(form);
  if (!image) return { ok: false, error: "Filen gick inte att läsa som en bild, eller så är den för stor." };
  const base = `${user.id}/${crypto.randomUUID()}`;
  const [large, small] = imageFiles(base);
  for (const [name, data] of [[large, image.large], [small, image.small]] as const) {
    const { error } = await supabase.storage.from("uploads").upload(name, data, { contentType: "image/webp" });
    if (error) return { ok: false, error: "Bilden gick inte att spara. Försök igen." };
  }
  const { data: id, error } = await supabase.rpc("add_listing_image", { p_listing: listing, p_upload_path: base, p_sort: sort });
  if (error) {
    await supabase.storage.from("uploads").remove([large, small]);
    return error.message === "too_many_images" ? { ok: false, error: "En annons kan ha högst åtta bilder." } : failure(error);
  }
  const service = createServiceClient();
  await service.from("listing_images").update({ width: image.width, height: image.height }).eq("id", id);
  const { data: trusted } = await service.rpc("image_trusted", { p_user: user.id });
  if (trusted) await publishImage(id, base);
  revalidatePath("/", "layout");
  return { ok: true, review: !trusted };
}

export async function arrangeImages(keep: string[], remove: string[]): Promise<ActionResult> {
  const user = await getUser();
  if (!user || ![...keep, ...remove].every((id) => z.uuid().safeParse(id).success)) return { ok: false, error: explain("not_found") };
  // Åtkomstreglerna ser till att bara egna bilder träffas.
  const supabase = await createClient();
  for (const id of remove.slice(0, 20)) {
    const { data } = await supabase.from("listing_images").select("upload_path").eq("id", id).maybeSingle();
    if (!data?.upload_path.startsWith(`${user.id}/`)) continue;
    const { error } = await supabase.from("listing_images").delete().eq("id", id);
    if (error) return failure(error);
    await supabase.storage.from("uploads").remove([...imageFiles(data.upload_path)]);
    await createServiceClient().storage.from("media").remove([...imageFiles(data.upload_path)]);
  }
  for (const [sort, id] of keep.slice(0, 20).entries()) await supabase.from("listing_images").update({ sort }).eq("id", id);
  revalidatePath("/", "layout");
  return { ok: true };
}