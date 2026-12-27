import { createHash } from "node:crypto";
import { MailError, mailReady, sendNotices, type Notice } from "@/lib/email";
import { fromSchedule } from "@/lib/site-call";
import { createServiceClient } from "@/lib/supabase";

export const maxDuration = 60;

type Mail = { email: string; unsubscribe: string; ids: number[]; items: Notice[] };

// Skickar det som väntar. Databasen anropar varje minut när det finns något, och väljer vad som ryms i dag.
export async function POST(request: Request) {
  if (!(await fromSchedule(request))) return new Response(null, { status: 401 });
  if (!mailReady) return Response.json({ error: "RESEND_API_KEY saknas" }, { status: 503 });
  const service = createServiceClient();
  const { data, error } = await service.rpc("claim_mail");
  if (error) throw new Error(`Utskick: ${error.message}`);
  const result = { sent: 0, failed: 0 };
  let full = false;
  for (const mail of data as Mail[]) {
    let problem: string | null = full ? "quota" : null;
    if (!full) {
      try {
        await sendNotices(mail.email, mail.items, mail.unsubscribe, createHash("sha256").update(mail.ids.join()).digest("hex"));
        // Resend tar emot högst tio i sekunden.
        await new Promise((resolve) => setTimeout(resolve, 120));
      } catch (e) {
        full = e instanceof MailError && e.quota;
        problem = full ? "quota" : (e as Error).message;
      }
    }
    await service.rpc("finish_mail", { p_ids: mail.ids, p_error: problem });
    if (problem) result.failed++;
    else result.sent++;
  }
  return Response.json(result);
}
