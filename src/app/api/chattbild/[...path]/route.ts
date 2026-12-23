import { createClient, createServiceClient, getUser } from "@/lib/supabase";
import { isStaff } from "@/lib/staff";

// Bilder i chatten. Åtkomstreglerna för meddelanden avgör vem som får se dem.
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  const missing = new Response(null, { status: 404 });
  if (!(await getUser()) || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/.test(path)) return missing;
  const supabase = await createClient();
  const service = createServiceClient();
  const { data: visible } = await supabase.from("messages").select("id").eq("image_path", path).limit(1);
  if (!visible?.length) {
    // Personal ser bara bilder som väntar på granskning eller har rapporterats.
    if (!(await isStaff())) return missing;
    const { data: message } = await service.from("messages").select("id,review_state").eq("image_path", path).maybeSingle();
    if (!message) return missing;
    if (message.review_state === "clear") {
      const { data: reports } = await service.from("reports").select("id").eq("target_type", "message").eq("target_id", message.id).limit(1);
      if (!reports?.length) return missing;
    }
  }
  const { data, error } = await service.storage.from("chat").download(path);
  if (error) return missing;
  return new Response(data, { headers: { "content-type": "image/webp", "cache-control": "private, max-age=3600" } });
}
