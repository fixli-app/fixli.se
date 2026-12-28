import { contactEmail } from "@/lib/contact";
import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, BellRing, CalendarCheck, CalendarClock, ChevronRight, CircleCheck, HandHelping, MapPinned, MessageCircle, Plus, Star } from "lucide-react";
import { CategoryIcon } from "@/components/category-icon";
import { Composer } from "@/components/composer";
import { InstallButton } from "@/components/install-button";
import { ListingCard } from "@/components/listing-card";
import { Nearby } from "@/components/nearby";
import { getCategories, searchListings } from "@/lib/listings";
import { searchHref, slugify } from "@/lib/shared";
import { ensureComplete, getProfile, getUnread } from "@/lib/social";
import { getUser } from "@/lib/supabase";
import { getTodos } from "@/lib/today";
import { site } from "@/lib/site";

const organization = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", name: "Fixli", url: site, logo: `${site}/ikoner/512.png`, email: contactEmail, parentOrganization: { "@type": "Organization", name: "Teknikgubbarna", url: "https://teknikgubbarna.se" } },
    { "@type": "WebSite", name: "Fixli", url: site, inLanguage: "sv-SE", description: "Fixli är en gratis svensk anslagstavla där privatpersoner i samma område hjälper varandra med vardagen: flytt, trädgård, husdjur, teknik och annat." },
  ],
};

const steps = [
  ["Berätta vad det gäller", "En soffa som ska bäras, en hund som ska ut eller en dator som krånglar."],
  ["Kom överens", "Skriv till varandra, bestäm tid och vad det ska kosta. Det kan också vara en gentjänst."],
  ["Hjälps åt", "När båda har bekräftat att det är klart kan ni lämna omdömen om varandra."],
];

const about = [
  ["Vad det är till för", "Att hitta någon i närheten som kan hjälpa till, eller någon som behöver din hjälp. Det kan vara att bära en soffa, klippa gräset, rasta hunden eller få igång datorn."],
  ["Varför man har ett konto", "Kontot behövs för att svara på annonser, chatta och lämna omdömen. Du skapar det med e-post eller med Google. Från Google använder vi bara ditt namn och din e-post, för att logga in dig. Vi säljer aldrig uppgifter."],
  ["Vad som inte är tillåtet", "Sexuellt innehåll och nakenbilder är förbjudet, även bilder som är skapade eller ändrade med AI. Fixli har inga AI-verktyg, och bilder från nya konton granskas innan de visas."],
];

const safety = [
  ["Din adress stannar hos dig", "På kartan syns bara ett ungefärligt område, 300 till 500 meter från rätt plats."],
  ["Kontaktuppgifter är skyddade", "Bara konton med bekräftad e-post kan se dem, och bara det du själv valt att visa."],
  ["Omdömen åt båda håll", "De visas när båda har skrivit, eller efter 14 dagar. Ingen kan alltså svara med samma mynt."],
];

const promises = ["Gratis, utan avgifter", "Din adress visas aldrig på kartan", "Omdömen från båda håll"];
const todoIcons = { time: CalendarClock, meet: CalendarCheck, reply: HandHelping, done: CircleCheck, review: Star, chat: MessageCircle };

