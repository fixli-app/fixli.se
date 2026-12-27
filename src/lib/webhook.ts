import { createHmac, timingSafeEqual } from "node:crypto";

// Standard Webhooks, som Supabase signerar med. Äldre anrop än fem minuter godtas inte.
export function signedBy(secret: string, headers: Headers, body: string, now = Date.now()) {
  const [id, time, given] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((name) => headers.get(name));
  const key = Buffer.from(secret.replace(/^v1,/, "").replace(/^whsec_/, ""), "base64");
  if (!id || !time || !given || !key.length || Math.abs(now / 1000 - Number(time)) > 300 || !/^\d+$/.test(time)) return false;
  const expected = createHmac("sha256", key).update(`${id}.${time}.${body}`).digest();
  return given.split(" ").some((part) => {
    const signature = Buffer.from(part.replace(/^v1,/, ""), "base64");
    return part.startsWith("v1,") && signature.length === expected.length && timingSafeEqual(signature, expected);
  });
}
