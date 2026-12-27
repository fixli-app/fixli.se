"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { RobotBox, useRobotCheck } from "@/components/robot-check";
import { changePassword, deleteAccount, removeMfa, requestReset, startMfa, verifyMfa } from "@/app/sakerhet/actions";

function useForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const run = (work: () => Promise<void>) => startTransition(work);
  return { pending, error, setError, run };
}
const Problem = ({ children }: { children: string }) => <p role="alert" className="font-semibold text-danger empty:hidden">{children}</p>;
const Spinner = () => <LoaderCircle size={19} aria-hidden className="animate-spin" />;

export function MfaCode({ factor, till }: { factor: string; till: string }) {
  const [code, setCode] = useState("");
  const { pending, error, setError, run } = useForm();
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      run(async () => {
        const result = await verifyMfa(factor, code, till);
        if (!result?.ok && result) setError(result.error);
      });
    }}>
      <label className="block max-w-56">
        <span className="mb-1.5 block font-semibold">Kod från appen</span>
        <input value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }} inputMode="numeric" autoComplete="one-time-code" autoFocus className="field text-center text-2xl font-bold tracking-[0.3em]" />
      </label>
      {process.env.NEXT_PUBLIC_DEMO && <p className="text-sm text-muted">I demot är koden alltid 123456.</p>}
      <Problem>{error}</Problem>
      <button className="btn" disabled={pending || code.length !== 6}>{pending && <Spinner />} Bekräfta</button>
    </form>
  );
}

export function MfaSetup({ till }: { till: string }) {
  const [setup, setSetup] = useState<{ factor: string; qr: string; secret: string } | null>(null);
  const { pending, error, setError, run } = useForm();
  if (setup) {
    return (
      <div className="space-y-5">
        <ol className="list-inside list-decimal space-y-1"><li>Öppna din autentiseringsapp, till exempel Google Authenticator eller 1Password.</li><li>Skanna koden här nedanför.</li><li>Skriv in de sex siffrorna som appen visar.</li></ol>
        {/* eslint-disable-next-line @next/next/no-img-element -- QR-koden kommer som data */}
        <img src={setup.qr.startsWith("data:") ? setup.qr : `data:image/svg+xml;utf8,${encodeURIComponent(setup.qr)}`} alt="QR-kod för autentiseringsappen" width={208} height={208} className="rounded-2xl border border-line bg-white p-3" />
        <p className="text-sm text-muted">Går den inte att skanna? Skriv in nyckeln: <code className="break-all font-bold text-ink">{setup.secret}</code></p>
        <MfaCode factor={setup.factor} till={till} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <Problem>{error}</Problem>
      <button type="button" className="btn" disabled={pending} onClick={() => run(async () => {
        const result = await startMfa();
        if (result.ok) setSetup(result);
        else setError(result.error);
      })}>{pending ? <Spinner /> : <ShieldCheck size={20} aria-hidden />} Slå på tvåstegsinloggning</button>
    </div>
  );
}

export function MfaRemove({ factor }: { factor: string }) {
  const { pending, error, setError, run } = useForm();
  return (
    <div className="space-y-3">
      <button type="button" className="chip" disabled={pending} onClick={() => run(async () => {
        const result = await removeMfa(factor);
        if (!result.ok) setError(result.error);
      })}>Stäng av tvåstegsinloggning</button>
      <Problem>{error}</Problem>
    </div>
  );
}

export function PasswordForm({ withCurrent }: { withCurrent: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const { pending, error, setError, run } = useForm();
  const { check, getToken } = useRobotCheck();
  return (
    <form className="max-w-sm space-y-4" onSubmit={(event) => {
      event.preventDefault();
      run(async () => {
        const result = await changePassword(withCurrent ? current : null, next, withCurrent ? await getToken() : "");
        setDone(result.ok);
        setError(result.ok ? "" : result.error);
        if (result.ok) { setCurrent(""); setNext(""); }
      });
    }}>
      {withCurrent && <label className="block"><span className="mb-1.5 block font-semibold">Nuvarande lösenord</span><input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className="field" /></label>}
      <label className="block"><span className="mb-1.5 block font-semibold">Nytt lösenord</span><input type="password" autoComplete="new-password" required minLength={10} maxLength={72} value={next} onChange={(e) => setNext(e.target.value)} className="field" /><span className="mt-1 block text-sm text-muted">Minst 10 tecken.</span></label>
      <Problem>{error}</Problem>
      <p role="status" className="font-semibold text-primary empty:hidden">{done && "Lösenordet är bytt. Andra enheter är utloggade."}</p>
      {withCurrent && <RobotBox check={check} />}
      <button className="btn" disabled={pending}>{pending && <Spinner />} Byt lösenord</button>
    </form>
  );
}

export function ResetForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { pending, error, setError, run } = useForm();
  const { check, getToken } = useRobotCheck();
  if (sent) return <p role="status" className="rounded-2xl bg-tint p-6">Om {email} har ett konto har vi skickat en länk dit. Titta även i skräpposten.</p>;
  return (
    <form className="space-y-5" onSubmit={(event) => {
      event.preventDefault();
      run(async () => {
        const result = await requestReset(email, await getToken());
        if (result.ok) setSent(true);
        else setError(result.error);
      });
    }}>
      <label className="block"><span className="mb-1.5 block font-semibold">E-post</span><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field" /></label>
      <Problem>{error}</Problem>
      <RobotBox check={check} />
      <button className="btn w-full" disabled={pending}>{pending && <Spinner />} Skicka länk</button>
    </form>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const { pending, error, setError, run } = useForm();
  if (!open) return <button type="button" className="chip" onClick={() => setOpen(true)}>Radera mitt konto</button>;
  return (
    <form className="max-w-md space-y-4 rounded-2xl bg-seek-tint p-5" onSubmit={(event) => {
      event.preventDefault();
      run(async () => {
        const result = await deleteAccount(word);
        if (result && !result.ok) setError(result.error);
      });
    }}>
      <p>Profil, annonser, bilder och meddelanden tas bort direkt och går inte att få tillbaka. Omdömen du skrivit finns kvar utan ditt namn.</p>
      <label className="block"><span className="mb-1.5 block font-semibold">Skriv ordet radera</span><input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" className="field" /></label>
      <Problem>{error}</Problem>
      <div className="flex flex-wrap gap-3"><button className="btn !bg-danger" disabled={pending}>{pending && <Spinner />} Radera för gott</button><button type="button" className="btn-quiet" onClick={() => setOpen(false)}>Avbryt</button></div>
    </form>
  );
}