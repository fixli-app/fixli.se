import Link from "next/link";
import { ageLabel, formatDate } from "@/lib/shared";
import { requireStaff } from "@/lib/staff";
import { getUser } from "@/lib/supabase";
import { Decide, Locked, ModeratorButton } from "../controls";
import { getStaff, getUsers } from "../data";

const roleNames: Record<string, string> = { admin: "Admin", moderator: "Moderator" };
const tag = "rounded-full px-2.5 py-0.5 text-xs font-bold";

export default async function AdminUsers({ searchParams }: PageProps<"/admin/anvandare">) {
  const { admin } = await requireStaff("/admin/anvandare");
  const { q } = await searchParams;
  const text = typeof q === "string" ? q : "";
  const [users, me, staff] = await Promise.all([getUsers(text), getUser(), admin && !text ? getStaff() : []]);
  return (
    <>
      {staff.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-bold">Har behörighet</h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {staff.map((s) => (
              <li key={s.id} className="rounded-2xl border border-line bg-surface p-4">
                <p className="flex flex-wrap items-center gap-2"><Link href={`/profil/${s.id}`} className="font-bold hover:underline">{s.display_name}</Link><span className={`${tag} bg-tint text-primary`}>{roleNames[s.role]}</span>{s.status === "suspended" && <span className={`${tag} bg-seek-tint text-seek`}>Avstängd</span>}</p>
                <p className="mt-1 text-sm text-muted">{s.decisions} beslut senaste 30 dagarna{s.overturned > 0 && `, ${s.overturned} ändrat efter överklagan`}</p>
                <p className="text-sm text-muted">{s.latest ? `Senast aktiv ${ageLabel(s.latest).toLowerCase()}` : "Har inte gjort något än"}</p>
                <Link href={`/admin/logg?person=${s.id}`} className="link mt-2 inline-flex min-h-11 items-center text-sm">Se allt {s.id === me?.id ? "du" : s.display_name} har gjort</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <h2 className="mb-3 text-xl font-bold">Alla användare</h2>
      <form className="mb-5 flex max-w-xl gap-3">
        <input name="q" type="search" defaultValue={text} aria-label={admin ? "Sök namn eller e-post" : "Sök namn"} placeholder={admin ? "Namn eller e-post" : "Namn"} className="field" />
        <button className="btn-quiet">Sök</button>
      </form>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
        {users.map((u) => (
          <li key={u.id} className="space-y-3 p-4 sm:p-5">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={`/profil/${u.id}`} className="font-bold hover:underline">{u.display_name}</Link>
                {u.roles.map((r) => <span key={r} className={`${tag} bg-tint text-primary`}>{roleNames[r]}</span>)}
                {u.status === "suspended" && <span className={`${tag} bg-seek-tint text-seek`}>Avstängd</span>}
                {!u.confirmed && <span className={`${tag} bg-page text-muted`}>Obekräftad</span>}
              </p>
              {u.email && <p className="break-all text-sm text-muted">{u.email}</p>}
              <p className="flex flex-wrap gap-x-3 text-sm text-muted"><span>Sedan {formatDate(u.created_at)}</span><span>{u.listings} {u.listings === 1 ? "annons" : "annonser"}</span><span>{u.reports} {u.reports === 1 ? "rapport" : "rapporter"}</span><span>{u.decisions} beslut</span><span>{u.blocked} {u.blocked === 1 ? "stoppad text" : "stoppade texter"}</span></p>
              {u.suspended_reason && <p className="mt-1 text-sm">Avstängd: {u.suspended_reason}</p>}
            </div>
            {u.id !== me?.id && (u.locked ? <Locked code={u.locked} /> : (
              <div className="flex flex-wrap gap-2">
                <Decide choices={[{ type: "profile", id: u.id, action: u.status === "suspended" ? "restore" : "suspend" }]} />
                {admin && !u.roles.includes("admin") && (u.roles.includes("moderator") || (u.confirmed && u.status === "active")) && <ModeratorButton id={u.id} name={u.display_name} on={u.roles.includes("moderator")} />}
              </div>
            ))}
          </li>
        ))}
        {!users.length && <li className="p-6 text-muted">Ingen träff.</li>}
      </ul>
    </>
  );
}
