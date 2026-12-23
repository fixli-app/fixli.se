import type { Metadata } from "next";
import Link from "next/link";
import { infoPages } from "@/lib/pages";
import { formatDate } from "@/lib/shared";

const find = (slug: string) => infoPages.find((p) => p.slug === slug)!;
export const infoMetadata = (slug: string): Metadata => ({ title: find(slug).title, description: find(slug).intro, alternates: { canonical: `/${slug}` } });

export function InfoPage({ slug }: { slug: string }) {
  const page = find(slug);
  return (
    <article className="wrap max-w-3xl pt-10 lg:pt-14">
      <h1 className="text-4xl font-extrabold">{page.title}</h1>
      <p className="mt-4 text-xl leading-relaxed text-muted">{page.intro}</p>
      {page.sections.map((s) => (
        <section key={s.heading} className="mt-9">
          <h2 className="text-2xl font-bold">{s.heading}</h2>
          {s.body.map((text) => <p key={text} className="mt-3 text-lg leading-relaxed">{text}</p>)}
          {s.list && <ul className="mt-3 list-disc space-y-2 pl-6 text-lg leading-relaxed marker:text-primary">{s.list.map((item) => <li key={item} className="break-words">{item}</li>)}</ul>}
          {s.link && <p className="mt-3"><Link href={s.link.href} className="link">{s.link.label}</Link></p>}
        </section>
      ))}
      <p className="mt-12 border-t border-line pt-5 text-sm text-muted">Senast ändrad {formatDate(page.updated)} {page.updated.slice(0, 4)}.</p>
    </article>
  );
}