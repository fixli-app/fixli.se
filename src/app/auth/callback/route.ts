import { NextResponse, type NextRequest } from "next/server";
import { safePath } from "@/lib/paths";
import { createClient } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safePath(params.get("next"), "");
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Den som kommer från Google eller Apple har inte valt namn eller intygat sin ålder än.
      const { data: account } = await supabase.rpc("my_account");
      if (account && !account.age_confirmed) return go(`/slutfor?till=${encodeURIComponent(next || "/valkommen")}`);
      // Annonser som lagts upp som gäst med samma adress följer med till kontot.
      await supabase.rpc("claim_guest_listings");
      return go(next || "/konto");
    }
  }
  const reason = params.get("error") === "access_denied" && params.get("error_code") !== "otp_expired" ? "avbrutet" : params.has("error") && params.get("error_code") !== "otp_expired" ? "tjanst" : "lank";
  return go(`/logga-in?fel=${reason}${next ? `&till=${encodeURIComponent(next)}` : ""}`);
}
