"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Ban, Check, LoaderCircle, Lock, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import type { ActionResult, Category } from "@/lib/shared";
import {
  addTerm, answerAppeal, closeReport, moderate, saveCategory, sendTestAlert, sendTestMail, setFlag, setModerator, setSetting, setTerm, testText, type Decision,
} from "./actions";

const tabs = [
  ["/admin", "Översikt"], ["/admin/ko", "Granskning"], ["/admin/arenden", "Ärenden"], ["/admin/annonser", "Annonser"], ["/admin/anvandare", "Användare"],
] as const;
const adminTabs = [["/admin/logg", "Logg"], ["/admin/kategorier", "Kategorier"], ["/admin/ord", "Förbjudna ord"], ["/admin/mejl", "Mejl"], ["/admin/installningar", "Inställningar"]] as const;

export function AdminTabs({ waiting, admin }: { waiting: number; admin: boolean }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="mb-8 flex flex-wrap gap-2">
      {[...tabs, ...(admin ? adminTabs : [])].map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="chip aria-[current]:border-primary aria-[current]:bg-primary aria-[current]:text-on-primary">
          {label}
          {href === "/admin/ko" && waiting > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-seek px-1.5 text-xs text-on-seek">{waiting}</span>}
        </Link>
      ))}
    </nav>
  );
}
function useRun() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const run = (work: () => Promise<ActionResult>, then?: () => void) =>
    startTransition(async () => {
      const result = await work();
      setError(result.ok ? "" : result.error);
      if (result.ok) then?.();
    });
  return { pending, error, setError, run };
}
const Problem = ({ children }: { children: string }) => <p role="alert" className="mt-2 font-semibold text-danger empty:hidden">{children}</p>;
const Saved = ({ show }: { show: boolean }) => <span role="status" className="text-sm font-semibold text-primary">{show && "Sparat"}</span>;

type Type = Parameters<typeof moderate>[0];
const nouns: Record<Type, string> = { listing: "annonsen", image: "bilden", profile: "profilen", message: "meddelandet", interest: "svaret", review: "omdömet" };
const label = (type: Type, action: Decision) =>
  action === "approve" ? "Godkänn" : action === "suspend" ? "Stäng av kontot" : action === "restore" ? (type === "profile" ? "Öppna kontot igen" : `Återställ ${nouns[type]}`) : `Ta bort ${nouns[type]}`;
const icons = { approve: Check, reject: Trash2, suspend: Ban, restore: RotateCcw };
const presets = (type: Type, action: Decision): string[] => ({
  approve: ["Godkänd efter granskning."],
  restore: ["Beslutet är ändrat. Allt är återställt."],
  suspend: ["Kontot har använts för bedrägeri eller försök till det.", "Upprepade brott mot våra regler.", "Hot eller trakasserier mot andra."],
  reject: type === "listing"
    ? ["Annonsen bryter mot våra regler.", "Annonsen ber om betalning i förskott.", "Arbetet kräver behörighet som inte framgår.", "Annonsen är reklam för ett företag."]
    : type === "image" ? ["Bilden visar något som inte hör till annonsen eller profilen.", "Bilden bryter mot våra regler."] : ["Innehållet bryter mot våra regler.", "Hot eller trakasserier mot andra."],
}[action]);

// Varför knapparna saknas för en moderator. Databasen gör samma bedömning.
const locks: Record<string, string> = {
  own_content: "Det här gäller dig själv. En admin får avgöra det.",
  own_decision: "Du fattade beslutet. Någon annan behöver pröva det.",
  staff_protected: "Personen har en roll i adminpanelen. Bara admin kan avgöra det.",
  admin_decision: "Beslutet är fattat av admin och kan bara ändras av admin.",
};
export function Locked({ code }: { code: string }) {
  return <p className="flex items-center gap-2 text-sm font-semibold text-muted"><Lock size={16} aria-hidden className="shrink-0" /> {locks[code] ?? "Bara admin kan avgöra det."}</p>;
}

