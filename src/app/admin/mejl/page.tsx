import { headers } from "next/headers";
import { CircleAlert, CircleCheck } from "lucide-react";
import { mailReady } from "@/lib/email";
import { ageLabel } from "@/lib/shared";
import { requireAdmin } from "@/lib/staff";
import { TestAlert, TestMail } from "../controls";
import { getAlerts, getMail } from "../data";
import { site } from "@/lib/site";

export default async function AdminMail() {
  await requireAdmin("/admin/mejl");
  const [m, a, head] = await Promise.all([getMail(), getAlerts(), headers()]);
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "";
  const checks: [boolean, string, string][] = [
    [mailReady, "Mejltjänsten är kopplad", mailReady ? "Skicka ett provmejl för att se att det kommer fram." : "RESEND_API_KEY saknas i Vercel. Inga mejl skickas."],
    [Boolean(process.env.SEND_EMAIL_HOOK_SECRET) && Boolean(m.last_account), "Bekräftelse och nytt lösenord",
      !process.env.SEND_EMAIL_HOOK_SECRET ? "SEND_EMAIL_HOOK_SECRET saknas i Vercel. Nya användare kan inte bekräfta sin e-post." : m.last_account ? `Senaste mejlet skickades ${ageLabel(m.last_account).toLowerCase()}.` : "Nyckeln finns, men inget mejl har skickats än. Prova Glömt lösenordet."],
    [Boolean(m.last_call), "Schemat når webbplatsen", m.last_call ? `Senaste anropet kom ${ageLabel(m.last_call).toLowerCase()}. Det anropar bara när något ska skickas.` : "Inget anrop har kommit än. Det sker första gången något ska skickas."],
    [URL.parse(site)?.host === host, "Adressen stämmer", URL.parse(site)?.host === host ? site : `Appen länkar till ${site}, men sidan visas på ${host}. Gör den ena till huvudadress i Vercel.`],
  ];
  const alarms: [boolean, string, string][] = [
    [!a.down_since, a.down_since ? "Sidan svarar inte som den ska" : "Sidan är igång", a.down_since ? a.last_error ?? "" : a.last_ok ? `Kontrolleras varannan minut. Senast bra ${ageLabel(a.last_ok).toLowerCase()}.` : "Första kontrollen har inte gjorts än."],
    [a.ready, "Larm vid avbrott", a.ready ? `Skickas till ${a.email} efter tre missar i rad, och igen när sidan är tillbaka.` : "Inte igång än. Skicka ett provlarm för att slå på det."],
  ];
  const bar = (used: number, max: number) => <span aria-hidden className="mt-2 block h-2 overflow-hidden rounded-full bg-line"><span style={{ width: `${Math.min(100, (used / max) * 100)}%` }} className={`block h-full ${used / max > 0.8 ? "bg-seek" : "bg-primary"}`} /></span>;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <section className="panel">
        <h2 className="mb-2 text-lg font-bold">Fungerar mejlen?</h2>
        <ul className="divide-y divide-line">
          {checks.map(([ok, title, text]) => (
            <li key={title} className="flex gap-3 py-3.5">
              {ok ? <CircleCheck aria-label="Klart" className="shrink-0 text-primary" /> : <CircleAlert aria-label="Behöver åtgärdas" className="shrink-0 text-seek" />}
              <span className="min-w-0"><strong className="block">{title}</strong><span className="break-words text-sm text-muted">{text}</span></span>
            </li>
          ))}
        </ul>
        <TestMail />
      </section>
      <section className="panel" aria-labelledby="larm">
        <h2 id="larm" className="mb-2 text-lg font-bold">Larm</h2>
        <ul className="divide-y divide-line">
          {alarms.map(([ok, title, text]) => (
            <li key={title} className="flex gap-3 py-3.5">
              {ok ? <CircleCheck aria-label="Klart" className="shrink-0 text-primary" /> : <CircleAlert aria-label="Behöver åtgärdas" className="shrink-0 text-seek" />}
              <span className="min-w-0"><strong className="block">{title}</strong><span className="break-words text-sm text-muted">{text}</span></span>
            </li>
          ))}
        </ul>
        <TestAlert email={a.email} />
        <h3 className="mb-1 mt-6 font-bold">Krascher de senaste 30 dagarna</h3>
        {a.crashes.length ? (
          <ul className="divide-y divide-line">
            {a.crashes.map((c) => <li key={c.source + c.place + c.message} className="py-3"><strong className="block break-words">{c.place}</strong><span className="block break-words text-sm">{c.message}</span><span className="text-sm text-muted">{c.source === "server" ? "Servern" : "Webbläsaren"}, {c.n} {c.n === 1 ? "gång" : "gånger"}, senast {ageLabel(c.last_at).toLowerCase()}</span></li>)}
          </ul>
        ) : <p className="text-muted">Inga.</p>}
      </section>
      <section className="panel space-y-5">
        <h2 className="text-lg font-bold">Skickat</h2>
        <div><p className="flex justify-between"><span>Senaste dygnet</span><strong>{m.day} av {m.per_day}</strong></p>{bar(m.day, m.per_day)}</div>
        <div><p className="flex justify-between"><span>Senaste 30 dagarna</span><strong>{m.month} av {m.per_month}</strong></p>{bar(m.month, m.per_month)}</div>
        <p className="text-sm text-muted">{m.left > 0 ? `${m.left} notismejl ryms just nu.` : "Gränsen för notiser är nådd. Resten skickas när det finns plats, det viktigaste först."} En del sparas alltid till bekräftelser och nya lösenord. Gränserna ändrar du under Inställningar.</p>
        <p>{m.waiting} mejl väntar{m.given_up > 0 && `, ${m.given_up} gick inte att skicka`}</p>
        {m.errors.length > 0 && <ul className="space-y-1 rounded-2xl bg-seek-tint p-4 text-sm">{m.errors.map((e) => <li key={e.error} className="break-words">{e.error === "quota" ? "Mejltjänstens gräns är nådd" : e.error} ({e.n})</li>)}</ul>}
      </section>
    </div>
  );
}