export default async function Home({ searchParams }: PageProps<"/">) {
  const [{ konto }, all, user] = await Promise.all([searchParams, getCategories(), getUser()]);
  await ensureComplete(user, "/");
  const [profile, todos] = user ? await Promise.all([getProfile(user.id), getUnread().then(({ suspended }) => (suspended ? [] : getTodos(user.id)))]) : [null, []];
  const categories = all.filter((c) => !c.parent_id);
  // Rutan och kartan behöver inte beskrivningar och bilder.
  const light = all.map((c) => ({ ...c, description: "", image: null }));
  const city = profile?.city?.trim() ?? "";
  const local = city ? await searchListings({}, all, 60, slugify(city)) : null;
  const { listings, total } = local?.total ? local : await searchListings({}, all, 60);
  const cards = listings.slice(0, 8).map((listing) => ({ id: listing.id, card: <ListingCard listing={listing} categories={all} /> }));
  // Medan det är få annonser ska ytan bredvid kartan ändå leda vidare.
  if (cards.length < 4) {
    cards.push({
      id: "bevaka",
      card: (
        <div className="flex h-full flex-col items-start rounded-2xl bg-tint p-5">
          <BellRing size={26} aria-hidden className="text-primary" />
          <h3 className="mt-3 text-lg font-bold">Få veta när det dyker upp något nära dig</h3>
          <p className="mb-4 mt-1 text-muted">Rita ett område på kartan och välj vad du är intresserad av, så hör vi av oss.</p>
          <Link href="/bevakningar/ny" className="btn-quiet mt-auto">Skapa bevakning</Link>
        </div>
      ),
    });
  }
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization) }} />
      {konto === "raderat" && <p role="status" className="bg-ink px-4 py-3 text-center font-semibold text-page">Ditt konto är raderat. Tack för den här tiden.</p>}
      <section className="bg-tint">
        <div className="wrap grid gap-x-10 pt-8 lg:grid-cols-[1.2fr_1fr] lg:grid-rows-[auto_1fr] lg:pt-12">
          <div>
            <h1 className="text-[2.1rem] font-extrabold leading-[1.08] sm:text-5xl lg:text-[3.4rem]">{user ? `Hej ${profile?.display_name ?? ""}`.trim() : <><span className="block">Skriv vad du behöver.</span> <span className="block text-primary">Vi gör annonsen.</span></>}</h1>
            <p className={`mt-3 max-w-xl text-pretty text-lg text-muted ${todos.length ? "max-lg:hidden" : ""}`}>
              {user ? "Vad behöver du hjälp med?" : "Fixli är en gratis anslagstavla där privatpersoner i samma område hjälper varandra med vardagen. Lägg upp en annons eller svara på någon annans."}
            </p>
          </div>
          <div className="min-w-0 pb-8 lg:col-start-1 lg:row-start-2 lg:pb-14">
            <Composer categories={light} city={city} />
            {!user && <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">{promises.map((text) => <li key={text} className="flex items-center gap-1.5"><BadgeCheck size={18} aria-hidden className="text-primary" />{text}</li>)}</ul>}
          </div>
          {todos.length > 0 ? (
            <section aria-labelledby="vantar" className="mt-7 min-w-0 max-lg:row-start-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-center lg:pb-14">
              <h2 id="vantar" className="mb-3 text-xl font-bold">Väntar på dig</h2>
              <ul className="overflow-hidden rounded-3xl bg-surface shadow-xl shadow-primary/10">
                {todos.slice(0, 5).map(({ key, kind, title, detail, href }) => {
                  const Icon = todoIcons[kind];
                  return (
                    <li key={key} className="border-b border-line last:border-0">
                      <Link href={href} className="group flex items-center gap-4 p-4 transition-colors hover:bg-page sm:px-5">
                        <span className={`grid size-11 shrink-0 place-items-center rounded-full ${kind === "time" || kind === "done" ? "bg-primary text-on-primary" : "bg-tint text-primary"}`}><Icon size={21} aria-hidden /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate font-bold group-hover:text-primary">{title}</span><span className="block truncate text-sm text-muted">{detail}</span></span>
                        <ChevronRight size={20} aria-hidden className="shrink-0 text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : (
            <Image src="/bilder/grannar.webp" alt="Grannar som vinkar till varandra från fönster och balkonger" width={1000} height={1000} sizes="(min-width: 1024px) 500px, 1px" className="hidden h-auto w-full self-end justify-self-end lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block" />
          )}
        </div>
      </section>

      {listings.length ? (
        <Nearby title={local?.total ? `Nytt i ${city}` : "Just nu på Fixli"} listings={listings} total={total} categories={light} cards={cards} href={local?.total ? searchHref({ plats: city }) : "/sok"} />
      ) : (
        <section className="wrap pt-14">
          <div className="flex flex-col items-start gap-5 rounded-3xl border border-line bg-surface p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div><h2 className="text-2xl font-bold">Var först ut</h2><p className="mt-1 max-w-xl text-lg text-muted">Fixli är alldeles nytt och kartan är tom än så länge. Lägg upp det du behöver hjälp med, eller berätta vad du kan göra för andra.</p></div>
            <Link href="/skapa" className="btn shrink-0"><Plus size={20} aria-hidden /> Skapa första annonsen</Link>
          </div>
        </section>
      )}

      <section className="browser-only wrap pt-16" aria-labelledby="som-app">
        <div className="flex flex-col items-start gap-5 rounded-3xl bg-tint p-6 sm:flex-row sm:items-center sm:p-8">
          <Image src="/ikoner/192.png" alt="" width={80} height={80} className="size-16 shrink-0 rounded-2xl bg-white shadow-lg shadow-primary/15 sm:size-20 sm:rounded-3xl" />
          <div className="flex-1"><h2 id="som-app" className="text-2xl font-bold">Ha Fixli som app</h2><p className="mt-1 text-lg text-muted">Lägg till Fixli i mobilen eller datorn och öppna med ett tryck. Gratis, utan appbutik.</p></div>
          <InstallButton className="btn shrink-0" />
        </div>
      </section>

      <section className="wrap pt-16" aria-labelledby="kategorier">
        <h2 id="kategorier" className="text-2xl font-bold sm:text-3xl">Vad kan man få hjälp med?</h2>
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          {categories.slice(0, 10).map((category, i) => (
            <li key={category.id} className={i > 5 ? "hidden lg:block" : ""}>
              <Link href={`/${category.slug}`} className="group relative block overflow-hidden rounded-2xl">
                <Image src={category.image ?? "/kategorier/ovrigt.webp"} alt="" width={400} height={300} sizes="(min-width: 1024px) 220px, (min-width: 640px) 33vw, 50vw" className="aspect-4/3 w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                <span className="absolute inset-0 flex items-end bg-gradient-to-t from-black/80 via-black/25 to-transparent p-3 font-bold leading-tight text-white">{category.name}</span>
              </Link>
            </li>
          ))}
        </ul>
        <ul className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Fler kategorier">
          {categories.slice(6).map((category, i) => (
            <li key={category.id} className={`shrink-0 ${i < 4 ? "lg:hidden" : ""}`}><Link href={`/${category.slug}`} className="chip"><CategoryIcon slug={category.slug} size={17} className="text-primary" />{category.name}</Link></li>
          ))}
        </ul>
      </section>
      {!user && (<>
      <section className="wrap pt-20" aria-labelledby="om-fixli">
        <h2 id="om-fixli" className="text-2xl font-bold sm:text-3xl">Vad är Fixli?</h2>
        <p className="mt-3 max-w-3xl text-lg text-muted">Fixli är en svensk webbplats där privatpersoner hjälper varandra med vardagssysslor. Du lägger upp en annons om det du behöver hjälp med eller kan hjälpa till med. Den syns på en karta, och sedan kommer ni överens i chatten.</p>
        <dl className="mt-6 grid gap-4 md:grid-cols-3">
          {about.map(([title, text]) => (
            <div key={title} className="rounded-2xl border border-line bg-surface p-5"><dt className="text-lg font-bold">{title}</dt><dd className="mt-1 text-muted">{text}</dd></div>
          ))}
        </dl>
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2"><Link href="/om" className="link">Mer om Fixli</Link><Link href="/regler" className="link">Reglerna</Link><Link href="/integritet" className="link">Integritetspolicy</Link></p>
      </section>

      <section className="wrap grid items-center gap-10 pt-20 lg:grid-cols-[1fr_1.2fr]" aria-labelledby="sa-funkar-det">
        <Image
          src="/bilder/checklista.webp"
          alt=""
          width={1000}
          height={940}
          sizes="(min-width: 1024px) 420px, 70vw"
          className="mx-auto h-auto w-3/4 max-w-sm rounded-2xl bg-white p-4 lg:w-full"
        />
        <div>
          <h2 id="sa-funkar-det" className="text-2xl font-bold sm:text-3xl">Så fungerar det</h2>
          <ol className="mt-6 space-y-6">
            {steps.map(([title, text], i) => (
              <li key={title} className="flex gap-4">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="mt-1 text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/smajobb" className="link mt-6 inline-flex min-h-11 items-center">Mer om småjobb, med en kort film</Link>
        </div>
      </section>

      <section className="wrap pt-20" aria-labelledby="trygghet">
        <h2 id="trygghet" className="text-2xl font-bold sm:text-3xl">Tryggt för båda</h2>
        <dl className="mt-6 divide-y divide-line border-y border-line">
          {safety.map(([title, text]) => (
            <div key={title} className="grid gap-1 py-5 md:grid-cols-[1fr_1.6fr] md:gap-8">
              <dt className="text-lg font-bold">{title}</dt>
              <dd className="text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="wrap pt-20">
        <div className="flex flex-col items-start gap-6 rounded-3xl bg-primary p-7 text-on-primary sm:p-12 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-3xl font-extrabold">Har du en timme över?</h2>
            <p className="mt-2 max-w-lg text-lg">Se vilka i närheten som behöver en hand, eller berätta vad du är bra på.</p>
            <Link href="/tjana-extra-pengar" className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Så tjänar du extra på att hjälpa andra</Link>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/sok?typ=soker" className="btn-quiet"><MapPinned size={20} aria-hidden /> Uppdrag på kartan</Link>
            <Link href="/skapa" className="btn-quiet"><Plus size={20} aria-hidden /> Skapa annons</Link>
          </div>
        </div>
      </section>
      </>)}
    </>
  );
}
