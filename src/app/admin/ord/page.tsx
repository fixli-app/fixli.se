import { requireAdmin } from "@/lib/staff";
import { createClient } from "@/lib/supabase";
import { TermForm, TermRow } from "../controls";

const topics = { sex: "Sex", drugs: "Droger", violence: "Våld", other: "Annat" };
type Term = { id: number; term: string; level: "block" | "review" | "allow"; topic: string; active: boolean; next_words: string[] | null };

export default async function AdminTerms() {
  await requireAdmin("/admin/ord");
  const supabase = await createClient();
  const { data, error } = await supabase.from("filter_terms").select("id,term,level,topic,active,next_words").order("term").limit(1000);
  if (error) throw new Error(error.message);
  return (
    <div className="space-y-6">
      <TermForm />
      {Object.entries(topics).map(([topic, name]) => {
        const rows = (data as Term[]).filter((t) => t.topic === topic);
        return (
          <details key={topic} className="rounded-3xl border border-line bg-surface">
            <summary className="cursor-pointer p-5 text-lg font-bold">{name} <span className="font-normal text-muted">{rows.length}</span></summary>
            <ul className="divide-y divide-line border-t border-line">
              {rows.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
                  <span className={t.active ? "" : "text-muted line-through"}>{t.term}{t.next_words && <span className="text-sm text-muted"> (bara i vissa sammanhang)</span>}</span>
                  <TermRow id={t.id} active={t.active} level={t.level} />
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
