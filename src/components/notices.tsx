"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { ShieldCheck, X } from "lucide-react";
import { InstallButton } from "@/components/install-button";
import { canPrompt, device, isInstalled, recall, remember, useBrowser } from "@/lib/browser";

const COOKIES = "fixli-cookies";
const APP = "fixli-app";
const VISITS = "fixli-besok";
const card = "pop fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] z-40 rounded-3xl border border-line bg-surface p-5 shadow-2xl shadow-black/20 print:hidden sm:left-auto sm:right-6 sm:w-[25rem] md:bottom-6";

function CookieNotice() {
  return (
    <section aria-labelledby="cookies-rubrik" className={card}>
      <div className="flex gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-tint text-primary"><ShieldCheck size={26} aria-hidden /></span>
        <div>
          <h2 id="cookies-rubrik" className="text-lg font-bold leading-snug">Vi spårar dig inte</h2>
          <p className="mt-1 text-[0.95rem] leading-snug text-muted">Fixli använder bara cookies som behövs för att sidan ska fungera. Ingen reklam och ingen spårning.</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4">
        <button type="button" className="btn !px-4" onClick={() => remember(COOKIES, "sedd")}>Jag förstår</button>
        <Link href="/cookies" className="link inline-flex min-h-11 items-center text-sm">Om cookies</Link>
        <Link href="/integritet" className="link inline-flex min-h-11 items-center text-sm">Integritet</Link>
      </div>
    </section>
  );
}

// Bara på lugna sidor, aldrig mitt i en annons, en chatt eller en inloggning.
const calm = new Set(["/", "/konto", "/mina-annonser", "/mina-intressen", "/sparade", "/aviseringar"]);
const DAY = 86_400_000;
// Först när någon har tittat runt en stund, och bara om det går att installera. Ett nej gäller i två månader.
const shouldOffer = () => Number(recall(VISITS)) >= 4 && Date.now() > Number(recall(APP)) && !isInstalled() && (canPrompt() || device() !== "dator");
const later = () => remember(APP, String(Date.now() + 60 * DAY));

function AppOffer() {
  return (
    <section aria-labelledby="app-rubrik" className={card}>
      <button type="button" aria-label="Inte nu" className="icon-btn absolute right-2 top-2" onClick={later}><X size={20} aria-hidden /></button>
      <div className="flex items-center gap-4 pr-9">
        <Image src="/ikoner/192.png" alt="" width={56} height={56} className="size-14 shrink-0 rounded-2xl border border-line bg-white" />
        <div><h2 id="app-rubrik" className="text-lg font-bold leading-snug">Ha Fixli som app</h2><p className="mt-0.5 text-[0.95rem] leading-snug text-muted">Öppna med ett tryck. Gratis, och tar nästan ingen plats.</p></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5"><InstallButton onDone={later}>Lägg till</InstallButton><button type="button" className="link min-h-11 text-sm" onClick={later}>Inte nu</button></div>
    </section>
  );
}

export function Notices() {
  const path = usePathname();
  const informed = useBrowser(() => recall(COOKIES), "sedd");
  const offer = useBrowser(shouldOffer, false);
  useEffect(() => remember(VISITS, String(Math.min(99, Number(recall(VISITS)) + 1))), [path]);
  if (!informed) return path === "/cookies" || path === "/integritet" ? null : <CookieNotice />;
  return offer && calm.has(path) ? <AppOffer /> : null;
}
