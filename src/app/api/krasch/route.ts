import { after } from "next/server";
import { z } from "zod";
import { reportCrash } from "@/lib/crash";
import { withinLimit } from "@/lib/limit";

const schema = z.object({ path: z.string().max(500), message: z.string().max(2000) });

// Felsidan i webbläsaren hör av sig hit.
export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return new Response(null, { status: 403 });
  const raw = await request.text();
  const parsed = raw.length < 4000 ? schema.safeParse(JSON.parse(raw)) : null;
  if (!parsed?.success) return new Response(null, { status: 400 });
  if (await withinLimit("krasch", 10)) {
    const { path, message } = parsed.data;
    // Bara första delen av adressen. Resten kan vara en hemlig länk.
    after(() => reportCrash("browser", `/${path.split(/[/?#]/)[1] ?? ""}`, message));
  }
  return new Response(null, { status: 204 });
}