export type Choice = { type: Type; id: string; action: Decision };
export function Decide({ choices, locked }: { choices: Choice[]; locked?: string | null }) {
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [reason, setReason] = useState("");
  const { pending, error, setError, run } = useRun();
  if (locked) return <Locked code={locked} />;
  if (chosen) {
    return (
      <form className="space-y-3 rounded-2xl bg-page p-4" onSubmit={(event) => {
        event.preventDefault();
        run(() => moderate(chosen.type, chosen.id, chosen.action, reason), () => setChosen(null));
      }}>
        <p className="font-bold">{label(chosen.type, chosen.action)}?</p>
        {chosen.action === "suspend" && <p className="text-sm text-muted">Personen kan inte skriva, svara eller lägga upp något, och alla annonser döljs. Det går att överklaga.</p>}
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Motivering, skickas till personen</span>
          <textarea autoFocus rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className="field py-2.5" />
        </label>
        <div className="flex flex-wrap gap-2">
          {presets(chosen.type, chosen.action).map((text) => <button key={text} type="button" onClick={() => setReason(text)} className="cursor-pointer rounded-full border border-line bg-surface px-3 py-1.5 text-left text-sm hover:border-primary">{text}</button>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`btn min-h-11 ${chosen.action === "reject" || chosen.action === "suspend" ? "!bg-danger" : ""}`} disabled={pending}>{pending && <LoaderCircle size={16} aria-hidden className="animate-spin" />} {label(chosen.type, chosen.action)}</button>
          <button type="button" className="chip" onClick={() => { setChosen(null); setError(""); }}>Avbryt</button>
        </div>
        <Problem>{error}</Problem>
      </form>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => {
          const Icon = icons[choice.action];
          return (
            <button key={choice.type + choice.action} type="button" disabled={pending} className="chip" onClick={() => {
              if (choice.action === "approve") return run(() => moderate(choice.type, choice.id, "approve", presets(choice.type, "approve")[0]!));
              setReason(presets(choice.type, choice.action)[0]!);
              setChosen(choice);
            }}>
              <Icon size={16} aria-hidden /> {label(choice.type, choice.action)}
            </button>
          );
        })}
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}

export function TestMail() {
  const [sent, setSent] = useState("");
  const { pending, error, run } = useRun();
  return (
    <div className="mt-4">
      <button type="button" className="btn-quiet" disabled={pending} onClick={() => run(async () => {
        const result = await sendTestMail();
        setSent(result.ok ? result.to : "");
        return result;
      })}>{pending && <LoaderCircle size={18} aria-hidden className="animate-spin" />} Skicka provmejl till mig</button>
      <p role="status" className="mt-2 font-semibold text-primary empty:hidden">{sent && `Skickat till ${sent}. Titta även i skräpposten.`}</p>
      <Problem>{error}</Problem>
    </div>
  );
}

export function TestAlert({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <div className="mt-4">
      <button type="button" className="btn-quiet" disabled={pending} onClick={() => run(async () => {
        const result = await sendTestAlert();
        setSent(result.ok);
        return result;
      })}>{pending && <LoaderCircle size={18} aria-hidden className="animate-spin" />} Skicka provlarm</button>
      <p role="status" className="mt-2 font-semibold text-primary empty:hidden">{sent && `Provlarmet är på väg till ${email}.`}</p>
      <Problem>{error}</Problem>
    </div>
  );
}

export function CloseReport({ id }: { id: string }) {
  const { pending, error, run } = useRun();
  return <div><button type="button" className="chip" disabled={pending} onClick={() => run(() => closeReport(id))}><Check size={16} aria-hidden /> Inget fel, avsluta</button><Problem>{error}</Problem></div>;
}

export function AnswerAppeal({ id }: { id: string }) {
  const [text, setText] = useState("");
  const { pending, error, run } = useRun();
  return (
    <form className="space-y-3" onSubmit={(event) => event.preventDefault()}>
      <label className="block"><span className="mb-1.5 block text-sm font-semibold">Svar, skickas till personen</span><textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className="field py-2.5" /></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" disabled={pending} onClick={() => run(() => answerAppeal(id, text, true))}><RotateCcw size={16} aria-hidden /> Ge rätt och återställ</button>
        <button type="button" className="chip" disabled={pending} onClick={() => run(() => answerAppeal(id, text, false))}>Beslutet står fast</button>
      </div>
      <Problem>{error}</Problem>
    </form>
  );
}

export function ModeratorButton({ id, name, on }: { id: string; name: string; on: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run } = useRun();
  if (!open) return <button type="button" className="chip" onClick={() => setOpen(true)}><ShieldCheck size={16} aria-hidden /> {on ? "Ta bort som moderator" : "Gör till moderator"}</button>;
  return (
    <div className="max-w-md space-y-3 rounded-2xl bg-page p-4">
      <p>{on ? `${name} förlorar tillgången till adminpanelen direkt.` : `${name} kan då ta bort annonser, stänga av konton och svara på rapporter och överklaganden. Du ser allt i loggen. Personen måste slå på tvåstegsinloggning först.`}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" disabled={pending} onClick={() => run(() => setModerator(id, !on), () => setOpen(false))}>{on ? "Ta bort rollen" : "Ja, gör till moderator"}</button>
        <button type="button" className="chip" onClick={() => { setOpen(false); setError(""); }}>Avbryt</button>
      </div>
      <Problem>{error}</Problem>
    </div>
  );
}
const small = "mb-1 block text-sm font-semibold";
export function CategoryForm({ category, parents }: { category: (Category & { sort: number; active: boolean }) | null; parents: Category[] }) {
  const { pending, error, run } = useRun();
  const [saved, setSaved] = useState(false);
  return (
    <form className="grid gap-4 sm:grid-cols-2" onChange={() => setSaved(false)} onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      run(() => saveCategory(category?.id ?? null, new FormData(form)), () => {
        setSaved(true);
        if (!category) form.reset();
      });
    }}>
      <label className="block"><span className={small}>Namn</span><input name="name" defaultValue={category?.name} required className="field" /></label>
      <label className="block"><span className={small}>Adress</span><input name="slug" defaultValue={category?.slug} required className="field" /></label>
      <label className="block sm:col-span-2"><span className={small}>Beskrivning</span><input name="description" defaultValue={category?.description} className="field" /></label>
      <label className="block sm:col-span-2"><span className={small}>Sökord, med komma mellan</span><input name="keywords" defaultValue={category?.keywords.join(", ")} className="field" /></label>
      <label className="block"><span className={small}>Ligger under</span>
        <select name="parent_id" defaultValue={category?.parent_id ?? 0} className="field">
          <option value={0}>Huvudkategori</option>
          {parents.filter((p) => p.id !== category?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block"><span className={small}>Ordning</span><input name="sort" type="number" defaultValue={category?.sort ?? 100} className="field" /></label>
      <div className="flex flex-wrap gap-5 sm:col-span-2">
        <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" name="active" defaultChecked={category?.active ?? true} className="size-5 accent-primary" /> Synlig</label>
        <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" name="requires_license" defaultChecked={category?.requires_license} className="size-5 accent-primary" /> Varna om behörighet</label>
      </div>
      <div className="flex items-center gap-4 sm:col-span-2"><button className="chip" disabled={pending}>{category ? "Spara" : "Lägg till kategori"}</button><Saved show={saved} /><Problem>{error}</Problem></div>
    </form>
  );
}

const levels = <><option value="block">Stoppa</option><option value="review">Granska</option><option value="allow">Tillåt</option></>;
export function TermForm() {
  const { pending, error, run } = useRun();
  const [sample, setSample] = useState("");
  const [verdict, setVerdict] = useState<boolean | null>(null);
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <form className="panel space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        run(() => addTerm(new FormData(form)), () => form.reset());
      }}>
        <h2 className="text-lg font-bold">Lägg till ord eller fras</h2>
        <input name="term" aria-label="Ord eller fras" required maxLength={80} className="field" />
        <div className="grid grid-cols-2 gap-3">
          <select name="level" aria-label="Nivå" className="field">{levels}</select>
          <select name="topic" aria-label="Område" className="field"><option value="sex">Sex</option><option value="drugs">Droger</option><option value="violence">Våld</option><option value="other">Annat</option></select>
        </div>
        <button className="chip" disabled={pending}>Lägg till</button>
        <Problem>{error}</Problem>
      </form>
      <form className="panel space-y-4" onSubmit={async (event) => { event.preventDefault(); setVerdict((await testText(sample)).blocked); }}>
        <h2 className="text-lg font-bold">Prova en text</h2>
        <textarea rows={3} aria-label="Text att prova" value={sample} onChange={(e) => { setSample(e.target.value); setVerdict(null); }} className="field py-2.5" />
        <div className="flex items-center gap-4">
          <button className="chip">Prova</button>
          <p role="status" className={`font-bold ${verdict ? "text-danger" : "text-primary"}`}>{verdict === null ? "" : verdict ? "Stoppas" : "Stoppas inte"}</p>
        </div>
      </form>
    </div>
  );
}

