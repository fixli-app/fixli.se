import Image from "next/image";
import Link from "next/link";
import { Banknote, CalendarCheck, CircleCheckBig, MapPin, MapPinned, Plus } from "lucide-react";
import { ListingCard } from "@/components/listing-card";
import { Crumbs, MoreLinks } from "@/components/listing-links";
import { searchListings, type Example } from "@/lib/listings";
import { listingHref, mainCategory, placedTitle, PRICE_TYPES, priceLabel, searchHref, type Category } from "@/lib/shared";

// Ett avslutat uppdrag. Går inte att svara på, utan leder vidare till dem som söker hjälp just nu.
export async function ExamplePage({ example, categories }: { example: Example; categories: Category[] }) {
  const main = mainCategory(categories, example.category_id);
  const kategori = main ? [main.slug] : [];
  const [near, wide] = await Promise.all([
    searchListings({ kategori, typ: "soker" }, categories, 6, example.city_slug),
    searchListings({ kategori, typ: "soker" }, categories, 6),
  ]);
  const similar = [...new Map([...near.listings, ...wide.listings].map((l) => [l.id, l])).values()].slice(0, 6);
  const month = new Date(`${example.ended_month}-15T12:00:00Z`).toLocaleDateString("sv-SE", { month: "long", year: "numeric", timeZone: "UTC" });
  const facts = [
    { Icon: Banknote, label: "Ersättning", value: priceLabel(example), note: PRICE_TYPES[example.price_type] },
    { Icon: MapPin, label: "Var", value: example.city, note: "" },
    { Icon: CalendarCheck, label: "Avslutat", value: month, note: "" },
  ];
  return (
    <div className="wrap pt-5 lg:pt-8">
      <Crumbs main={main} city={example.city} citySlug={example.city_slug} title={example.title} path={listingHref(example, categories)} />
      <div className="mt-4 grid items-start gap-8 lg:grid-cols-[1fr_23rem] lg:gap-12">
        <article className="min-w-0">
          <Image src={main?.image ?? "/kategorier/ovrigt.webp"} alt="" width={800} height={600} priority sizes="(min-width: 1024px) 720px, 100vw" className="aspect-16/9 w-full rounded-3xl object-cover grayscale-[60%] sm:aspect-21/9" />
          <p className="mt-6"><span className="inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-1.5 text-sm font-bold text-page"><CircleCheckBig size={17} aria-hidden /> Avslutat</span></p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{placedTitle(example.title, example.city)}</h1>
          <p className="mt-3 max-w-prose text-lg text-muted">Uppdraget är avslutat och går inte att svara på. Det ligger kvar en tid som exempel, utan namn, bilder och kontaktuppgifter.</p>
          <dl className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
            {facts.map(({ Icon, label, value, note }) => (
              <div key={label} className="flex gap-3 bg-surface p-4">
                <Icon size={22} aria-hidden className="mt-0.5 shrink-0 text-primary" />
                <div className="min-w-0"><dt className="text-sm text-muted">{label}</dt><dd className="break-words font-bold leading-snug">{value}</dd>{note && note !== value && <dd className="mt-0.5 text-sm text-muted">{note}</dd>}</div>
              </div>
            ))}
          </dl>
          {example.description && (<><h2 className="mt-9 text-xl font-bold">Det här gällde det</h2><p className="mt-3 max-w-prose break-words text-lg leading-relaxed">{example.description}</p></>)}
        </article>
        <aside className="panel lg:sticky lg:top-24">
          <h2 className="text-xl font-bold">Behöver du hjälp med något liknande?</h2>
          <p className="mb-5 mt-2 text-muted">Skriv vad det gäller, så ser de som bor i närheten din annons. Det är gratis.</p>
          <div className="space-y-3">
            <Link href="/skapa" className="btn w-full"><Plus size={20} aria-hidden /> Skapa annons</Link>
            <Link href={searchHref({ typ: "soker", kategori })} className="btn-quiet w-full"><MapPinned size={20} aria-hidden /> Visa lediga uppdrag</Link>
          </div>
        </aside>
      </div>
      {similar.length > 0 && (
        <section className="mt-14" aria-labelledby="liknande">
          <h2 id="liknande" className="mb-5 text-2xl font-bold">Liknande uppdrag som är lediga nu</h2>
          <ul className="grid gap-4 md:grid-cols-2">{similar.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>
        </section>
      )}
      <MoreLinks main={main} city={example.city} citySlug={example.city_slug} />
    </div>
  );
}
