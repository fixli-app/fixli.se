"use server";

import { z } from "zod";
import { mailReady, sendMail } from "@/lib/email";
import type { ActionResult } from "@/lib/shared";
import { createServiceClient, getUser } from "@/lib/supabase";
import { headers } from "next/headers";
import { createHash } from "node:crypto";

const schema = z.object({
  email: z.string().trim().pipe(z.email("Skriv en giltig e-postadress.")).pipe(z.string().max(254)),
  subject: z.string().trim().min(3, "Skriv vad det gäller.").max(120),
  body: z.string().trim().min(10, "Berätta lite mer.").max(4000),
});

export async function sendTicket(form: FormData): Promise<ActionResult<{ number: number; mailed: boolean }>> {
  if (form.get("webbplats")) return { ok: true, number: 0, mailed: false };
  const values = Object.fromEntries(form);
  if (typeof values.listing === "string" && values.listing) values.body = `${String(values.body ?? "").trim()}\n\nAnnons: ${values.listing.slice(0, 300)}`;
  const parsed = schema.safeParse(values);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const service = createServiceClient();
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "okänd";
  const key = createHash("sha256").update(ip + process.env.CRON_SECRET).digest("hex").slice(0, 24);
  const { data: free } = await service.rpc("take_limit", { p_key: `kontakt:${key}`, p_max: 5, p_minutes: 60 });
  if (!free) return { ok: false, error: "Du har skickat flera ärenden på kort tid. Vänta en stund." };
  const user = await getUser();
  const { data, error } = await service.from("support_tickets").insert({ ...parsed.data, user_id: user?.id ?? null }).select("id").single();
  if (error) return { ok: false, error: "Det gick inte att skicka. Försök igen om en stund." };
  let mailed = false;
  if (mailReady) {
    mailed = await sendMail({ to: parsed.data.email, subject: `Ärende ${data.id}: ${parsed.data.subject}`, heading: `Vi har fått ditt ärende ${data.id}`, blocks: [{ title: parsed.data.subject, body: parsed.data.body, link: "/hjalp", label: "Till hjälpen" }] }).then(() => true, () => false);
  }
  return { ok: true, number: data.id, mailed };
}