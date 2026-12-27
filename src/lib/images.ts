import "server-only";
import sharp from "sharp";
import { createServiceClient } from "./supabase";

export type ImageTable = "listing_images" | "profile_images";

// Avkodar och skriver om bilden, så att EXIF och GPS-position försvinner och bara riktiga bilder släpps in.
export async function processImage(input: Buffer, square = false) {
  const image = sharp(input, { limitInputPixels: 60_000_000, failOn: "error" }).rotate();
  const large = await image.clone().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const small = await image.clone().resize(square ? 320 : 440, square ? 320 : 330, { fit: "cover", position: square ? "attention" : "centre" }).webp({ quality: 74 }).toBuffer();
  return { large: large.data, small, width: large.info.width, height: large.info.height };
}

// Läser bilden ur ett formulär. Ger null om den saknas, är för stor eller inte är en bild.
export async function readImage(form: FormData, square = false) {
  const file = form.get("bild");
  if (!(file instanceof File) || file.size > 5_000_000) return null;
  try {
    return await processImage(Buffer.from(await file.arrayBuffer()), square);
  } catch {
    return null;
  }
}

export const imageFiles = (base: string) => [`${base}.webp`, `${base}-s.webp`] as const;

export async function removeFiles(bases: string[]) {
  if (!bases.length) return;
  const service = createServiceClient();
  const names = bases.flatMap((base) => [...imageFiles(base)]);
  await Promise.all(["uploads", "media"].map((bucket) => service.storage.from(bucket).remove(names)));
}

async function moveFiles(base: string, from: "uploads" | "media", to: "uploads" | "media") {
  const service = createServiceClient();
  for (const name of imageFiles(base)) {
    const { data, error } = await service.storage.from(from).download(name);
    if (error) {
      // Redan flyttad vid ett tidigare försök.
      if (!(await service.storage.from(to).download(name)).error) continue;
      throw new Error(`Bild ${name}: ${error.message}`);
    }
    const saved = await service.storage.from(to).upload(name, Buffer.from(await data.arrayBuffer()), { contentType: "image/webp", cacheControl: "31536000", upsert: true });
    if (saved.error) throw new Error(`Bild ${name}: ${saved.error.message}`);
  }
  await service.storage.from(from).remove([...imageFiles(base)]);
}

// Flyttar en godkänd bild från den privata lagringen till den publika. Bara en kopia sparas, för att utrymmet ska räcka.
export async function publishImage(id: string, base: string, table: ImageTable = "listing_images") {
  await moveFiles(base, "uploads", "media");
  const { error } = await createServiceClient().from(table).update({ media_path: base, review_state: "clear" }).eq("id", id);
  if (error) throw new Error(`Bild ${id}: ${error.message}`);
  if (table === "profile_images") await removeOldAvatars(id);
}
// En person har en profilbild. Den förra tas bort först när den nya är godkänd.
async function removeOldAvatars(id: string) {
  const service = createServiceClient();
  const { data: current } = await service.from("profile_images").select("user_id,kind").eq("id", id).single();
  if (current?.kind !== "avatar") return;
  const { data } = await service.from("profile_images").select("id,upload_path").eq("user_id", current.user_id).eq("kind", "avatar").neq("id", id);
  const old = (data ?? []) as { id: string; upload_path: string }[];
  for (const image of old) await service.from("profile_images").delete().eq("id", image.id);
  await removeFiles(old.map((image) => image.upload_path));
}

// Bilden göms men finns kvar privat, så att ett överklagande kan prövas.
export async function unpublishImage(id: string, base: string, table: ImageTable = "listing_images") {
  await createServiceClient().from(table).update({ media_path: null }).eq("id", id);
  await moveFiles(base, "media", "uploads");
}
