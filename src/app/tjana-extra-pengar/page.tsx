import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Eye, HandHeart, HeartHandshake, MapPinned, Plus } from "lucide-react";
import { CategoryRows, Questions, Steps } from "@/components/guide-parts";
import { ListingCard } from "@/components/listing-card";
import { getCategories, searchListings } from "@/lib/listings";
import { formatDate, mainCategory, priceLabel, priceRange } from "@/lib/shared";
import { site } from "@/lib/site";
import { incomeLimit, taxLinks } from "@/lib/tax";

const path = "/tjana-extra-pengar";
const title = "Tjäna extra pengar genom att hjälpa andra";
const description = "Tjäna extra pengar på att rasta hundar, klippa gräs eller bära en soffa åt någon nära dig. Så kommer du igång, gör rätt med skatten och undviker bluffar.";
const published = "2026-12-28";
const updated = "2026-12-28";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: path },
  openGraph: { title, description, url: path, siteName: "Fixli", locale: "sv_SE", type: "article", publishedTime: published, modifiedTime: updated, images: [{ url: "/bilder/tjana-extra-delning.jpg", width: 1200, height: 630, alt: title }] },
  twitter: { card: "summary_large_image" },
};

const data = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Article", headline: title, description, inLanguage: "sv-SE", datePublished: published, dateModified: updated, mainEntityOfPage: site + path, image: `${site}/bilder/tjana-extra-delning.jpg`,
      author: { "@type": "Organization", name: "Fixli", url: `${site}/om` },
      publisher: { "@type": "Organization", name: "Fixli", url: site, logo: { "@type": "ImageObject", url: `${site}/ikoner/512.png` } },
    },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Fixli", item: site }, { "@type": "ListItem", position: 2, name: "Tjäna extra pengar", item: site + path }] },
  ],
};

const reasons = [
  [HeartHandshake, "Ni får kontakt", "Du träffar någon som bor nära dig. Kanske börjar det med en soffa och slutar med att ni hejar på varandra."],
  [HandHeart, "Du väljer själv", "Ingen chef och inget schema. Du tar det du har lust och tid till, och tackar nej till resten."],
  [Eye, "Du ser att det gör nytta", "Hunden har fått gå ut. Gräset är klippt. Datorn fungerar igen. Någon blev glad, och du var orsaken."],
] as const;

const ideas: [string, string][] = [
  ["djur-husdjur", "Rasta hunden på lunchen eller mata katten under semestern. Passar dig som är hemma på dagarna."],
  ["tradgard-utemiljo", "Klippa gräs på sommaren, kratta löv på hösten och skotta snö på vintern. Behövs ofta fler gånger."],
  ["flytt-transport", "Bära en soffa eller köra till återvinningen. Har du släp kan du ta fler uppdrag."],
  ["montering", "Skruva ihop garderober och sängar. Bra om du gillar instruktioner som andra ger upp på."],
  ["it-teknik", "Få igång wifi, mobilen eller skrivaren åt någon. Tålamod räcker långt."],
  ["laxhjalp-lektioner", "Hjälpa till med matte, språk eller gitarr. En timme i veckan gör skillnad."],
  ["fonsterputs", "Putsa fönster inför våren. Du klarar dig med hink, skrapa och en trasa."],
  ["stad-hemvard", "Städa, stryka eller tvätta när någon annan inte hinner."],
  ["fordon-maskin", "Byta till vinterdäck, tvätta bilen eller laga en punktering på cykeln."],
  ["ovrigt", "Handla, köa eller hämta ett paket åt någon som inte hinner eller orkar."],
];

const steps = [
  ["Skapa ett gratis konto", "Lägg in en bild och skriv ett par rader om vad du är bra på. Folk väljer hellre någon de kan se."],
  ["Hitta något som passar", "Titta på kartan där du bor, eller rita ett område och få veta när det dyker upp något nytt."],
  ["Svara kort och tydligt", "Skriv att du kan, när du kan och vad du vill ha betalt. Kom överens i chatten innan du börjar."],
  ["Gör jobbet och få betalt", "Pengarna går direkt mellan er, Fixli tar ingenting. Be om ett omdöme, det gör nästa uppdrag lättare att få."],
];

const warnings = [
  ["Betala aldrig för att få ett jobb", "En riktig uppdragsgivare vill inte ha pengar av dig."],
  ["Skicka inte vidare pengar åt någon", "Den som tar emot och skickar pengar åt okända kan misstänkas för penningtvätt."],
  ["Lämna aldrig ut BankID, koder eller kortuppgifter", "De behövs inte för att klippa någons gräs."],
  ["Se upp med lätta jobb hemifrån", "Att få några tusen kronor för att gilla inlägg eller recensera varor är ett känt sätt att lura folk."],
];

