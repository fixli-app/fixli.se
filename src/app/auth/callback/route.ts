import { NextResponse, type NextRequest } from "next/server";
import { safePath } from "@/lib/paths";
import { afterSignIn } from "@/lib/sign-in";
import { createClient } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safePath(params.get("next"), "");
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return go(await afterSignIn(supabase, next));
  }
  const reason = params.get("error") === "access_denied" && params.get("error_code") !== "otp_expired" ? "avbrutet" : params.has("error") && params.get("error_code") !== "otp_expired" ? "tjanst" : "lank";
  return go(`/logga-in?fel=${reason}${next ? `&till=${encodeURIComponent(next)}` : ""}`);
}
