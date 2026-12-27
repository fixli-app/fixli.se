import "server-only";
import { contactEmail } from "@/lib/contact";
import { sendMail } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase";

// Avbrutna anrop och flikar som legat öppna sedan en äldre version är inga krascher.
const noise = /aborted|ECONNRESET|Failed to find Server Action|ChunkLoadError|Loading chunk|Failed to load chunk|dynamically imported module/i;

// Felet kan innehålla något en användare har skrivit, eller en hemlig länk.
export const clean = (text: string) => text
  .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[e-post]")
  .replace(/[A-Za-z0-9_-]{24,}/g, "[id]")
  .replace(/\+?\d[\d\s-]{6,}\d/g, "[nummer]")
  .slice(0, 500);

export async function reportCrash(source: "server" | "browser", place: string, error: string, code?: string) {
  if ((process.env.NODE_ENV !== "production" && !process.env.NEXT_PUBLIC_DEMO) || noise.test(error)) return;
  const message = clean(error) || "Okänt fel";
  const service = createServiceClient();
  const { data, error: unreachable } = await service.rpc("report_crash", { p_source: source, p_place: place, p_message: message }).abortSignal(AbortSignal.timeout(5000));
  // Med en felkod har databasen svarat, så då är den inte nere.
  if (unreachable?.code) throw new Error(`report_crash: ${unreachable.message}`);
  if (unreachable) {
    // Nås inte databasen larmar webbplatsen själv, högst en gång i timmen. Mejltjänsten sållar bort dubbletter.
    await sendMail({
      kind: "larm", to: contactEmail, key: `databas-${new Date().toISOString().slice(0, 13)}`, subject: "Fixli når inte databasen", heading: "Fixli når inte databasen",
      blocks: [{ title: "", body: `Sidan är igång men får inget svar från Supabase. Titta om projektet är pausat eller om Supabase har driftstörningar på status.supabase.com. Felet: ${clean(unreachable.message)}`, link: "" }],
    });
    return;
  }
  const crash = data as { key: string; n: number; mail: boolean };
  if (!crash.mail) return;
  await sendMail({
    kind: "larm", to: contactEmail, key: `krasch-${crash.key}-${new Date().toISOString().slice(0, 10)}`, subject: `Fel på Fixli: ${place}`, heading: "Något kraschade på Fixli",
    blocks: [
      { title: source === "server" ? "På servern" : "I någons webbläsare", body: `Var: ${place}`, link: "" },
      { title: "Felet", body: message + (code ? ` (kod i Vercels logg: ${code})` : ""), link: "/admin/mejl", label: "Se alla fel" },
      { title: "", body: "Kommer samma fel igen får du inget nytt mejl förrän om ett dygn.", link: "" },
    ],
  });
  await service.rpc("crash_mailed", { p_key: crash.key });
}
