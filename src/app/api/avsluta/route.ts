import { createClient } from "@/lib/supabase";

// Mejlprogrammens egen knapp för att avsluta utskick (RFC 8058).
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(token)) return new Response(null, { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase.rpc("unsubscribe", { p_token: token });
  return new Response(null, { status: data ? 200 : 404 });
}