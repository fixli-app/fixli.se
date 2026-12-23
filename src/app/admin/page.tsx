import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getOverview, getQueue } from "./data";

export default async function AdminHome() {
  const [o, queue] = await Promise.all([getOverview(), getQueue()]);
  const waiting = queue.content.length + queue.reports.length + queue.appeals.length;
  const max = Math.max(1, ...o.per_day.map((d) => d.listings));
  const stats = [
    ["Annonser uppe nu", o.active_listings.toLocaleString("sv-SE"), `${o.listings_week} nya på sju dagar`],
    ["Konton", o.users.toLocaleString("sv-SE"), `${o.users_week} nya på sju dagar`],
    ["Lösta uppdrag", o.ended ? `${Math.round((o.completed / o.ended) * 100)} %` : "Ingen data", `${o.completed} av ${o.ended} avslutade`],
    ["Tid till första svar", o.hours_to_reply === null ? "Ingen data" : `${o.hours_to_reply.toLocaleString("sv-SE")} tim`, "Median, 90 dagar"],
    ["Stoppade texter", o.blocked_texts_week.toLocaleString("sv-SE"), "Senaste sju dagarna"],
    ["Mejl och push i kö", o.emails_waiting.toLocaleString("sv-SE"), "Väntar på att skickas"],
  ];
  return (
    <div className="space-y-8">
      {waiting > 0 && (
        <Link href="/admin/ko" className="flex items-center justify-between rounded-3xl bg-seek-tint p-5 text-lg font-bold hover:underline">
          {waiting} {waiting === 1 ? "ärende väntar" : "ärenden väntar"} på beslut <ArrowRight aria-hidden />
        </Link>
      )}
      <dl className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(([label, value, note]) => (
          <div key={label} className="bg-surface p-5">
            <dt className="text-muted">{label}</dt>
            <dd className="mt-1 text-3xl font-extrabold">{value}</dd>
            <dd className="text-sm text-muted">{note}</dd>
          </div>
        ))}
      </dl>
      <figure className="panel">
        <figcaption className="mb-5 text-lg font-bold">Nya annonser per dag</figcaption>
        <ol className="flex h-44 items-end gap-1 sm:gap-2">
          {o.per_day.map((d) => (
            <li key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-xs text-muted">
              <span aria-hidden className="font-bold text-ink">{d.listings || ""}</span>
              <span aria-hidden style={{ height: `${Math.max(2, (d.listings / max) * 75)}%` }} className={`w-full rounded-t-md ${d.listings ? "bg-primary" : "bg-line"}`} />
              <span><span className="sr-only">{d.listings} annonser den </span>{Number(d.day.slice(8, 10))}/{Number(d.day.slice(5, 7))}</span>
            </li>
          ))}
        </ol>
      </figure>
    </div>
  );
}
