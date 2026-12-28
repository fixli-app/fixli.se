import Image from "next/image";
import Link from "next/link";
import type { Category } from "@/lib/shared";

export function Steps({ steps, level: Heading = "h3" }: { steps: string[][]; level?: "h3" | "h4" }) {
  return (
    <ol className="mt-6 space-y-6">
      {steps.map(([name, text], i) => (
        <li key={name} className="flex gap-4">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary">{i + 1}</span>
          <div><Heading className="text-lg font-bold">{name}</Heading><p className="mt-1 text-muted">{text}</p></div>
        </li>
      ))}
    </ol>
  );
}

export function CategoryRows({ rows, categories, notes = {} }: { rows: [slug: string, text: string][]; categories: Category[]; notes?: Record<string, string> }) {
  return (
    <ul className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2">
      {rows.map(([slug, text]) => {
        const category = categories.find((c) => c.slug === slug);
        return category && (
          <li key={slug} className="flex items-center gap-4">
            <Image src={category.image ?? "/kategorier/ovrigt.webp"} alt="" width={96} height={96} sizes="96px" className="size-20 shrink-0 rounded-2xl object-cover sm:size-24" />
            <div>
              <h3 className="text-lg font-bold"><Link href={`/${slug}`} className="hover:text-primary hover:underline">{category.name}</Link></h3>
              <p className="mt-0.5 text-muted">{text}</p>
              {notes[slug] && <p className="mt-1 text-sm font-semibold text-primary">{notes[slug]}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function Questions({ questions }: { questions: { q: string; a: React.ReactNode }[] }) {
  return <dl className="divide-y divide-line">{questions.map(({ q, a }) => <div key={q} className="grid gap-1 py-5 md:grid-cols-[1fr_1.6fr] md:gap-8"><dt className="text-lg font-bold">{q}</dt><dd className="text-muted">{a}</dd></div>)}</dl>;
}
