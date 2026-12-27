import { MailError, sendMail } from "@/lib/email";
import { safePath } from "@/lib/paths";
import { signedBy } from "@/lib/webhook";

type Payload = { user: { email: string }; email_data: { token: string; token_hash: string; redirect_to: string; email_action_type: string } };

const texts: Record<string, { subject: string; heading: string; body: string; label: string; type: string; next: string }> = {
  signup: { subject: "Bekräfta din e-post på Fixli", heading: "Välkommen till Fixli", body: "Bekräfta att det är din e-post, så är kontot klart. Länken gäller i en timme.", label: "Bekräfta e-post", type: "email", next: "/valkommen" },
  recovery: { subject: "Välj ett nytt lösenord på Fixli", heading: "Nytt lösenord", body: "Någon har bett om ett nytt lösenord till ditt konto. Var det inte du kan du strunta i det här mejlet, så händer ingenting. Länken gäller i en timme.", label: "Välj nytt lösenord", type: "recovery", next: "/nytt-losenord" },
  magiclink: { subject: "Logga in på Fixli", heading: "Logga in på Fixli", body: "Tryck på knappen för att logga in. Länken gäller i en timme.", label: "Logga in", type: "email", next: "/konto" },
};
const notices: Record<string, string> = {
  password_changed_notification: "Lösenordet till ditt konto är ändrat. Var det inte du? Välj ett nytt lösenord direkt.",
  mfa_factor_enrolled_notification: "Tvåstegsinloggning är påslagen på ditt konto.",
  mfa_factor_unenrolled_notification: "Tvåstegsinloggning är avstängd på ditt konto. Var det inte du? Byt lösenord direkt.",
  identity_linked_notification: "Ett nytt sätt att logga in är kopplat till ditt konto.",
  identity_unlinked_notification: "Ett sätt att logga in är borttaget från ditt konto.",
};

const fail = (status: number, message: string) => Response.json({ error: { http_code: status, message } }, { status });

// Supabase anropar den här i stället för att skicka egna mejl på engelska.
export async function POST(request: Request) {
  const secret = process.env.SEND_EMAIL_HOOK_SECRET;
  const raw = await request.text();
  if (!secret || !signedBy(secret, request.headers, raw)) return fail(401, "Ogiltig signatur");
  const { user, email_data: data } = JSON.parse(raw) as Payload;
  const text = texts[data.email_action_type];
  const notice = notices[data.email_action_type];
  try {
    if (text) {
      const next = safePath(URL.parse(data.redirect_to)?.searchParams.get("next"), text.next);
      const link = `/auth/bekrafta?${new URLSearchParams({ kod: data.token_hash, typ: text.type, next })}`;
      await sendMail({ kind: "konto", to: user.email, subject: text.subject, heading: text.heading, blocks: [{ title: "", body: text.body, link, label: text.label }] });
    } else if (notice) {
      await sendMail({ kind: "konto", to: user.email, subject: "Ditt konto på Fixli är ändrat", heading: "Ditt konto är ändrat", blocks: [{ title: "", body: notice, link: "/glomt-losenord", label: "Välj nytt lösenord" }] });
    } else return fail(400, `Okänt mejl: ${data.email_action_type}`);
  } catch (error) {
    console.error("Inloggningsmejl:", (error as Error).message);
    return fail(error instanceof MailError && error.quota ? 429 : 500, "Mejlet gick inte att skicka");
  }
  return Response.json({});
}
