"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, useTransition } from "react";
import { AtSign, Check, Link2, LoaderCircle, LogIn, MapPin, MessageCircle, Phone, ShieldCheck } from "lucide-react";
import { revealContacts, type Contacts } from "@/app/skapa/actions";

const PointMap = dynamic(() => import("@/components/karta/point-map"), { ssr: false });

export function AreaMap({ lat, lng }: { lat: number; lng: number }) {
  return (
    <div className="h-72 overflow-hidden rounded-2xl border border-line bg-tint sm:h-88">
      <PointMap point={{ lat, lng }} meters={500} />
    </div>
  );
}

const channels = {
  phone: { label: "Telefon", Icon: Phone, href: (v: string) => `tel:${v.replace(/[^+\d]/g, "")}` },
  email: { label: "E-post", Icon: AtSign, href: (v: string) => `mailto:${v}` },
  other: { label: "Annan kontaktväg", Icon: MessageCircle, href: null },
  address: { label: "Adress", Icon: MapPin, href: null },
} as const;

export function ContactBox({ id, name, available, signedIn, path }: {
  id: string; name: string; available: (keyof Contacts)[]; signedIn: boolean; path: string;
}) {
  const [contacts, setContacts] = useState<Contacts | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  if (!available.length) return <p className="text-muted">Den här annonsen saknar kontaktuppgifter just nu.</p>;

  return (
    <div>
      {contacts ? (
        <ul className="space-y-2" aria-label={`Kontakta ${name}`}>
          {(Object.keys(channels) as (keyof Contacts)[]).filter((key) => contacts[key]).map((key) => {
            const { label, Icon, href } = channels[key];
            const content = (
              <>
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-primary"><Icon size={19} aria-hidden /></span>
                <span className="min-w-0">
                  <span className="block text-sm text-muted">{label}</span>
                  <span className="block break-words font-bold">{contacts[key]}</span>
                </span>
              </>
            );
            const style = "flex items-center gap-3 rounded-xl border border-line p-3";
            return (
              <li key={key}>
                {href ? <a href={href(contacts[key]!)} className={`${style} hover:border-primary`}>{content}</a> : <div className={style}>{content}</div>}
              </li>
            );
          })}
        </ul>
      ) : signedIn ? (
        <button
          type="button"
          disabled={pending}
          className="btn-quiet w-full"
          onClick={() => startTransition(async () => {
            const result = await revealContacts(id);
            if (result.ok) setContacts(result.contacts);
            else setError(result.error);
          })}
        >
          {pending ? <LoaderCircle size={20} aria-hidden className="animate-spin" /> : <Phone size={20} aria-hidden />}
          Visa kontaktuppgifter
        </button>
      ) : (
        <>
          <Link href={`/logga-in?till=${encodeURIComponent(path)}`} className="btn w-full"><LogIn size={20} aria-hidden /> Logga in för att kontakta</Link>
          <p className="mt-3 text-sm text-muted">Kontaktuppgifter visas bara för den som har ett konto med bekräftad e-post.</p>
        </>
      )}
      <p role="alert" className="mt-3 font-semibold text-danger empty:hidden">{error}</p>
      <p className="mt-4 flex gap-2.5 border-t border-line pt-4 text-sm text-muted">
        <ShieldCheck size={20} aria-hidden className="shrink-0 text-primary" />
        Betala aldrig i förskott till någon du inte känner, och lämna aldrig ut koder eller BankID.
      </p>
    </div>
  );
}

export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-quiet w-full"
      onClick={async () => {
        const url = location.href;
        try {
          if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title, url });
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          // Användaren stängde delningsrutan.
        }
      }}
    >
      {copied ? <Check size={19} aria-hidden /> : <Link2 size={19} aria-hidden />}
      <span aria-live="polite">{copied ? "Länken är kopierad" : "Dela annonsen"}</span>
    </button>
  );
}
