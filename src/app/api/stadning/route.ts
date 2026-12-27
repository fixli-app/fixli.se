import { removeFiles } from "@/lib/images";
import { fromSchedule } from "@/lib/site-call";
import { createServiceClient } from "@/lib/supabase";

export const maxDuration = 60;

// Tar bort bilder till annonser som avslutats för länge sedan. Filer går inte att radera direkt i databasen.
export async function POST(request: Request) {
  if (!(await fromSchedule(request))) return new Response(null, { status: 401 });
  const service = createServiceClient();
  // Databasen behöver mejlnyckeln för att kunna larma när webbplatsen ligger nere.
  await service.rpc("save_alert_key", { p_key: process.env.RESEND_API_KEY ?? "" });
  const { data, error } = await service.rpc("old_images");
  if (error) throw new Error(`Städning: ${error.message}`);
  const images = data as { id: string; upload_path: string }[];
  await removeFiles(images.map((i) => i.upload_path));
  for (const { id } of images) await service.from("listing_images").delete().eq("id", id);
  return Response.json({ removed: images.length });
}
