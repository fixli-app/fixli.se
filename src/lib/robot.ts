import "server-only";
import { headers } from "next/headers";

export const robotMessage = "Vi kunde inte kontrollera att du är en människa. Försök igen. Hjälper det inte, stäng av annonsblockeraren för Fixli.";

// För formulär som inte går via Supabase inloggning, som kontrollerar sina egna.
export async function isHuman(token: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token || token.length > 2048) return false;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body: new URLSearchParams({ secret, response: token, ...(ip && { remoteip: ip }) }), signal: AbortSignal.timeout(5000),
    });
    return ((await response.json()) as { success: boolean }).success;
  } catch (error) {
    // Ligger Cloudflare nere ska riktiga personer inte stängas ute. Gränsen per uppkoppling finns kvar.
    console.error("Turnstile:", (error as Error).message);
    return true;
  }
}