export function TermRow({ id, active, level }: { id: number; active: boolean; level: "block" | "review" | "allow" }) {
  const { pending, error, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <select aria-label="Nivå" value={level} disabled={pending} onChange={(e) => run(() => setTerm(id, { level: e.target.value as typeof level }))} className="min-h-10 rounded-lg border border-line bg-surface px-2 text-sm">{levels}</select>
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={active} disabled={pending} onChange={() => run(() => setTerm(id, { active: !active }))} className="size-5 accent-primary" /> Aktivt</label>
      <Problem>{error}</Problem>
    </div>
  );
}

export function FlagToggle({ flag }: { flag: { key: string; enabled: boolean; description: string } }) {
  const { pending, error, run } = useRun();
  return (
    <label className="flex min-h-14 items-center gap-4">
      <input type="checkbox" checked={flag.enabled} disabled={pending} onChange={() => run(() => setFlag(flag.key, !flag.enabled))} className="size-6 shrink-0 accent-primary" />
      <span><strong className="block">{flag.key}</strong><span className="text-sm text-muted">{flag.description}</span>{error && <strong className="block text-danger">{error}</strong>}</span>
    </label>
  );
}

export function SettingForm({ setting }: { setting: { key: string; value: number; description: string } }) {
  const [value, setValue] = useState(String(setting.value));
  const [saved, setSaved] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <form onSubmit={(event) => { event.preventDefault(); run(() => setSetting(setting.key, Number(value)), () => setSaved(true)); }}>
      <label className="block"><span className="mb-1.5 block text-sm font-semibold">{setting.description}</span>
        <input inputMode="numeric" value={value} onChange={(e) => { setValue(e.target.value.replace(/\D/g, "")); setSaved(false); }} className="field max-w-40" />
      </label>
      <div className="mt-2 flex items-center gap-3"><button className="chip" disabled={pending}>Spara</button><Saved show={saved} /><Problem>{error}</Problem></div>
    </form>
  );
}
