import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { MapPinned, Plus } from "lucide-react";
import { ListingCard } from "@/components/listing-card";
import { film, filmData } from "@/lib/film";
import { getIndexLimit, getLandingCounts, sumBy } from "@/lib/landing";
import { getCategories, searchListings } from "@/lib/listings";
import { priceLabel, priceRange } from "@/lib/shared";
import { site } from "@/lib/site";

const title = "Småjobb nära dig: få hjälp eller hjälp till";
const description = "Hitta hjälp med småjobb där du bor, eller ta ett själv. Gräsklippning, flytthjälp, montering och annat mellan privatpersoner. Gratis att lägga upp.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/smajobb" },
  openGraph: { title, description, url: "/smajobb", siteName: "Fixli", locale: "sv_SE", type: "website", images: [{ url: "/bilder/smajobb-delning.jpg", width: 1200, height: 630, alt: "Fixli: omdömen, karta och en person som letar hjälp på datorn" }] },
  twitter: { card: "summary_large_image" },
};

const data = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebPage", "@id": `${site}/smajobb`, url: `${site}/smajobb`, name: title, description, inLanguage: "sv-SE", isPartOf: { "@type": "WebSite", name: "Fixli", url: site }, primaryImageOfPage: `${site}/bilder/smajobb-nara-dig.webp` },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Fixli", item: site }, { "@type": "ListItem", position: 2, name: "Småjobb", item: `${site}/smajobb` }] },
    filmData,
  ],
};

const steps = [
  ["Beskriv vad du behöver hjälp med", "Skriv en mening, till exempel \"klippa gräset i Höganäs på lördag, 300 kr\". Fixli fyller i annonsen åt dig och frågar bara efter det som saknas."],
  ["Välj datum och tid", "En viss dag, så snart som möjligt eller när det passar. Behöver du hjälp varje vecka går det också bra."],
  ["Klart, annonsen är uppe", "Den syns på kartan för dem som bor i närheten. Du läser svaren och omdömena och väljer själv vem som får komma."],
];

const examples: [string, string][] = [
  ["tradgard-utemiljo", "Klippa gräset, rensa ogräs, forma häcken eller skotta snö."],
  ["flytt-transport", "Bära en soffa, låna ett par armar vid flytten eller köra till återvinningen."],
  ["montering", "Skruva ihop en garderob, en säng eller en hylla."],
  ["smafix", "Hänga upp tavlor och gardiner eller laga något som gått sönder."],
  ["djur-husdjur", "Rasta hunden på dagarna eller titta till katten i semestern."],
  ["it-teknik", "Få igång wifi, skrivaren eller den nya mobilen."],
  ["stad-hemvard", "Storstäda, tvätta eller stryka när tiden inte räcker till."],
  ["fonsterputs", "Få rena fönster inför våren eller en visning."],
];

const taxHref = "https://www.skatteverket.se/privat/skatter/arbeteochinkomst/inkomster/anlitaenprivatperson.4.d1afd3103d689ac2a80002439.html";

