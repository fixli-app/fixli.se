import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  // Testmiljöer ska inte hamna i sökresultat.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/konto", "/meddelanden", "/mina-", "/aviseringar", "/bevakningar", "/sakerhet", "/hantera/", "/bekrafta/", "/avsluta/", "/affisch/", "/api/"] },
    sitemap: `${site}/sitemap.xml`,
  };
}