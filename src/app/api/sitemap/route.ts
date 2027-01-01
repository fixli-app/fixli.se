import { site } from "@/lib/site";
import { generateSitemaps } from "../../sitemap";

export const dynamic = "force-dynamic";

// Visas på /sitemap.xml, se next.config.ts. Next gör ingen samlad sidkarta själv när den är uppdelad, och tillåter ingen egen fil på den adressen.
export async function GET() {
  const parts = (await generateSitemaps()).map(({ id }) => `<sitemap><loc>${site}/sitemap/${id}.xml</loc></sitemap>`);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${parts.join("\n")}\n</sitemapindex>\n`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
