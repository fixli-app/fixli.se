import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Banknote, CalendarDays, Clock3, Flag, MapPin, Pencil, TriangleAlert, UserRound, Zap } from "lucide-react";
import { ExamplePage } from "@/components/example-page";
import { Crumbs, MoreLinks } from "@/components/listing-links";
import { KindBadge, ListingCard, OngoingBadge } from "@/components/listing-card";
import { AvailabilityGrid } from "@/components/availability";
import { SaveButton } from "@/components/favorites";
import { Gallery } from "@/components/gallery";
import { PersonLine, Rating } from "@/components/person";
import { ListingReply, ReportButton } from "@/components/social";
import { StaffTools } from "@/components/staff-tools";
import { AreaMap, ContactBox, ShareButton } from "@/components/listing-parts";
import { getCategories, getExample, getListing, getTaken, searchListings } from "@/lib/listings";
import {
  ageLabel, formatDate, hasAvailability, KINDS, listingHref, mainCategory, placedTitle, PRICE_TYPES, priceLabel, replyLabel, searchHref, searchTitle, shorten, timingLabel, TIMINGS,
} from "@/lib/shared";
import { getProfile } from "@/lib/social";
import { getUser } from "@/lib/supabase";
import { site } from "@/lib/site";

export type ListingParams = Promise<{ kategori: string; ort: string; annons: string }>;

const shortIdOf = async (params: ListingParams) => /(?:^|-)([a-z0-9]{8})$/.exec((await params).annons)?.[1];
async function load(params: ListingParams) {
  const shortId = await shortIdOf(params);
  return shortId ? getListing(shortId) : null;
}
async function loadExample(params: ListingParams) {
  const shortId = await shortIdOf(params);
  return shortId ? getExample(shortId) : null;
}
async function loadTaken(params: ListingParams) {
  const shortId = await shortIdOf(params);
  return shortId ? getTaken(shortId) : null;
}

// Det andra ser när någon redan är vald.
async function TakenPage({ category, city }: { category: string; city: string }) {
  const categories = await getCategories();
  const main = mainCategory(categories, categories.find((c) => c.slug === category)?.id ?? null);
  const { listings } = await searchListings({ kategori: main ? [main.slug] : [], typ: "soker" }, categories, 4, city);
  return (
    <div className="wrap max-w-4xl pt-14">
      <OngoingBadge />
      <h1 className="mt-4 text-3xl font-extrabold sm:text-4xl">Någon är redan vald</h1>
      <p className="mb-7 mt-3 max-w-lg text-lg text-muted">Uppdraget pågår och visas bara för dem det gäller. Blir det inget av öppnas det för alla igen.</p>
      <Link href={searchHref({ typ: "soker", kategori: main ? [main.slug] : [] })} className="btn">Visa lediga uppdrag</Link>
      {listings.length > 0 && <ul className="mt-12 grid gap-4 md:grid-cols-2">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>}
    </div>
  );
}

export async function listingMetadata(params: ListingParams): Promise<Metadata> {
  const [listing, categories] = await Promise.all([load(params), getCategories()]);
  const serviceOf = (id: number | null) => categories.find((c) => c.id === id)?.name;
  if (!listing) {
    const example = await loadExample(params);
    if (!example) return { title: (await loadTaken(params)) ? "Uppdraget pågår" : "Annonsen finns inte", robots: { index: false } };
    const title = `Avslutat: ${searchTitle(example.title, example.city, serviceOf(example.category_id))}`;
    const description = shorten(`Avslutat uppdrag i ${example.city}: ${serviceOf(example.category_id)}, ${priceLabel(example)}. ${example.description}`, 155);
    const url = listingHref(example, categories);
    return {
      title, description, alternates: { canonical: url }, robots: example.indexable ? undefined : { index: false },
      openGraph: { type: "website", locale: "sv_SE", siteName: "Fixli", title, description, url, images: [{ url: `/api/delning/${example.short_id}`, width: 1200, height: 630, alt: example.title }] },
      twitter: { card: "summary_large_image" },
    };
  }
  const description = shorten(`${KINDS[listing.kind]} i ${listing.city}: ${serviceOf(listing.category_id)}, ${priceLabel(listing)}. ${listing.description}`, 155);
  const url = listingHref(listing, categories);
  const image = { url: `/api/delning/${listing.short_id}`, width: 1200, height: 630, alt: listing.title };
  const live = listing.status === "published" && listing.review_state === "clear";
  return {
    title: searchTitle(listing.title, listing.city, serviceOf(listing.category_id)),
    description,
    alternates: { canonical: url },
    // Korta annonser säger för lite för att vara till nytta i en sökmotor.
    robots: live && !listing.taken && listing.indexable ? undefined : { index: false },
    openGraph: { type: "website", locale: "sv_SE", siteName: "Fixli", title: listing.title, description, url, images: [image] },
    twitter: { card: "summary_large_image" },
  };
}

