import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPinned, Plus } from "lucide-react";
import { ListingCard } from "@/components/listing-card";
import { getIndexLimit, getLandingCounts, sumBy } from "@/lib/landing";
import { getCategories, searchListings } from "@/lib/listings";
import { priceLabel, priceRange, searchHref, type Category } from "@/lib/shared";

type Target = { kategori?: string; ort?: string };

async function load({ kategori, ort }: Target) {
  const [categories, counts, limit] = await Promise.all([getCategories(), getLandingCounts(), getIndexLimit()]);
  const category = kategori ? categories.find((c) => c.slug === kategori && !c.parent_id) : undefined;
  if (kategori && !category) return null;
  const rows = counts.filter((c) => (!category || c.category === category.slug) && (!ort || c.city_slug === ort));
  const city = ort ? counts.find((c) => c.city_slug === ort)?.city : undefined;
  if (ort && !city) return null;
  return { categories, counts, limit, category, city, total: rows.reduce((sum, r) => sum + Number(r.n), 0) };
}
const heading = (category?: Category, city?: string) => `${category?.name ?? "Hjälp i vardagen"}${city ? ` i ${city}` : ""}`;
const path = ({ kategori, ort }: Target) => (kategori ? `/${kategori}${ort ? `/${ort}` : ""}` : `/orter/${ort}`);

export async function landingMetadata(target: Target): Promise<Metadata> {
  const page = await load(target);
  if (!page) return { title: "Sidan finns inte", robots: { index: false } };
  const { category, city, total, limit } = page;
  const title = heading(category, city);
  return {
    title,
    description: `${total} ${total === 1 ? "annons" : "annonser"} från privatpersoner${city ? ` i ${city}` : ""}. ${category?.description ?? "Hitta någon som kan hjälpa till, eller hjälp någon själv."}`,
    alternates: { canonical: path(target) },
    // Tunna sidor ska inte in i Google.
    robots: total < limit ? { index: false } : undefined,
    openGraph: { title, url: path(target), locale: "sv_SE", siteName: "Fixli", images: category?.image ?? undefined },
  };
}

export async function LandingPage(target: Target) {
  const page = await load(target);
  if (!page) notFound();
  const { categories, counts, limit, category, city, total } = page;
  const { listings } = await searchListings({ kategori: category ? [category.slug] : [] }, categories, 24, target.ort);
  const seeks = listings.filter((l) => l.kind === "seek").length;
  const range = priceRange(listings, "fixed");
  const cities = [...sumBy(counts.filter((c) => !category || c.category === category.slug), (c) => c.city_slug).values()].filter((c) => c.n >= limit && c.city_slug !== target.ort).sort((a, b) => b.n - a.n).slice(0, 16);
  const others = [...sumBy(counts.filter((c) => !target.ort || c.city_slug === target.ort), (c) => c.category).values()].filter((c) => c.category !== category?.slug).sort((a, b) => b.n - a.n).slice(0, 12);
  const children = categories.filter((c) => c.parent_id === category?.id);
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fixli.se";
  const questions = [
    { q: `Vad kostar ${category ? category.name.toLowerCase() : "hjälp"}${city ? ` i ${city}` : ""}?`, a: range ? `Bland annonserna med fast pris här ligger de flesta mellan ${priceLabel({ price_type: "fixed", price_amount: range.low })} och ${priceLabel({ price_type: "fixed", price_amount: range.high })}. Ni kommer själva överens om priset.` : "Ni kommer själva överens om priset. Det kan vara en fast summa, ett timpris eller en gentjänst." },
    { q: "Hur kontaktar jag någon?", a: "Skapa ett konto och svara på annonsen. Ni kan chatta utan att lämna ut telefonnummer." },
    { q: "Hur betalar man?", a: "Direkt till varandra, när jobbet är gjort. Fixli hanterar inga betalningar. Betala aldrig i förskott till någon du inte känner." },
    ...(category?.requires_license ? [{ q: "Krävs det behörighet?", a: "Ja, för en del arbeten. Fasta elinstallationer och vissa arbeten med vatten och avlopp får bara göras av den som har rätt behörighet." }] : []),
  ];
  const crumbs = [{ "@type": "ListItem", position: 1, name: "Fixli", item: site }, { "@type": "ListItem", position: 2, name: heading(category, city), item: site + path(target) }];
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs }).replaceAll("<", "\\u003c") }} />
      <div className="bg-tint">
        <div className="wrap grid items-center gap-8 py-10 md:grid-cols-[1.3fr_1fr] lg:py-14">
          <div>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">{heading(category, city)}</h1>
            <p className="mt-4 max-w-xl text-lg text-muted">{category?.description ?? `Se vad grannarna i ${city} behöver hjälp med, och vad de kan hjälpa till med.`} {total > 0 && `Just nu finns ${total} ${total === 1 ? "annons" : "annonser"}${seeks && seeks < listings.length ? `, både från dem som söker och dem som erbjuder hjälp` : ""}.`}</p>
            <div className="mt-6 flex flex-wrap gap-3"><Link href={searchHref({ kategori: category ? [category.slug] : [], plats: city })} className="btn"><MapPinned size={20} aria-hidden /> Visa på kartan</Link><Link href="/skapa" className="btn-quiet"><Plus size={20} aria-hidden /> Skapa annons</Link></div>
          </div>
          <Image src={category?.image ?? "/bilder/grannar.webp"} alt="" width={800} height={600} priority sizes="(min-width: 768px) 420px, 100vw" className="aspect-4/3 w-full rounded-3xl object-cover" />
        </div>
      </div>
      <div className="wrap space-y-14 pt-12">
        {children.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Vanliga uppdrag">{children.map((c) => <li key={c.id}><Link href={searchHref({ kategori: [c.slug], plats: city })} className="chip">{c.name}</Link></li>)}</ul>}
        <section><h2 className="mb-5 text-2xl font-bold">{listings.length ? "Annonser just nu" : "Inga annonser just nu"}</h2>
          {listings.length ? <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul> : <p className="text-lg text-muted">Bli först med att lägga upp något här.</p>}
        </section>
        <section><h2 className="mb-2 text-2xl font-bold">Vanliga frågor</h2><dl className="divide-y divide-line">{questions.map(({ q, a }) => <div key={q} className="grid gap-1 py-5 md:grid-cols-[1fr_1.6fr] md:gap-8"><dt className="text-lg font-bold">{q}</dt><dd className="text-muted">{a}</dd></div>)}</dl></section>
        {category && cities.length > 0 && <section><h2 className="mb-4 text-2xl font-bold">{category.name} på fler orter</h2><ul className="flex flex-wrap gap-2">{cities.map((c) => <li key={c.city_slug}><Link href={`/${category.slug}/${c.city_slug}`} className="chip">{c.city}</Link></li>)}</ul></section>}
        {others.length > 0 && <section><h2 className="mb-4 text-2xl font-bold">Annat{city ? ` i ${city}` : ""}</h2><ul className="flex flex-wrap gap-2">{others.map((c) => <li key={c.category}><Link href={city && c.n >= limit ? `/${c.category}/${target.ort}` : `/${c.category}`} className="chip">{categories.find((x) => x.slug === c.category)?.name}</Link></li>)}</ul></section>}
      </div>
    </div>
  );
}