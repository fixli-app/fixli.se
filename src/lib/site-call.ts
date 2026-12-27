import "server-only";
import { createServiceClient } from "@/lib/supabase";

// Schemat i databasen anropar webbplatsen med en nyckel som bara databasen känner till.
export async function fromSchedule(request: Request) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return false;
  const { data } = await createServiceClient().rpc("site_token_ok", { p_token: token });
  return data === true;
}
