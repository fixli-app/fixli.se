import type { MetadataRoute } from "next";
import { generateSitemaps } from "./sitemap";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fixli.se";
export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  // Testmiljöer ska inte hamna i sökresultat.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/konto", "/meddelanden", "/mina-", "/aviseringar", "/bevakningar", "/sakerhet", "/hantera/", "/bekrafta/", "/avsluta/", "/affisch/", "/api/"] },
    sitemap: (await generateSitemaps()).map(({ id }) => `${site}/sitemap/${id}.xml`),
  };
}