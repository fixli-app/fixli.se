import { NextResponse, type NextRequest } from "next/server";
import { findPlaces, placeAt } from "@/lib/geo";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = params.get("q")?.trim().slice(0, 120) ?? "";
  const lat = Number(params.get("lat"));
  const lng = Number(params.get("lng"));
  try {
    if (q.length > 1) return NextResponse.json((await findPlaces(q)).slice(0, 6));
    if (lat > 54 && lat < 70 && lng > 9 && lng < 26) {
      const place = await placeAt(lat, lng);
      return NextResponse.json(place ? [place] : [], { headers: { "cache-control": "no-store" } });
    }
    return NextResponse.json([]);
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
