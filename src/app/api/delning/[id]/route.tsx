import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { getCategories, getExample, getListing } from "@/lib/listings";
import { KINDS, mainCategory, mediaUrl, priceLabel } from "@/lib/shared";

// Bilden som visas när en annons delas.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const active = /^[a-z0-9]{8}$/.test(id) ? await getListing(id) : null;
  const listing = active ?? (/^[a-z0-9]{8}$/.test(id) ? await getExample(id) : null);
  if (!listing) return new Response(null, { status: 404 });
  const slug = mainCategory(await getCategories(), listing.category_id)?.slug ?? "ovrigt";
  const photo = active?.images.find((i) => i.path && i.state === "clear")?.path;
  const source = photo
    ? await fetch(mediaUrl(photo)).then(async (r) => (r.ok ? Buffer.from(await r.arrayBuffer()) : null))
    : await readFile(join(process.cwd(), "public/kategorier", `${slug.replace(/[^a-z0-9-]/g, "")}.webp`)).catch(() => null);
  const picture = source && `data:image/jpeg;base64,${(await sharp(source).resize(520, 630, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer()).toString("base64")}`;
  const seek = listing.kind === "seek";
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#f7faf9", color: "#263238" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 680, padding: 64 }}>
          <div style={{ display: "flex", alignSelf: "flex-start", padding: "10px 24px", borderRadius: 99, fontSize: 30, background: seek ? "#fbeae6" : "#dff1ef", color: seek ? "#a8432f" : "#00786d" }}>{active ? KINDS[listing.kind] : "Avslutat"}</div>
          <div style={{ display: "flex", marginTop: 32, fontSize: listing.title.length > 45 ? 54 : 66, fontWeight: 700, lineHeight: 1.12 }}>{listing.title}</div>
          <div style={{ display: "flex", marginTop: 28, fontSize: 48, color: "#00786d" }}>{priceLabel(listing)}</div>
          <div style={{ display: "flex", marginTop: "auto", fontSize: 34, color: "#4c5d64" }}>{listing.city} på fixli.se</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- ritas till en bild på servern */}
        {picture && <img src={picture} width={520} height={630} />}
      </div>
    ),
    { width: 1200, height: 630, headers: { "cache-control": "public, max-age=3600" } },
  );
}