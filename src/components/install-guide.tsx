"use client";

import { useState } from "react";
import { AppWindow, CircleCheck, Download, EllipsisVertical, Monitor, Share, Smartphone, SquarePlus, TriangleAlert, type LucideIcon } from "lucide-react";
import { device, insideOtherApp, useBrowser, type Device } from "@/lib/browser";

const tabs: [Device, string][] = [["iphone", "iPhone"], ["android", "Android"], ["dator", "Dator"]];
const guides: Record<Device, { steps: [LucideIcon, string, string][]; note: string }> = {
  iphone: {
    steps: [
      [Share, "Tryck på dela-knappen", "Fyrkanten med en pil uppåt. Ser du den inte trycker du först på de tre prickarna."],
      [SquarePlus, "Välj Lägg till på hemskärmen", "Bläddra neråt i listan om du inte ser det direkt."],
      [CircleCheck, "Tryck på Lägg till", "Klart! Fixli ligger nu bland dina andra appar."],
    ],
    note: "Gör likadant på iPad. Det fungerar bäst i Safari.",
  },
  android: {
    steps: [
      [EllipsisVertical, "Tryck på de tre prickarna", "De finns högst upp till höger i Chrome."],
      [SquarePlus, "Välj Lägg till på startskärmen", "Det kan också stå Installera app."],
      [CircleCheck, "Tryck på Installera", "Klart! Fixli ligger nu bland dina andra appar."],
    ],
    note: "Använder du Samsungs webbläsare trycker du på de tre strecken längst ner och väljer Lägg till sida på.",
  },
  dator: {
    steps: [
      [AppWindow, "Öppna Fixli i Chrome eller Edge", "Titta längst till höger i adressfältet."],
      [Download, "Tryck på installationsikonen", "En liten skärm med en pil, eller tre rutor och ett plus."],
      [CircleCheck, "Tryck på Installera", "Klart! Fixli öppnas nu i ett eget fönster."],
    ],
    note: "Har du en Mac och Safari väljer du Arkiv i menyn och sedan Lägg till i Dock.",
  },
};

export function InstallGuide() {
  const mine = useBrowser(device, "iphone");
  const trapped = useBrowser(insideOtherApp, false);
  const [picked, setPicked] = useState<Device | null>(null);
  const active = picked ?? mine;
  const { steps, note } = guides[active];
  return (
    <div>
      {trapped && (
        <p className="mb-5 flex gap-3 rounded-2xl bg-seek-tint p-4"><TriangleAlert aria-hidden className="shrink-0 text-seek" /> Du är inne i en annan app. Öppna fixli.se i {mine === "iphone" ? "Safari" : "Chrome"} först, så går det att lägga till.</p>
      )}
      <div role="group" aria-label="Vad har du?" className="grid grid-cols-3 gap-1 rounded-2xl bg-page p-1">
        {tabs.map(([id, label]) => {
          const Icon = id === "dator" ? Monitor : Smartphone;
          return (
            <button key={id} type="button" aria-pressed={active === id} onClick={() => setPicked(id)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-muted aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-sm">
              <Icon size={17} aria-hidden /> {label}
            </button>
          );
        })}
      </div>
      <ol className="mt-6 space-y-5" aria-live="polite">
        {steps.map(([Icon, title, text], i) => (
          <li key={title} className="flex items-center gap-4">
            <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-tint text-primary">
              <Icon size={26} aria-hidden />
              <span aria-hidden className="absolute -left-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-on-primary">{i + 1}</span>
            </span>
            <span><strong className="block text-lg leading-snug">{title}</strong><span className="text-muted">{text}</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm text-muted">{note}</p>
    </div>
  );
}
