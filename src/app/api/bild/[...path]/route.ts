import { isStaff } from "@/lib/staff";
import { createClient, createServiceClient, getUser } from "@/lib/supabase";

// Bilder som inte är godkända än. Bara ägaren och personal kommer åt dem.
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join("/");
  const user = await getUser();
  if (!user || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}(-s)?\.webp$/.test(path)) return new Response(null, { status: 404 });
  const own = path.startsWith(`${user.id}/`);
  if (!own && !(await isStaff())) return new Response(null, { status: 404 });
  const client = own ? await createClient() : createServiceClient();
  const { data, error } = await client.storage.from("uploads").download(path);
  if (error) return new Response(null, { status: 404 });
  return new Response(data, { headers: { "content-type": "image/webp", "cache-control": "private, max-age=600" } });
}