// Kontrollerat på frilansfinans.se i december 2026. Beloppen kommer från deras kalkylator: ålder 25 till 66 år, 30 procent skatt och 6 procent avgift.
const agencyBenefits = [
  ["Inget eget företag", "Du får lön som på ett vanligt jobb. De skickar fakturan och betalar in skatt, moms och avgifter."],
  ["Försäkring ingår", "Du är försäkrad för olycksfall och om du råkar ha sönder något hos kunden."],
  ["Kunden kan få rutavdrag", "Vid till exempel städning och trädgårdsarbete betalar kunden bara halva arbetskostnaden. De sköter ansökan."],
  ["Du betalar bara när du använder det", "Kontot är gratis och utan bindningstid. Avgiften är 4 till 6 procent av det du fakturerar."],
];
const agencySteps = [
  ["Skapa ett gratis konto", "Det gör du i deras app eller på frilansfinans.se."],
  ["Registrera uppdraget innan du börjar", "Gör det innan du och kunden bestämmer priset, och berätta att fakturan kommer från Frilans Finans. Skatteverket kräver att de är med från början, och då gäller försäkringen säkert."],
  ["Gör jobbet, de sköter resten", "När kunden är en privatperson får du lönen när fakturan är betald, oftast inom 30 till 40 dagar."],
];
const agencyExample = [
  ["Ditt pris utan moms", "1 000 kr"],
  ["Kunden betalar med moms", "1 250 kr"],
  ["Kunden betalar med rutavdrag", "625 kr"],
  ["Du får på kontot, ungefär", "480 kr"],
];

