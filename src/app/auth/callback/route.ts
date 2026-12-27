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
  const problem = params.get("error_code");
  const reason = !params.has("error") || problem === "otp_expired" ? "lank"
    : problem === "provider_email_needs_verification" ? "bekrafta"
    // Facebook-konton kan sakna e-post, eller så har personen valt att inte dela den.
    : /user email/i.test(params.get("error_description") ?? "") ? "epost"
    : params.get("error") === "access_denied" ? "avbrutet" : "tjanst";
  return go(`/logga-in?fel=${reason}${next ? `&till=${encodeURIComponent(next)}` : ""}`);
}
