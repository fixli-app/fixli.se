import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Vart man ska efter att ha loggat in via en länk eller en annan tjänst.
export async function afterSignIn(supabase: SupabaseClient, next: string, fallback = "/konto") {
  // Den som kommer från Google eller Apple har inte valt namn eller intygat sin ålder än.
  const { data: account } = await supabase.rpc("my_account");
  if (account && !account.age_confirmed) return `/slutfor?till=${encodeURIComponent(next || "/valkommen")}`;
  // Annonser som lagts upp som gäst med samma adress följer med till kontot.
  await supabase.rpc("claim_guest_listings");
  return next || fallback;
}
