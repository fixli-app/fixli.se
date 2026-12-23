import { NextResponse, type NextRequest } from "next/server";
import { getCategories, searchListings } from "@/lib/listings";
import { mainCategory, priceRange } from "@/lib/shared";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const categories = await getCategories();
  const main = mainCategory(categories, Number(params.get("kategori")));
  if (!main) return NextResponse.json(null, { status: 404 });
  const { listings } = await searchListings({ kategori: [main.slug], typ: params.get("typ") === "offer" ? "erbjuder" : "soker" }, categories, 200);
  return NextResponse.json({ fixed: priceRange(listings, "fixed"), hourly: priceRange(listings, "hourly") }, { headers: { "cache-control": "public, max-age=600" } });
}
