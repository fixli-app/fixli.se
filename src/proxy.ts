import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  // Supabase skickar till startsidan om återlänken saknas i listan över tillåtna adresser.
  if (pathname === "/" && (searchParams.has("code") || searchParams.has("error_description"))) {
    return NextResponse.redirect(new URL(`/auth/callback${request.nextUrl.search}`, request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(items) {
          for (const { name, value } of items) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of items) response.cookies.set(name, value, options);
        },
      },
    },
  );
  await supabase.auth.getClaims();

  // Borttagna annonser svarar 410, vilket en vanlig sida inte kan göra. Avslutade uppdrag visas som exempel i sex månader först.
  const shortId = /^\/(?:uppdrag|erbjuds)\/[^/]+\/[^/]+\/(?:[^/]*-)?([a-z0-9]{8})$/.exec(pathname)?.[1];
  if (shortId) {
    const { data } = await supabase.rpc("listing_state", { p_short_id: shortId });
    if (data?.state === "gone") {
      const target = new URL("/avslutad", request.url);
      target.searchParams.set("kategori", data.category ?? "");
      return NextResponse.rewrite(target, { status: 410 });
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/|kategorier/|bilder/|maplibre/|ikoner/|sw\\.js|offline\\.html|icon|apple-icon|favicon).*)"],
};
