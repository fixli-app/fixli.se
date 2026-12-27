import { NextResponse, type NextRequest } from "next/server";
import { safePath } from "@/lib/paths";
import { getProviders } from "@/lib/providers";
import { createClient } from "@/lib/supabase";
import { site } from "@/lib/site";

// Skickar vidare till Google, Apple eller någon annan påslagen tjänst.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const provider = (await getProviders()).find((id) => id === params.get("med"));
  const till = safePath(params.get("till"), "");
  const failed = new URL(`/logga-in?fel=tjanst${till ? `&till=${encodeURIComponent(till)}` : ""}`, request.url);
  if (!provider) return NextResponse.redirect(failed, 303);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${site}/auth/callback${till ? `?next=${encodeURIComponent(till)}` : ""}`,
      ...(provider === "google" && { queryParams: { prompt: "select_account" } }),
      ...(provider === "azure" && { scopes: "email" }),
    },
  });
  return NextResponse.redirect(error || !data.url ? failed : data.url, 303);
}
