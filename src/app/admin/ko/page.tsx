import Link from "next/link";
import { ageLabel, formatDate } from "@/lib/shared";
import { AnswerAppeal, CloseReport, Decide, Locked, type Choice } from "../controls";
import { getQueue, reasonNames, typeNames, type ContentType, type Target } from "../data";

const profile = (id: string | null | undefined, name: string | null | undefined) =>
  id ? <Link href={`/profil/${id}`} className="link">{name ?? "Visa profil"}</Link> : null;

function Content({ target, type }: { target: Target; type: ContentType }) {
  return (
    <>
      <h3 className="text-lg font-bold">{target.link ? <Link href={target.link} className="hover:text-primary hover:underline">{target.heading}</Link> : target.heading}</h3>
      {target.body && <p className="line-clamp-6 whitespace-pre-line break-words">{target.body}</p>}
      {(target.images?.length ?? 0) > 0 && (
        <ul className="grid grid-cols-4 gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- skyddade bilder */}
          {target.images!.map((path) => <li key={path}><a href={`/api/bild/${path}.webp`} target="_blank"><img src={`/api/bild/${path}-s.webp`} alt="Bild i annonsen" className="aspect-square w-full rounded-xl bg-tint object-cover" /></a></li>)}
        </ul>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- skyddad bild */}
      {type === "message" && target.path && <img src={`/api/chattbild/${target.path}`} alt="Rapporterad bild" className="max-h-96 w-full rounded-2xl bg-tint object-contain" />}
    </>
  );
}

export default async function QueuePage() {
  const { content, reports, appeals } = await getQueue();
  if (!content.length && !reports.length && !appeals.length) {
    return <p className="rounded-3xl bg-tint p-8 text-lg font-bold">Inget väntar på beslut.</p>;
  }
  return (
    <div className="space-y-10">
      {appeals.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-bold">Överklaganden ({appeals.length})</h2>
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {appeals.map((a) => (
              <li key={a.id} className="panel space-y-3">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><strong className="rounded-full bg-tint px-3 py-1 text-primary">{a.action === "suspend" ? "Avstängt konto" : `Borttaget: ${typeNames[a.type].toLowerCase()}`}</strong><span className="text-muted">Överklagat {ageLabel(a.appealed_at).toLowerCase()}</span></p>
                {a.target && a.type !== "profile" && <Content target={a.target} type={a.type} />}
                <p>{profile(a.user_id, a.display_name) ?? "Person utan konto"} skriver:</p>
                <p className="whitespace-pre-line break-words rounded-2xl bg-page p-4">{a.appeal}</p>
                <p className="text-sm text-muted">Beslut {formatDate(a.created_at)}{a.decided_by && ` av ${a.decided_by}`}: {a.reason}</p>
                {a.locked ? <Locked code={a.locked} /> : <AnswerAppeal id={a.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {reports.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-bold">Rapporter ({reports.length})</h2>
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {reports.map((r) => {
              const userId = r.target?.user_id;
              const choices: Choice[] = r.target ? [
                ...(r.type === "profile" ? [] : [{ type: r.type, id: r.target_id, action: "reject" as const }]),
                ...(userId ? [{ type: "profile" as const, id: userId, action: "suspend" as const }] : []),
              ] : [];
              return (
                <li key={r.type + r.target_id} className="panel space-y-3">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    {[...new Set(r.reports.map((x) => x.reason))].map((reason) => <strong key={reason} className="rounded-full bg-seek-tint px-3 py-1 text-seek">{reasonNames[reason]}</strong>)}
                    <span className="text-muted">{typeNames[r.type]}, {ageLabel(r.created_at)}</span>
                  </p>
                  {r.target ? <Content target={r.target} type={r.type} /> : <h3 className="text-lg font-bold">Innehållet finns inte längre</h3>}
                  {r.type !== "profile" && <p className="text-sm">Av {profile(userId, r.user_name) ?? "person utan konto"}</p>}
                  <ul className="space-y-2 border-l-3 border-line pl-3 text-sm">
                    {r.reports.map((x) => <li key={x.id}><span className="text-muted">{x.by_id ? profile(x.by_id, x.by) : "Borttaget konto"}: {reasonNames[x.reason]}</span>{x.details && <span className="block break-words">{x.details}</span>}</li>)}
                  </ul>
                  <Decide choices={choices} locked={r.locked} />
                  {!r.locked && <CloseReport id={r.reports[0]!.id} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {content.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-bold">Väntar på granskning ({content.length})</h2>
          <ul className="grid items-start gap-4 lg:grid-cols-2">
            {content.map((c) => (
              <li key={c.type + c.id} className="panel space-y-3">
                <p className="flex items-center gap-3 text-sm"><strong className="rounded-full bg-tint px-3 py-1 text-primary">{typeNames[c.type]}</strong><span className="text-muted">{ageLabel(c.created_at)}</span></p>
                {/* eslint-disable-next-line @next/next/no-img-element -- skyddad bild */}
                {c.path && <img src={c.type === "message" ? `/api/chattbild/${c.path}` : `/api/bild/${c.path}.webp`} alt={`Bild till ${c.heading}`} className="max-h-96 w-full rounded-2xl bg-tint object-contain" />}
                <h3 className="text-lg font-bold">{c.heading}</h3>
                {c.body && <p className="whitespace-pre-line break-words">{c.body}</p>}
                <p className="text-sm">{profile(c.user_id, null)}</p>
                <Decide locked={c.locked} choices={[{ type: c.type, id: c.id, action: "approve" }, { type: c.type, id: c.id, action: "reject" }]} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
