import { contactEmail } from "@/lib/contact";
import { site } from "@/lib/site";

// RFC 9116. Giltighetstiden förnyas vid varje svar, så att filen aldrig går ut.
export const dynamic = "force-dynamic";

export function GET() {
  const expires = new Date(Date.now() + 180 * 86_400_000).toISOString().replace(/\.\d+Z$/, "Z");
  const text = [`Contact: mailto:${contactEmail}`, `Expires: ${expires}`, "Preferred-Languages: sv, en", `Canonical: ${site}/.well-known/security.txt`, `Policy: ${site}/sakerhetsbrister`, ""].join("\n");
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}