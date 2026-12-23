import Link from "next/link";
import { requireAdmin } from "@/lib/staff";
import { Decide } from "../controls";
import { getLog, getStaff, reasonNames, typeNames, type LogRow } from "../data";

const things: Record<string, string> = { categories: "en kategori", filter_terms: "ett ord i ordlistan", feature_flags: "en funktion", app_settings: "en inställning" };
const verbs: Record<string, string> = { insert: "lade till", update: "ändrade", delete: "tog bort" };

function sentence({ action, target, data, user_name }: LogRow) {
  const what = data.type ? typeNames[data.type].toLowerCase() : "";
  const name = data.heading ?? "";
  if (target === "user_roles") return action === "insert" ? `gav ${user_name ?? "ett borttaget konto"} rollen ${data.role}` : `tog bort rollen ${data.role} från ${user_name ?? "ett borttaget konto"}`;
  if (things[target]) return `${verbs[action] ?? action} ${things[target]}${typeof (data.name ?? data.term ?? data.key) === "string" ? `: ${data.name ?? data.term ?? data.key}` : ""}`;
  switch (action) {
    case "moderate:suspend": return `stängde av ${data.user_name ?? name}`;
    case "moderate:restore": return data.type === "profile" ? `öppnade kontot för ${data.user_name ?? name} igen` : `återställde ${what}: ${name}`;
    case "moderate:reject": return `tog bort ${what}: ${name}`;
    case "moderate:approve": return `godkände ${what}: ${name}`;
    case "appeal:granted": return `gav ${data.user_name ?? "en person utan konto"} rätt i en överklagan`;
    case "appeal:denied": return `avslog en överklagan från ${data.user_name ?? "en person utan konto"}`;
    case "close_report": return `avslutade en rapport utan åtgärd: ${name}`;
    case "close_ticket": return `stängde ett ärende: ${name}`;
    default: return action;
  }
}

export default async function AdminLog({ searchParams }: PageProps<"/admin/logg">) {
  await requireAdmin("/admin/logg");
  const { person, allt } = await searchParams;
  const staff = await getStaff();
  const actor = typeof person === "string" && /^[0-9a-f-]{36}$/.test(person) ? person : null;
  const all = allt === "1";
  const rows = await getLog(actor, all);
  const href = (p: string | null, a: boolean) => `/admin/logg?${new URLSearchParams({ ...(p && { person: p }), ...(a && { allt: "1" }) })}`;
  const chip = "rounded-full px-3.5 py-2 text-sm font-semibold text-muted hover:text-ink aria-[current]:bg-tint aria-[current]:text-primary";
  return (
    <>
      <p className="mb-4 max-w-2xl text-muted">Allt som admin och moderatorer har gjort. Bara admin ser den här sidan, och ingen kan ändra i loggen.</p>
      <nav aria-label="Filtrera loggen" className="mb-5 flex flex-wrap items-center gap-1">
        <Link href={href(null, all)} aria-current={actor ? undefined : "true"} className={chip}>Alla</Link>
        {staff.map((s) => <Link key={s.id} href={href(s.id, all)} aria-current={actor === s.id ? "true" : undefined} className={chip}>{s.display_name}</Link>)}
        <Link href={href(actor, !all)} className="link ml-2 text-sm">{all ? "Dölj ändrade inställningar" : "Visa även ändrade inställningar"}</Link>
      </nav>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
        {rows.map((r) => {
          const reason = r.action === "close_report" ? [reasonNames[r.data.reason ?? ""], r.data.details].filter(Boolean).join(": ") : r.data.reason;
          return (
            <li key={r.id} className="space-y-2 p-4 sm:p-5">
              <p className="break-words"><strong>{r.actor ?? (r.actor_id ? "Borttaget konto" : "Systemet")}</strong> {sentence(r)}</p>
              {reason && <p className="break-words text-sm"><span className="text-muted">{r.action === "close_report" ? "Rapporterat som: " : r.action.startsWith("appeal") ? "Svar: " : "Motivering: "}</span>{reason}</p>}
              <p className="flex flex-wrap gap-x-4 text-sm text-muted">
                <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString("sv-SE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Stockholm" })}</time>
                {r.data.user_id && r.data.type !== "profile" && r.data.user_name && <span>Gäller {r.data.user_name}</span>}
              </p>
              {(r.data.body || r.data.appeal) && (
                <details><summary className="cursor-pointer text-sm font-semibold text-primary">Visa innehållet</summary>
                  <div className="mt-2 space-y-2 rounded-2xl bg-page p-4 text-sm">
                    {r.data.body && <p className="whitespace-pre-line break-words">{r.data.body}</p>}
                    {r.data.appeal && <p className="whitespace-pre-line break-words"><span className="text-muted">Överklagan: </span>{r.data.appeal}</p>}
                  </div>
                </details>
              )}
              {r.undo && r.data.type && r.data.target_id && <Decide choices={[{ type: r.data.type, id: r.data.target_id, action: "restore" }]} />}
            </li>
          );
        })}
        {!rows.length && <li className="p-6 text-muted">Inget här än.</li>}
      </ul>
    </>
  );
}