export async function ListingPage({ params, base }: { params: ListingParams; base: "uppdrag" | "erbjuds" }) {
  const listing = await load(params);
  if (!listing) {
    const example = await loadExample(params);
    if (example) {
      const categories = await getCategories();
      const path = listingHref(example, categories);
      const { kategori, ort, annons } = await params;
      // Rubriken kan ha bytts ut, och då stämmer inte den gamla adressen.
      if (path !== `/${base}/${kategori}/${ort}/${annons}`) permanentRedirect(path);
      return <ExamplePage example={example} categories={categories} />;
    }
    const taken = await loadTaken(params);
    if (!taken) notFound();
    return <TakenPage {...taken} />;
  }
  const [categories, user, route] = await Promise.all([getCategories(), getUser(), params]);
  const path = listingHref(listing, categories);
  if (path !== `/${base}/${route.kategori}/${route.ort}/${route.annons}`) permanentRedirect(path);

  const category = categories.find((c) => c.id === listing.category_id);
  const main = mainCategory(categories, listing.category_id);
  const profile = listing.owner && await getProfile(listing.owner.id);
  const reply = replyLabel(profile?.reply_minutes ?? listing.poster?.reply_minutes ?? null);
  const photos = listing.images.filter((i) => i.path && i.state === "clear");
  const typ = listing.kind === "seek" ? "soker" : "erbjuder";
  const opposite = listing.kind === "seek" ? "erbjuder" : "soker";
  const near = { lat: listing.lat, lng: listing.lng, radie: 50, sort: "narmast" as const, kategori: main ? [main.slug] : [] };
  const [similar, matches] = await Promise.all([
    searchListings({ ...near, typ }, categories, 5),
    searchListings({ ...near, typ: opposite }, categories, 4),
  ]);
  const near50 = similar.listings.filter((l) => l.id !== listing.id).slice(0, 4);
  // Finns inget i närheten visas liknande från resten av landet, så att varje sida leder vidare.
  const others = near50.length ? near50 : (await searchListings({ typ, kategori: near.kategori }, categories, 5)).listings.filter((l) => l.id !== listing.id).slice(0, 4);

  const live = listing.status === "published" && listing.review_state === "clear";
  const data: object[] = [];
  if (live && listing.kind === "offer") {
    data.push({
      "@context": "https://schema.org",
      "@type": "Service",
      name: listing.title,
      description: listing.description,
      serviceType: category?.name,
      areaServed: { "@type": "City", name: listing.city },
      url: site + path,
      ...(listing.price_amount && { offers: { "@type": "Offer", price: listing.price_amount, priceCurrency: "SEK" } }),
    });
  }

  const facts = [
    { Icon: Banknote, label: "Ersättning", value: listing.price_type === "swap" ? listing.swap_offer ?? "Gentjänst" : priceLabel(listing), note: PRICE_TYPES[listing.price_type] },
    { Icon: CalendarDays, label: "När", value: timingLabel(listing), note: TIMINGS[listing.timing] },
    { Icon: MapPin, label: "Var", value: listing.city, note: "Ungefärligt område på kartan" },
  ];

  return (
    <div className="wrap pt-5 lg:pt-8">
      {data.map((item, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(item).replaceAll("<", "\\u003c") }} />
      ))}
      <Crumbs main={main} city={listing.city} citySlug={listing.city_slug} title={listing.title} path={path} />

      {!live && (
        <p role="status" className="mt-4 flex items-center gap-3 rounded-2xl bg-seek-tint p-4 font-semibold">
          <TriangleAlert aria-hidden className="shrink-0 text-seek" />
          {listing.review_state === "pending" ? "Annonsen granskas och syns bara för dig tills den är godkänd."
            : listing.kind === "seek" && ["completed", "expired"].includes(listing.status) ? "Uppdraget är avslutat. Andra ser ett anonymt exempel, utan ditt namn, dina bilder och kontaktuppgifter."
            : "Annonsen är inte publicerad. Bara du kan se den."}
        </p>
      )}

      {live && listing.taken && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-tint p-4"><OngoingBadge /> {listing.is_owner || listing.my_interest === "accepted" ? "Bara ni som är med ser innehållet. När alla har markerat det som klart försvinner det." : "Någon är vald, så innehållet är dolt för andra."}</p>
      )}

      <div className="mt-4 grid items-start gap-8 lg:grid-cols-[1fr_23rem] lg:gap-12">
        <article className="min-w-0">
          {photos.length ? <Gallery images={photos} title={listing.title} /> : (
          <div className="relative overflow-hidden rounded-3xl">
            <Image src={main?.image ?? "/kategorier/ovrigt.webp"} alt="" width={800} height={600} priority sizes="(min-width: 1024px) 720px, 100vw" className="aspect-16/9 w-full object-cover sm:aspect-21/9" />
            <span className="absolute bottom-3 left-3 rounded-full bg-black/65 px-3 py-1.5 text-xs font-semibold text-white">Bilden visar kategorin {main?.name}</span>
          </div>
          )}
          {listing.is_owner && listing.images.some((i) => i.state === "pending") && <p role="status" className="mt-3 rounded-2xl bg-seek-tint p-3.5 text-sm font-semibold">Dina bilder granskas och visas för andra när de är godkända.</p>}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <KindBadge kind={listing.kind} />
            {listing.urgent && <span className="flex items-center gap-1 text-sm font-bold text-seek"><Zap size={16} aria-hidden fill="currentColor" /> Brådskande</span>}
            {listing.published_at && <time dateTime={listing.published_at} className="text-sm text-muted">{ageLabel(listing.published_at)}</time>}
          </div>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{placedTitle(listing.title, listing.city)}</h1>

          <dl className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
            {facts.map(({ Icon, label, value, note }) => (
              <div key={label} className="flex gap-3 bg-surface p-4">
                <Icon size={22} aria-hidden className="mt-0.5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="break-words font-bold leading-snug">{value}</dd>
                  {note !== value && <dd className="mt-0.5 text-sm text-muted">{note}</dd>}
                </div>
              </div>
            ))}
          </dl>

          <h2 className="mt-9 text-xl font-bold">Om {listing.kind === "seek" ? "uppdraget" : "hjälpen"}</h2>
          <p className="mt-3 max-w-prose whitespace-pre-line break-words text-lg leading-relaxed">{listing.description}</p>
          {category?.requires_license && (
            <p className="mt-6 flex gap-3 rounded-2xl bg-seek-tint p-4">
              <TriangleAlert aria-hidden className="shrink-0 text-seek" />
              Vissa jobb i den här kategorin får bara göras av den som har behörighet. Fråga alltid innan ni börjar.
            </p>
          )}

          {listing.kind === "offer" && profile && hasAvailability(profile.availability) && (
            <section className="mt-9 max-w-xl"><h2 className="mb-3 text-xl font-bold">{profile.display_name} brukar kunna</h2><AvailabilityGrid value={profile.availability} /></section>
          )}

          <h2 className="mt-9 text-xl font-bold">Området</h2>
          <p className="mb-4 mt-1 text-muted">Ringen visar ungefär var i {listing.city} det är. Den exakta adressen visas inte här.</p>
          <AreaMap lat={listing.lat} lng={listing.lng} />
        </article>

        <aside id="kontakt" className="panel scroll-mt-24 lg:sticky lg:top-24">
          <p className="text-3xl font-extrabold">{priceLabel(listing)}</p>
          <div className="my-5 border-y border-line py-4">{listing.poster && !user ? (
              <div className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-full bg-tint text-primary"><UserRound size={24} aria-hidden /></span>
                <div><p className="font-bold">Privatperson i {listing.city}</p><Rating person={listing.poster} /></div>
              </div>
            ) : <PersonLine person={listing.owner} missing="Privatperson utan konto" />}
            {reply && <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Clock3 size={16} aria-hidden /> {reply}</p>}
          </div>
          {listing.is_owner ? (
            <div className="space-y-3">
              <p className="text-muted">Det här är din annons{!listing.taken && listing.expires_at && `. Den ligger uppe till ${formatDate(listing.expires_at)}`}.</p>
              {!listing.taken && <Link href={`/skapa?id=${listing.id}`} className="btn w-full"><Pencil size={18} aria-hidden /> Redigera</Link>}
              <Link href={`/mina-annonser/${listing.id}`} className="btn-quiet w-full">Se vilka som svarat</Link>
            </div>
          ) : (
            <>
            {user && listing.owner && live && (!listing.taken || listing.my_interest === "accepted") && (
              <ListingReply id={listing.id} kind={listing.kind} name={listing.owner.display_name} priceType={listing.price_type} price={listing.price_amount} myInterest={listing.my_interest} />
            )}
            <ContactBox id={listing.id} name={listing.owner?.display_name ?? "annonsören"} available={listing.channels} signedIn={Boolean(user)} path={path} />
            </>
          )}
          <div className="mt-3 space-y-3">{!listing.is_owner && <SaveButton id={listing.id} label />}{!listing.taken && <ShareButton title={listing.title} />}</div>
          {!listing.is_owner && (
            <div className="mt-3 text-center">
              {user ? <ReportButton type="listing" target={listing.id} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted hover:text-ink hover:underline" />
                : <Link href={`/kontakt?annons=${listing.short_id}`} rel="nofollow" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-ink hover:underline"><Flag size={16} aria-hidden /> Rapportera</Link>}
            </div>
          )}
          {!listing.is_owner && user && <StaffTools choices={[{ type: "listing", id: listing.id, action: "reject" }, ...(listing.owner ? [{ type: "profile" as const, id: listing.owner.id, action: "suspend" as const }] : [])]} />}
        </aside>
      </div>

      {live && !listing.is_owner && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-4 border-t border-line bg-surface px-4 py-2.5 md:bottom-0 lg:hidden">
          <span className="min-w-0 truncate text-lg font-extrabold">{priceLabel(listing)}</span>
          <a href="#kontakt" className="btn shrink-0">Kontakta {listing.owner?.display_name ?? ""}</a>
        </div>
      )}

      {[
        { title: listing.kind === "seek" ? "De här kan hjälpa till i närheten" : "De här söker hjälp i närheten", list: matches.listings, typ: opposite as "soker" | "erbjuder", wide: false },
        { title: near50.length ? "Liknande annonser" : "Liknande annonser på andra orter", list: others, typ: typ as "soker" | "erbjuder", wide: !near50.length },
      ].filter((s) => s.list.length > 0).map((section) => (
        <section key={section.title} className="mt-14">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-2xl font-bold">{section.title}</h2>
            <Link href={searchHref({ typ: section.typ, ...(!section.wide && { plats: listing.city, radie: 50 }), kategori: main ? [main.slug] : [] })} className="link">Visa på kartan</Link>
          </div>
          <ul className="grid gap-4 md:grid-cols-2">
            {section.list.map((item) => <li key={item.id}><ListingCard listing={item} categories={categories} /></li>)}
          </ul>
        </section>
      ))}
      <MoreLinks main={main} city={listing.city} citySlug={listing.city_slug} />
    </div>
  );
}
