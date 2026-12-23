import type { Metadata } from "next";
import Link from "next/link";
import { helpTopics } from "@/lib/pages";

export const metadata: Metadata = { title: "Hjälp", description: "Svar på vanliga frågor om Fixli." };

export default async function HelpPage({ searchParams }: PageProps<"/hjalp">) {
  const { q } = await searchParams;
  const text = typeof q === "string" ? q.trim() : "";
  const words = text.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const topics = words.length ? helpTopics.filter((t) => words.some((w) => `${t.q} ${t.a}`.toLowerCase().includes(w))) : helpTopics;
  return (
    <div className="wrap max-w-3xl pt-10 lg:pt-14">
      <h1 className="text-4xl font-extrabold">Vad behöver du hjälp med?</h1>
      <form className="my-7 flex gap-3" role="search"><input type="search" name="q" defaultValue={text} aria-label="Sök i hjälpen" placeholder="Till exempel bilder eller lösenord" className="field" /><button className="btn">Sök</button></form>
      {topics.length ? <div className="divide-y divide-line border-y border-line">{topics.map((t) => <details key={t.q} open={words.length > 0 && topics.length < 4} className="group py-1"><summary className="cursor-pointer py-4 text-lg font-bold">{t.q}</summary><p className="pb-5 text-lg leading-relaxed text-muted">{t.a}</p></details>)}</div> : <p className="text-lg">Inget svar matchar &quot;{text}&quot;.</p>}
      <p className="mt-8 text-lg">Hittar du inte svaret? <Link href="/kontakt" className="link">Skriv till oss</Link></p>
    </div>
  );
}