export default async function EarnPage() {
  const categories = await getCategories();
  const [{ listings }, { listings: all }] = await Promise.all([searchListings({ typ: "soker" }, categories, 6), searchListings({}, categories)]);
  const notes = Object.fromEntries(ideas.flatMap(([slug]) => {
    const range = priceRange(all.filter((l) => mainCategory(categories, l.category_id)?.slug === slug), "fixed");
    if (!range) return [];
    const high = priceLabel({ price_type: "fixed", price_amount: range.high });
    return [[slug, range.low === range.high ? `Vanligt pris just nu: ${high}` : `Vanligt pris just nu: ${range.low.toLocaleString("sv-SE")} till ${high}`]];
  }));
  const questions = [
    { q: "Hur mycket kan man tjäna?", a: "Det beror på hur mycket tid du har, vad du kan och hur många som behöver hjälp där du bor. Ni bestämmer priset själva, så titta på liknande annonser innan du föreslår något. Räkna med det som ett tillskott och inte som en lön." },
    { q: "Behöver jag ett företag eller F-skatt?", a: "Inte om du hjälper till då och då. Gör du det regelbundet och för att gå med vinst kan det räknas som näringsverksamhet, och då behöver du registrera dig. Vill du slippa det kan du fakturera genom ett egenanställningsföretag, till exempel Frilans Finans." },
    { q: "Måste jag skatta för pengarna?", a: <>Ja, om alla dina inkomster tillsammans når Skatteverkets gräns. Den är {incomeLimit}, och lön räknas med. Mer finns i guiden <Link href="/tjana-pengar-lagligt" className="link">Tjäna pengar lagligt</Link>.</> },
    { q: "Vilka jobb får jag inte ta?", a: "Fasta elinstallationer och vissa arbeten med vatten, avlopp och gas kräver behörighet. Ta inte på dig något du inte kan göra säkert." },
    { q: "Kan jag ta uppdrag om jag har a-kassa eller sjukpenning?", a: "Fråga din a-kassa eller Försäkringskassan innan du börjar. Uppdrag kan påverka din ersättning." },
    { q: "Hur gammal måste man vara?", a: "Du ska ha fyllt 18 år för att använda Fixli." },
  ];
  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll("<", "\\u003c") }} />
      <div className="bg-tint">
        <div className="wrap grid items-center gap-8 py-10 md:grid-cols-[1.3fr_1fr] lg:gap-12 lg:py-16">
          <div>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl lg:text-[3.4rem]">{title}</h1>
            <p className="mt-4 max-w-xl text-pretty text-lg text-muted">Någon nära dig behöver hjälp med gräsmattan, hunden eller en tung soffa. Du har en timme över. Den ena får det gjort, den andra får en slant, och båda har haft en bättre dag.</p>
            <div className="mt-6 flex flex-wrap gap-3"><Link href="/sok?typ=soker" className="btn"><MapPinned size={20} aria-hidden /> Se vilka som behöver hjälp</Link><Link href="/skapa" className="btn-quiet"><Plus size={20} aria-hidden /> Berätta vad du kan</Link></div>
          </div>
          <Image src="/bilder/hjalp.webp" alt="En kvinna stöttar en äldre granne med rullator" width={1000} height={1000} priority sizes="(min-width: 768px) 380px, 80vw" className="mx-auto h-auto w-full max-w-sm rounded-3xl bg-white p-6" />
        </div>
      </div>

      <div className="wrap space-y-20 pt-16">
        <section aria-labelledby="ma-bra">
          <h2 id="ma-bra" className="text-2xl font-bold sm:text-3xl">Därför mår man bra av att hjälpa andra</h2>
          <p className="mt-3 max-w-3xl text-lg text-muted">Forskarna bakom World Happiness Report har gått igenom många studier om hjälpsamhet. Både den som hjälper och den som får hjälp blir gladare, särskilt när tre saker finns med: kontakt, eget val och tydlig nytta. Studierna handlar om hjälpsamhet i allmänhet och inte om betalda uppdrag, men alla tre finns där när du hjälper någon i närheten.</p>
          <ul className="mt-7 grid gap-8 md:grid-cols-3">{reasons.map(([Icon, name, text]) => <li key={name}><span className="grid size-12 place-items-center rounded-full bg-tint text-primary"><Icon size={24} aria-hidden /></span><h3 className="mt-3 text-lg font-bold">{name}</h3><p className="mt-1 text-muted">{text}</p></li>)}</ul>
          <p className="mt-6 text-sm text-muted">Källa: <a href="https://www.worldhappiness.report/ed/2025/caring-and-sharing-global-analysis-of-happiness-and-kindness/" target="_blank" rel="noopener" className="link">World Happiness Report 2025, kapitel 2</a> (på engelska).</p>
        </section>

        <section aria-labelledby="satt">
          <h2 id="satt" className="text-2xl font-bold sm:text-3xl">Saker du kan få betalt för</h2>
          <p className="mt-3 max-w-3xl text-lg text-muted">Du behöver ingen utbildning för det här, bara lite tid och att du gör det du lovat.</p>
          <CategoryRows rows={ideas} categories={categories} notes={notes} />
        </section>

        <section className="grid items-center gap-10 lg:grid-cols-[1fr_1.2fr]" aria-labelledby="borja">
          <Image src="/bilder/tjana-extra-tradgard.webp" alt="En person hjälper till i en trädgård" width={1000} height={848} sizes="(min-width: 1024px) 460px, 90vw" className="mx-auto h-auto w-full max-w-md rounded-3xl bg-white p-6" />
          <div>
            <h2 id="borja" className="text-2xl font-bold sm:text-3xl">Så kommer du igång</h2>
            <Steps steps={steps} />
            <div className="mt-7 flex flex-wrap gap-3"><Link href="/skapa-konto" className="btn">Skapa gratis konto</Link><Link href="/bevakningar/ny" className="btn-quiet">Bevaka ditt område</Link></div>
          </div>
        </section>

        {listings.length > 0 && (
          <section aria-labelledby="just-nu">
            <h2 id="just-nu" className="mb-5 text-2xl font-bold sm:text-3xl">De här behöver hjälp just nu</h2>
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{listings.map((l) => <li key={l.id}><ListingCard listing={l} categories={categories} /></li>)}</ul>
          </section>
        )}

        <section aria-labelledby="latt" className="rounded-3xl bg-tint p-6 sm:p-10">
          <h2 id="latt" className="text-2xl font-bold sm:text-3xl">Går det att tjäna pengar snabbt och lätt?</h2>
          <p className="mt-3 max-w-3xl text-lg text-muted">Lätt att börja, ja. Pengar utan att göra något, nej. Ett småjobb är ändå en av de rakaste vägarna: du gör något på några timmar och får betalt när det är klart. Ingen kan lova hur mycket det blir, och den som gör det ska du passa dig för. Polisen varnar för falska jobb som lockar med snabba pengar.</p>
          <ul className="mt-6 grid gap-x-10 gap-y-5 md:grid-cols-2">{warnings.map(([name, text]) => <li key={name}><h3 className="text-lg font-bold">{name}</h3><p className="mt-0.5 text-muted">{text}</p></li>)}</ul>
          <p className="mt-6 text-sm text-muted">Källa: <a href="https://polisen.se/aktuellt/nyheter/nationell/2026/januari/varning-for-falska-jobbannonser-om-snabba-pengar/" target="_blank" rel="noopener" className="link">Polisen om falska jobbannonser</a>.</p>
        </section>

        <section aria-labelledby="skatt" className="max-w-3xl">
          <h2 id="skatt" className="text-2xl font-bold sm:text-3xl">Skatten i korthet</h2>
          <ul className="mt-4 list-disc space-y-2 pl-6 text-lg text-muted marker:text-primary">
            <li>Du betalar skatt när alla dina inkomster tillsammans, även lön, når {incomeLimit}.</li>
            <li>Uppdrag då och då deklareras som inkomst av tjänst. Du får dra av sådant som jobbet krävde, till exempel resor och verktyg.</li>
            <li>Får du 10 000 kronor eller mer av samma privatperson på ett år ska den personen dra skatt och betala arbetsgivaravgifter.</li>
            <li>Hjälper du en vän utan att begära något tillbaka är det skattefritt.</li>
          </ul>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1"><Link href="/tjana-pengar-lagligt" className="link inline-flex min-h-11 items-center">Hela guiden om skatt</Link><a href={taxLinks.services} target="_blank" rel="noopener" className="link inline-flex min-h-11 items-center">Skatteverket om att sälja tjänster</a></p>
        </section>

        <section id="frilans-finans" aria-labelledby="frilans-rubrik" className="scroll-mt-24">
          <h2 id="frilans-rubrik" className="text-2xl font-bold sm:text-3xl">Slipp pappersarbetet med Frilans Finans</h2>
          <p className="mt-3 max-w-3xl text-lg text-muted">Hjälper du andra ofta, men vill inte starta företag? Då är Frilans Finans ett smidigt val. Du blir anställd hos dem för just det uppdraget, så kallad egenanställning. Du gör jobbet och de tar hand om resten. De har funnits sedan 1999 och är ett auktoriserat egenanställningsföretag.</p>
          <ul className="mt-7 grid gap-x-10 gap-y-5 md:grid-cols-2">{agencyBenefits.map(([name, text]) => <li key={name}><h3 className="text-lg font-bold">{name}</h3><p className="mt-0.5 text-muted">{text}</p></li>)}</ul>
          <div className="mt-10 grid items-start gap-8 lg:grid-cols-[1.3fr_1fr] lg:gap-14">
            <div>
              <h3 className="text-xl font-bold">Kom igång i tre steg</h3>
              <Steps steps={agencySteps} level="h4" />
              <a href="https://www.frilansfinans.se/sa-har-fungerar-det/" target="_blank" rel="noopener" className="btn-quiet mt-7">Läs mer hos Frilans Finans</a>
            </div>
            <div className="panel">
              <h3 className="text-xl font-bold">Så kan det se ut</h3>
              <dl className="mt-3 divide-y divide-line">{agencyExample.map(([name, amount]) => <div key={name} className="flex items-baseline justify-between gap-4 py-3"><dt className="text-muted">{name}</dt><dd className="shrink-0 font-bold">{amount}</dd></div>)}</dl>
              <p className="mt-3 text-sm text-muted">Räknat med Frilans Finans kalkylator, 6 procent avgift och 30 procent skatt. Skatt och arbetsgivaravgifter är redan betalda. Ungefär 30 kr sätts också av till din pension.</p>
            </div>
          </div>
          <p className="mt-8 max-w-3xl text-muted"><strong className="text-ink">När passar det inte?</strong> Hjälper du en granne någon enstaka gång för några hundralappar är det ofta enklare att göra upp direkt och deklarera själv. Fixli har inget samarbete med Frilans Finans och får inget betalt för att skriva om dem. Det finns fler egenanställningsföretag, så jämför gärna.</p>
        </section>

        <section aria-labelledby="fragor">
          <h2 id="fragor" className="mb-2 text-2xl font-bold sm:text-3xl">Vanliga frågor</h2>
          <Questions questions={questions} />
          <p className="mt-3 text-sm text-muted">Uppdaterad {formatDate(updated)} {updated.slice(0, 4)}. Behöver du själv hjälp med något? <Link href="/smajobb" className="link">Läs om småjobb nära dig</Link></p>
        </section>
      </div>
    </article>
  );
}
