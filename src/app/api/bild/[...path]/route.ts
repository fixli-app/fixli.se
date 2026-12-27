import { isStaff } from "@/lib/staff";
import { createServiceClient, getUser } from "@/lib/supabase";

// Bilder som inte är godkända än. Bara ägaren och personal kommer åt dem.
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  const user = await getUser();
  if (!user || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}(-s)?\.webp$/.test(path)) return new Response(null, { status: 404 });
  const own = path.startsWith(`${user.id}/`);
  if (!own && !(await isStaff())) return new Response(null, { status: 404 });
  // Väntande och nekade bilder ligger privat, godkända publikt.
  const service = createServiceClient();
  const hidden = await service.storage.from("uploads").download(path);
  const data = hidden.data ?? (await service.storage.from("media").download(path)).data;
  if (!data) return new Response(null, { status: 404 });
  return new Response(data, { headers: { "content-type": "image/webp", "cache-control": "private, max-age=600" } });
}