export default async function SmallJobsPage() {
  const [categories, counts, limit] = await Promise.all([getCategories(), getLandingCounts(), getIndexLimit()]);
  const [{ listings }, { listings: priced }] = await Promise.all([searchListings({ typ: "soker" }, categories, 6), searchListings({}, categories, 60)]);
  const range = priceRange(priced, "fixed");
  const cities = [...sumBy(counts, (c) => c.city_slug).values()].filter((c) => c.n >= limit).sort((a, b) => b.n - a.n).slice(0, 16);
  const questions: { q: string; a: React.ReactNode }[] = [
    { q: "Vad räknas som ett småjobb?", a: "Något som en person klarar på några timmar utan särskild behörighet, som att klippa gräs, bära möbler eller montera en hylla. Fasta elinstallationer och vissa arbeten med vatten och avlopp är inte småjobb. De kräver ett företag med rätt behörighet." },
    { q: "Vad kostar ett småjobb?", a: `${range ? `Bland annonserna med fast pris på Fixli ligger de flesta just nu mellan ${priceLabel({ price_type: "fixed", price_amount: range.low })} och ${priceLabel({ price_type: "fixed", price_amount: range.high })}. ` : ""}Ni bestämmer själva. Det kan vara ett fast pris, ett timpris eller en gentjänst. Fixli tar ingen avgift och ingen del av pengarna.` },
    { q: "Behöver jag ett konto?", a: "Inte för att lägga upp en annons, då räcker din e-post. För att svara på andras annonser, chatta och lämna omdömen behöver du ett gratis konto. Du ska vara minst 18 år." },
    { q: "Hur vet jag att personen går att lita på?", a: "Läs omdömena och profilen, och ställ frågor i chatten innan ni bestämmer er. Betala först när jobbet är gjort. Din adress visas aldrig på kartan, bara ett ungefärligt område." },
    { q: "Måste man skatta för småjobb?", a: <>Oftast ja. Betalar du en privatperson mellan 1 000 och 9 999 kronor på ett år sköter den som hjälpt dig sin egen skatt. Från 10 000 kronor ska du som betalar dra skatt och betala arbetsgivaravgifter. Läs mer hos <a href={taxHref} target="_blank" rel="noopener" className="link">Skatteverket</a> eller i vår guide om att <Link href="/tjana-pengar-lagligt" className="link">tjäna pengar lagligt</Link>.</> },
    { q: "Kan jag få rutavdrag när en privatperson hjälper mig?", a: "Ja, i vissa fall. Är det ett rutarbete, och du redovisar arbetsgivaravgifter i en förenklad arbetsgivardeklaration, kan du få en skattereduktion som motsvarar avgiften. Det vanliga avdraget direkt på fakturan kräver att du anlitar någon med F-skatt." },
  ];
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll("<", "\\u003c") }} />
      <div className="bg-tint">
        <div className="wrap grid items-center gap-8 py-10 md:grid-cols-[1.1fr_1fr] lg:gap-12 lg:py-16">
          <div>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl lg:text-[3.4rem]">Småjobb nära dig</h1>
            <p className="mt-4 max-w-xl text-pretty text-lg text-muted">Få hjälp med det som blivit liggande, eller hjälp någon i närheten en stund. På Fixli lägger privatpersoner upp småjobb gratis och kommer överens direkt med varandra.</p>
            <div className="mt-6 flex flex-wrap gap-3"><Link href="/skapa" className="btn"><Plus size={20} aria-hidden /> Lägg upp ett småjobb</Link><Link href="/sok?typ=soker" className="btn-quiet"><MapPinned size={20} aria-hidden /> Hitta småjobb på kartan</Link></div>
          </div>
          <Image src="/bilder/smajobb-nara-dig.webp" alt="Kvinna med dator i knät som läser omdömen om hjälpare, bredvid en mobil med Fixlis karta" width={1200} height={800} priority sizes="(min-width: 768px) 520px, 100vw" className="h-auto w-full rounded-3xl" />
        </div>
      </div>

      <div className="wrap space-y-20 pt-16">
        <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14" aria-labelledby="lagg-upp">
          <div className="mx-auto flex w-full max-w-lg overflow-hidden rounded-3xl">
            <Image src="/bilder/smajobb-steg-1.webp" alt="Steg 1: beskriv vad du behöver hjälp med. Steg 2: välj datum och tid." width={640} height={1187} sizes="(min-width: 1024px) 256px, 50vw" className="h-auto w-1/2" />
            <Image src="/bilder/smajobb-steg-2.webp" alt="Steg 3: grattis, uppdraget är upplagt." width={640} height={1187} sizes="(min-width: 1024px) 256px, 50vw" className="h-auto w-1/2" />
          </div>
          <div>
            <h2 id="lagg-upp" className="text-2xl font-bold sm:text-3xl">Så lägger du upp ett småjobb</h2>
            <ol className="mt-6 space-y-6">
              {steps.map(([name, text], i) => (
                <li key={name} className="flex gap-4">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary">{i + 1}</span>
                  <div><h3 className="text-lg font-bold">{name}</h3><p className="mt-1 text-muted">{text}</p></div>
                </li>
              ))}
            </ol>
            <Link href="/skapa" className="btn mt-7">Beskriv ditt småjobb</Link>
          </div>
        </section>

        <section aria-labelledby="exempel">
          <h2 id="exempel" className="text-2xl font-bold sm:text-3xl">Småjobb som folk behöver hjälp med</h2>
          <ul className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2">
            {examples.map(([slug, text]) => {
              const category = categories.find((c) => c.slug === slug);
              return category && (
                <li key={slug} className="flex items-center gap-4">
                  <Image src={category.image ?? "/kategorier/ovrigt.webp"} alt="" width={96} height={96} sizes="96px" className="size-20 shrink-0 rounded-2xl object-cover sm:size-24" />
                  <div><h3 className="text-lg font-bold"><Link href={`/${slug}`} className="hover:text-primary hover:underline">{category.name}</Link></h3><p className="mt-0.5 text-muted">{text}</p></div>
                </li>
              );
            })}
          </ul>
        </section>

        {listings.length > 0 && (
          <section aria-labelledby="just-nu">
            <h2 id="just-nu" className="mb-5 text-2xl font-bold sm:text-3xl">Småjobb att ta just nu</h2>
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>
            <Link href="/sok?typ=soker" className="btn-quiet mt-6">Visa alla på kartan</Link>
          </section>
        )}

        <section className="grid items-center gap-8 rounded-3xl bg-tint p-6 sm:grid-cols-[auto_1fr] sm:gap-12 sm:p-10 lg:px-16" aria-labelledby="film">
          <video controls muted playsInline preload="none" poster={film.poster} width={1080} height={1920} aria-label={film.title} aria-describedby="film-text" className="mx-auto aspect-9/16 h-auto w-56 rounded-3xl bg-white shadow-xl shadow-primary/15 lg:w-64">
            <source src={film.src} type="video/mp4" />
          </video>
          <div>
            <h2 id="film" className="text-2xl font-bold sm:text-3xl">Fixli på åtta sekunder</h2>
            <p id="film-text" className="mt-3 max-w-xl text-lg text-muted">Någon söker på gräsklippning. En kartnål landar i mobilen, och fram flyger allt som behövs: skruvmejsel, hammare, pensel och borste. Till slut blir det Fixli.</p>
            <p className="mt-3 max-w-xl text-lg text-muted">Så enkelt är det tänkt att vara. Du skriver vad du behöver, och någon i närheten har verktygen och en stund över. Filmen har inget ljud.</p>
          </div>
        </section>

        <section aria-labelledby="ta-smajobb" className="max-w-3xl">
          <h2 id="ta-smajobb" className="text-2xl font-bold sm:text-3xl">Vill du ta småjobb själv?</h2>
          <p className="mt-3 text-lg text-muted">Du behöver inget företag för att hjälpa en granne då och då. Sök på kartan där du bor, svara på det du klarar av och kom överens om tid och pris i chatten. Efteråt får du ett omdöme som gör det lättare att få nästa.</p>
          <p className="mt-3 text-lg text-muted">Du kan också berätta vad du är bra på, så hittar de som behöver hjälp dig. Rita gärna ett område på kartan, så säger vi till när det dyker upp något nytt.</p>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1"><Link href="/bevakningar/ny" className="link inline-flex min-h-11 items-center">Bevaka småjobb i ditt område</Link><Link href="/tjana-pengar-lagligt" className="link inline-flex min-h-11 items-center">Så gör du med skatten</Link></p>
        </section>

        {cities.length > 0 && <section aria-labelledby="orter"><h2 id="orter" className="mb-4 text-2xl font-bold sm:text-3xl">Småjobb på din ort</h2><ul className="flex flex-wrap gap-2">{cities.map((c) => <li key={c.city_slug}><Link href={`/orter/${c.city_slug}`} className="chip">{c.city}</Link></li>)}</ul></section>}

        <section aria-labelledby="fragor">
          <h2 id="fragor" className="mb-2 text-2xl font-bold sm:text-3xl">Vanliga frågor om småjobb</h2>
          <dl className="divide-y divide-line">{questions.map(({ q, a }) => <div key={q} className="grid gap-1 py-5 md:grid-cols-[1fr_1.6fr] md:gap-8"><dt className="text-lg font-bold">{q}</dt><dd className="text-muted">{a}</dd></div>)}</dl>
          <p className="mt-2 text-sm text-muted">Uppgifterna om skatt är hämtade från Skatteverket i december 2026. Kontrollera alltid vad som gäller för dig.</p>
        </section>
      </div>
    </div>
  );
}