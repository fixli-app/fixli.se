import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase";

// Högst så här många försök per timme från samma uppkoppling. IP-adressen sparas bara som kontrollsumma, i två dygn.
export async function withinLimit(name: string, max: number) {
  if (process.env.NEXT_PUBLIC_DEMO) return true;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "okänd";
  const key = createHmac("sha256", process.env.SUPABASE_SECRET_KEY ?? "").update(ip).digest("hex").slice(0, 24);
  const { data } = await createServiceClient().rpc("take_limit", { p_key: `${name}:${key}`, p_max: max, p_minutes: 60 });
  return data !== false;
}
