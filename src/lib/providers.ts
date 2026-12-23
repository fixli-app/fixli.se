import "server-only";
import { cache } from "react";

export const PROVIDERS = { google: "Google", apple: "Apple", azure: "Microsoft", facebook: "Facebook" } as const;
export type ProviderId = keyof typeof PROVIDERS;

// Bara de tjänster som är påslagna i Supabase visas, så att ingen möts av en knapp som inte fungerar.
export const getProviders = cache(async (): Promise<ProviderId[]> => {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return [];
    const { external = {} } = (await response.json()) as { external?: Record<string, boolean> };
    return (Object.keys(PROVIDERS) as ProviderId[]).filter((id) => external[id] === true);
  } catch {
    return [];
  }
});
