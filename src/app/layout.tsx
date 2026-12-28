import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import { Bell, LayoutList, LogIn, Map as MapIcon, MessageCircle, Plus, ShieldCheck, UserRound } from "lucide-react";
import { EarlyInput } from "@/components/early-input";
import { FavoritesProvider } from "@/components/favorites";
import { BottomNav, Dot, Footer, HeaderBar } from "@/components/navigation";
import { Notices } from "@/components/notices";
import { ServiceWorker } from "@/components/service-worker";
import { getFavoriteIds, getUnread } from "@/lib/social";
import { site } from "@/lib/site";
import { getUser } from "@/lib/supabase";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Fixli: hjälp med vardagen, nära dig", template: "%s | Fixli" },
  openGraph: { siteName: "Fixli", locale: "sv_SE", type: "website", images: [{ url: "/bilder/delning.jpg", width: 1200, height: 630 }] },
  appleWebApp: { capable: true, title: "Fixli" },
  verification: { google: "xItNpsRn9lhgCjFkT-92AVyRNFsS-EmOWqFDItmVbCk" },
  description: "Fixli är en gratis svensk anslagstavla där privatpersoner i samma område hjälper varandra med vardagen: flytt, trädgård, husdjur, teknik och annat.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7faf9" },
    { media: "(prefers-color-scheme: dark)", color: "#141c1f" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const [unread, favorites] = user ? await Promise.all([getUnread(), getFavoriteIds()]) : [null, []];
  return (
    <html lang="sv" className={schibsted.variable}>
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <EarlyInput />
        <a href="#innehall" className="btn absolute left-4 top-2 z-10 -translate-y-20 focus:translate-y-0">
          Hoppa till innehållet
        </a>
        <header className="print:hidden sticky top-0 z-30 border-b border-line bg-surface">
          <HeaderBar>
            <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-1.5" aria-label="Fixli, startsidan">
              <Image src="/bilder/symbol.webp" alt="" width={36} height={36} priority />
              <Image src="/bilder/ordbild.webp" alt="" width={71} height={28} priority />
            </Link>
            {process.env.NEXT_PUBLIC_DEMO && (<span title="Påhittade annonser. Inget sparas." className="rounded-md bg-ink px-2 py-1 text-xs font-bold text-page">Demo</span>)}
            </div>
            <nav aria-label="Huvudmeny" className="flex items-center gap-1 lg:gap-2">
              <Link href="/sok" className="hidden min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-tint md:flex">
                <MapIcon size={20} aria-hidden /> Karta
              </Link>
              {unread?.staff && (
                <Link href="/admin" className="hidden min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-tint lg:flex">
                  <ShieldCheck size={20} aria-hidden /> Admin
                </Link>
              )}
              {user && (
                <Link href="/mina-annonser" className="hidden min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-tint md:flex">
                  <LayoutList size={20} aria-hidden /> Mina annonser
                </Link>
              )}
              {user && (
                <>
                  <Link href="/meddelanden" aria-label="Meddelanden" title="Meddelanden" className="icon-btn hidden md:grid">
                    <span className="relative"><MessageCircle size={22} aria-hidden /><Dot count={unread?.messages ?? 0} /></span>
                  </Link>
                  <Link href="/aviseringar" aria-label="Aviseringar" title="Aviseringar" className="icon-btn">
                    <span className="relative"><Bell size={22} aria-hidden /><Dot count={unread?.notifications ?? 0} /></span>
                  </Link>
                </>
              )}
              <Link href={user ? "/konto" : "/logga-in"} className="flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-tint">
                {user ? <UserRound size={20} aria-hidden /> : <LogIn size={20} aria-hidden />} {user ? "Konto" : "Logga in"}
              </Link>
              <Link href="/skapa" className="btn ml-1 hidden md:inline-flex">
                <Plus size={20} aria-hidden /> Skapa annons
              </Link>
            </nav>
          </HeaderBar>
        </header>
        {unread?.suspended && (
          <div role="status" className="border-b border-line bg-seek-tint print:hidden">
            <p className="wrap flex flex-wrap items-center gap-x-4 gap-y-1 py-3"><strong>Ditt konto är avstängt.</strong> Du kan inte skriva eller lägga upp något, och dina annonser är dolda.
              <Link href={unread.suspension ? `/beslut/${unread.suspension}` : "/kontakt"} className="link min-h-6">{unread.suspension ? "Läs varför och överklaga" : "Kontakta oss"}</Link>
            </p>
          </div>
        )}
        <main id="innehall" className="flex-1">
          <FavoritesProvider key={user?.id ?? "gäst"} initial={favorites} signedIn={Boolean(user)}>{children}</FavoritesProvider>
        </main>
        <Footer signedIn={Boolean(user)} />
        <div aria-hidden className="h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden" />
        <ServiceWorker />
        <BottomNav unread={unread?.messages ?? 0} />
        <Notices />
      </body>
    </html>
  );
}
