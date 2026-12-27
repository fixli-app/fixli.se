import "server-only";
import { contactEmail } from "@/lib/contact";
import { createServiceClient } from "@/lib/supabase";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fixli.se";
export const mailReady = Boolean(process.env.RESEND_API_KEY);
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// En tom länk ger ett stycke utan knapp.
export type Block = { title: string; body: string; link: string; label?: string };

export function layout(heading: string, blocks: Block[], unsubscribe?: string) {
  const items = blocks.map((b) => `
    <tr><td style="padding:16px 0;border-top:1px solid #cfdedc">
      ${b.title && `<p style="margin:0 0 4px;font-size:17px;font-weight:700;color:#263238">${escape(b.title)}</p>`}
      <p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#4c5d64">${escape(b.body)}</p>
      ${b.link && `<a href="${site}${escape(b.link)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#00786d;color:#ffffff;font-weight:700;text-decoration:none">${escape(b.label ?? "Öppna i Fixli")}</a>`}
    </td></tr>`).join("");
  return `<!doctype html><html lang="sv"><body style="margin:0;background:#f7faf9;font-family:Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;padding:28px">
      <tr><td><img src="${site}/bilder/mejl-logga.png" alt="Fixli" width="96" height="32" style="display:block;margin-bottom:22px"><h1 style="margin:0 0 18px;font-size:24px;color:#263238">${escape(heading)}</h1></td></tr>${items}
    </table>
    <p style="max-width:560px;margin:18px auto 0;font-size:13px;line-height:1.5;color:#4c5d64">${unsubscribe ? `Du får det här för att du har ett konto på Fixli. <a href="${site}/avsluta/${unsubscribe}" style="color:#00786d">Sluta skicka mejl</a>` : "Du får det här för att någon angav din adress på Fixli. Var det inte du kan du bortse från mejlet."}</p>
  </td></tr></table></body></html>`;
}

export class MailError extends Error {
  // Sant när mejltjänstens gräns är nådd, inte när något är fel med mejlet.
  constructor(message: string, readonly quota: boolean) {
    super(message);
  }
}

type Mail = { to: string; subject: string; heading: string; blocks: Block[]; unsubscribe?: string; replyTo?: string; key?: string };

async function post(mail: Mail) {
  if (!mailReady) throw new MailError("RESEND_API_KEY saknas", false);
  const response = await fetch(`${process.env.RESEND_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json",
      // Samma nyckel ger aldrig två mejl, även om svaret kommer bort på vägen.
      ...(mail.key && { "idempotency-key": mail.key }),
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM || "Fixli <info@fixli.se>",
      to: [mail.to],
      subject: mail.subject.replace(/[\r\n]+/g, " "),
      html: layout(mail.heading, mail.blocks, mail.unsubscribe),
      text: [mail.heading, ...mail.blocks.flatMap((b) => ["", b.title, b.body, b.link && site + b.link])].join("\n"),
      reply_to: mail.replyTo ?? contactEmail,
      headers: mail.unsubscribe && { "List-Unsubscribe": `<${site}/api/avsluta?t=${mail.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return;
  const { name = "" } = (await response.json().catch(() => ({}))) as { name?: string };
  throw new MailError(`Resend ${response.status} ${name}`.trim(), response.status === 429);
}

// Mejl som någon väntar på just nu. De räknas mot dygnsgränsen, så att notiserna håller sig undan.
export async function sendMail(mail: Mail & { kind: "konto" | "gast" | "arende" | "prov" }) {
  await post(mail);
  await createServiceClient().rpc("log_mail", { p_kind: mail.kind });
}

export type Notice = { type: string; title: string; body: string; link: string };

// Ett mejl per person med allt som hänt sedan sist.
export async function sendNotices(to: string, notices: Notice[], unsubscribe: string, key: string) {
  const shown = notices.slice(0, 10);
  const more = notices.length - shown.length;
  const watches = notices.every((n) => n.type === "watch");
  const heading = notices.length === 1 ? notices[0]!.title : watches ? `${notices.length} nya annonser som passar dig` : `${notices.length} nyheter på Fixli`;
  const blocks: Block[] = notices.length === 1 ? [{ ...shown[0]!, title: "" }] : shown;
  if (more > 0) blocks.push({ title: `Och ${more} till`, body: "Allt finns under Aviseringar.", link: "/aviseringar", label: "Visa alla" });
  await post({ to, subject: heading, heading, blocks, key, unsubscribe: notices.every((n) => n.type === "moderation") ? undefined : unsubscribe });
}
