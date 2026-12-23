import type { Metadata } from "next";
import Link from "next/link";
import { contactEmail } from "@/lib/contact";
import { getCategories, getListing } from "@/lib/listings";
import { listingHref } from "@/lib/shared";
import { getUser } from "@/lib/supabase";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = { title: "Kontakt", description: "Skriv till Fixli om du behöver hjälp eller vill anmäla något." };

export default async function ContactPage({ searchParams }: PageProps<"/kontakt">) {
  const { annons } = await searchParams;
  const user = await getUser();
  // Rapport från någon som inte är inloggad. Bara annonser som faktiskt finns tas med.
  const [listing, categories] = typeof annons === "string" && /^[a-z0-9]{8}$/.test(annons) ? await Promise.all([getListing(annons), getCategories()]) : [null, []];
  if (listing) {
    return (
      <div className="wrap max-w-2xl pt-10 lg:pt-14">
        <h1 className="text-4xl font-extrabold">Rapportera en annons</h1>
        <p className="mb-8 mt-4 text-lg text-muted">Berätta vad som är fel med <strong className="text-ink">{listing.title}</strong>. En person på Fixli läser det. Den som lagt upp annonsen får inte veta vem du är.</p>
        <ContactForm email={user?.email ?? ""} report={{ title: listing.title, url: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://fixli.se"}${listingHref(listing, categories)}` }} />
      </div>
    );
  }
  return (
    <div className="wrap max-w-2xl pt-10 lg:pt-14">
      <h1 className="text-4xl font-extrabold">Skriv till oss</h1>
      <p className="mb-8 mt-4 text-lg text-muted">Titta gärna i <Link href="/hjalp" className="link">hjälpen</Link> först. Vill du anmäla olagligt innehåll går det bra här, även utan konto. Berätta vilken annons eller profil det gäller och klistra in adressen.</p>
      <ContactForm email={user?.email ?? ""} />
      <p className="mt-8 text-muted">Du kan också mejla oss på <a href={`mailto:${contactEmail}`} className="link break-all">{contactEmail}</a></p>
    </div>
  );
}