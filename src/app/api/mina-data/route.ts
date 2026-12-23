import { createClient, getUser } from "@/lib/supabase";

export async function GET() {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("export_my_data");
  if (error) return new Response(null, { status: 500 });
  const [images, times] = await Promise.all([
    supabase.from("profile_images").select("kind,caption,media_path,review_state,created_at").eq("user_id", user.id),
    supabase.from("appointments").select("starts_at,note,status,created_at").eq("proposer_id", user.id),
  ]);
  return new Response(JSON.stringify({ ...data, profile_images: images.data, proposed_times: times.data }, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="fixli-mina-data.json"', "cache-control": "no-store" },
  });
}