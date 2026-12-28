import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { StatusActions } from "@/app/mina-annonser/status-actions";
import { ListingFormLoader } from "@/app/skapa/form-loader";
import { getGuestDecision, getGuestListing, guestAppeal } from "@/app/skapa/guest-actions";
import { AppealForm, AppealStatus } from "@/components/appeal-form";
import { getCategories } from "@/lib/listings";
import { formatDate, listingHref, priceLabel } from "@/lib/shared";

export const metadata: Metadata = { title: "Hantera annons", robots: { index: false }, referrer: "no-referrer" };
const states: Record<string, string> = { published: "Annonsen syns för alla", paused: "Annonsen är pausad", expired: "Annonsen har gått ut", completed: "Annonsen är klar", removed: "Annonsen är borttagen", hidden: "Annonsen är borttagen av Fixli" };

export default async function ManagePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>> }) {
  const { token } = await params;
  const { ny, andra } = await searchParams;
  const [listing, categories] = await Promise.all([getGuestListing(token), getCategories()]);
  if (!listing) {
    return <div className="mx-auto max-w-lg px-4 pt-14"><h1 className="text-3xl font-extrabold">Länken gäller inte längre</h1><p className="mb-6 mt-3 text-muted">Den kan vara för gammal, eller så har annonsen flyttats till ett konto.</p><Link href="/logga-in" className="btn">Logga in</Link></div>;
  }
  if (andra) return <div className="wrap pt-8 lg:pt-12"><ListingFormLoader categories={categories} initial={listing} initialImages={[]} userEmail={null} guestToken={token} /></div>;
  const decision = await getGuestDecision(token);
  const open = !["removed", "hidden"].includes(listing.status);
  return (
    <div className="wrap max-w-3xl pt-8 lg:pt-12">
      {ny && <p role="status" className="mb-6 flex gap-3 rounded-2xl bg-tint p-4 font-semibold"><Check aria-hidden className="shrink-0 text-primary" /> Annonsen är publicerad. Spara adressen till den här sidan, det är så du ändrar annonsen.</p>}
      <p className="text-muted">{states[listing.status]}{listing.status === "published" && listing.expires_at && ` till ${formatDate(listing.expires_at)}`}</p>
      <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">{listing.title}</h1>
      <p className="mb-6 mt-2 text-lg text-muted">{priceLabel(listing)}, {listing.city}</p>
      {decision && (listing.status === "hidden" || decision.appeal) && (
        <div className="mb-8 space-y-5">
          {listing.status === "hidden" && <p className="panel"><strong>Varför:</strong> {decision.reason} <Link href="/regler" className="link">Läs reglerna</Link></p>}
          {decision.appeal ? <AppealStatus appeal={decision.appeal} answer={decision.appeal_answer} granted={decision.granted} /> : <AppealForm send={guestAppeal.bind(null, token)} />}
        </div>
      )}
      {open && <StatusActions id={listing.id} status={listing.status} guestToken={token} />}
      {listing.status === "completed" && listing.kind === "seek" && <p className="mt-4 text-muted">Uppdraget visas som anonymt exempel i sex månader, utan dina bilder och kontaktuppgifter. Ta bort annonsen om du inte vill det.</p>}
      {listing.status === "published" && <p className="mt-6"><Link href={listingHref(listing, categories)} className="link">Visa annonsen</Link></p>}
      <div className="panel mt-10"><h2 className="text-xl font-bold">Vill du kunna chatta och få svar i appen?</h2><p className="mb-5 mt-2 text-muted">Skapa ett konto med samma e-postadress som annonsen, så följer den med dit.</p><Link href="/skapa-konto" className="btn-quiet">Skapa konto</Link></div>
    </div>
  );
}