import { contactEmail } from "@/lib/contact";
import { timingSafeEqual } from "node:crypto";
import * as webpush from "web-push";
import { mailReady, sendMail } from "@/lib/email";
import { createServiceClient } from "@/lib/supabase";

type Delivery = { id: number; digest: boolean; user_id: string; title: string; body: string; link: string; read: boolean; email: string; unsubscribe: string };

// Adresserna kommer från användare, så bara kända pushtjänster får anropas.
const pushHosts = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/;

function allowed(request: Request) {
  const expected = Buffer.from(`Bearer ${process.env.CRON_SECRET}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return Boolean(process.env.CRON_SECRET) && given.length === expected.length && timingSafeEqual(given, expected);
}

// Körs av schemat. Skickar det som väntar, och låter misslyckade försök vänta allt längre.
export async function GET(request: Request) {
  if (!allowed(request)) return new Response(null, { status: 401 });
  const service = createServiceClient();
  const finish = (ids: number[], error: string | null = null) => service.rpc("finish_deliveries", { p_ids: ids, p_error: error });
  const claim = async (channel: string) => {
    const { data, error } = await service.rpc("claim_deliveries", { p_channel: channel });
    if (error) throw new Error(`Utskick: ${error.message}`);
    // Det som redan är läst i appen behöver inte skickas.
    const all = data as Delivery[];
    const read = all.filter((d) => d.read);
    if (read.length) await finish(read.map((d) => d.id));
    return all.filter((d) => !d.read);
  };
  const result = { mail: 0, push: 0, failed: 0 };

  if (mailReady) {
    const groups = Map.groupBy(await claim("email"), (d) => (d.digest ? `samlat:${d.user_id}` : String(d.id)));
    for (const items of groups.values()) {
      const first = items[0]!;
      const ids = items.map((d) => d.id);
      const heading = items.length > 1 ? `${items.length} nya annonser som passar dig` : first.title;
      try {
        await sendMail({ to: first.email, subject: heading, heading, unsubscribe: first.unsubscribe, blocks: items.length > 1 ? items : [{ ...first, title: "" }] });
        await finish(ids);
        result.mail++;
      } catch (error) {
        await finish(ids, (error as Error).message.slice(0, 200));
        result.failed++;
      }
    }
  }

  const { NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (publicKey && privateKey) {
    for (const item of await claim("push")) {
      const { data: devices } = await service.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", item.user_id);
      let problem: string | null = null;
      for (const device of (devices ?? []) as { id: string; endpoint: string; p256dh: string; auth: string }[]) {
        try {
          if (!pushHosts.test(new URL(device.endpoint).hostname)) throw Object.assign(new Error("okänd tjänst"), { statusCode: 410 });
          await webpush.sendNotification(
            { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
            JSON.stringify({ title: item.title, body: item.body, link: item.link }),
            { vapidDetails: { subject: `mailto:${contactEmail}`, publicKey, privateKey }, TTL: 86_400, timeout: 8000 },
          );
          result.push++;
        } catch (error) {
          const { statusCode } = error as { statusCode?: number };
          if (statusCode === 404 || statusCode === 410) await service.from("push_subscriptions").delete().eq("id", device.id);
          else problem = `Push ${statusCode ?? "fel"}`;
        }
      }
      await finish([item.id], problem);
      if (problem) result.failed++;
    }
  }
  return Response.json(result);
}