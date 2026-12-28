import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getLandingCounts } from "@/lib/landing";
import { searchHref, type Category } from "@/lib/shared";
import { site } from "@/lib/site";

type Place = { main?: Category; city: string; citySlug: string };

// Ortens sidor finns bara när det finns annonser där. Annars leder länken till kartan.
async function placeLinks({ main, city, citySlug }: Place) {
  const here = (await getLandingCounts()).filter((c) => c.city_slug === citySlug);
  return {
    city: here.length ? `/orter/${citySlug}` : searchHref({ plats: city }),
    both: main && here.some((c) => c.category === main.slug) ? `/${main.slug}/${citySlug}` : null,
  };
}

export async function Crumbs({ title, path, ...place }: Place & { title: string; path: string }) {
  const links = await placeLinks(place);
  const crumbs = [
    { name: "Annonser", href: "/sok" },
    ...(place.main ? [{ name: place.main.name, href: `/${place.main.slug}` }] : []),
    { name: place.city, href: links.both ?? links.city },
  ];
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [...crumbs, { name: title, href: path }].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: site + c.href })),
  };
  return (
    <nav aria-label="Brödsmulor">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll("<", "\\u003c") }} />
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
        {crumbs.map((crumb, i) => (
          <li key={crumb.name} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={14} aria-hidden />}
            <Link href={crumb.href} className="py-1.5 hover:text-ink hover:underline">{crumb.name}</Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export async function MoreLinks(place: Place) {
  const links = await placeLinks(place);
  const { main, city } = place;
  const all = [
    ...(main && links.both ? [[links.both, `${main.name} i ${city}`]] : []),
    [links.city, `Allt i ${city}`],
    ...(main ? [[`/${main.slug}`, main.name]] : []),
    ["/smajobb", "Småjobb nära dig"],
  ] as [string, string][];
  return (
    <nav aria-label="Fler annonser" className="mt-14">
      <h2 className="mb-4 text-2xl font-bold">Titta vidare</h2>
      <ul className="flex flex-wrap gap-2">{all.map(([href, label]) => <li key={href}><Link href={href} className="chip">{label}</Link></li>)}</ul>
    </nav>
  );
}
