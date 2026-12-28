"use client";

import { useEffect, useSyncExternalStore } from "react";

type Early = HTMLElement & { value?: string; _valueTracker?: { setValue(value: string): void } };
declare global {
  interface Window { __early?: Early[]; __awake?: boolean }
}

// Körs innan React har laddats. Minns vilka fält någon skrivit i och vilka formulär någon skickat,
// eftersom React annars inte märker det. Ett formulär utan mottagare skulle dessutom ladda om sidan.
// Sparar också webbläsarens fråga om att installera Fixli, så att den kommer när man trycker på knappen.
const listen = `(()=>{const q=window.__early=[],live=e=>Object.keys(e).some(k=>k.startsWith("__reactProps")),add=e=>{q.includes(e)||q.push(e)};
document.addEventListener("input",({target:t})=>{window.__awake&&live(t)||add(t)},true);
document.addEventListener("submit",e=>{const f=e.target;if(!(window.__awake&&live(f))&&!f.hasAttribute("action")){e.preventDefault();add(f)}},true);
addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.__install=e})})()`;

const isLive = (element: object) => Object.keys(element).some((key) => key.startsWith("__reactProps"));

function replay(element: Early) {
  if (element instanceof HTMLFormElement) {
    element.requestSubmit();
  } else if (element instanceof HTMLSelectElement) {
    element.dispatchEvent(new Event("change", { bubbles: true }));
  } else if (typeof element.value === "string") {
    // React jämför med det värde fältet hade när sidan blev levande, och skulle annars tro att inget har ändrats.
    element._valueTracker?.setValue(`${element.value}x`);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

// Fälten först, så att formuläret skickas med det som står i dem.
function flush(withForms: boolean) {
  const queue = window.__early ?? [];
  const ready = queue.filter((element) => isLive(element) && (withForms || !(element instanceof HTMLFormElement)));
  if (!ready.length) return;
  window.__early?.splice(0, queue.length, ...queue.filter((element) => !ready.includes(element)));
  const forms = ready.filter((element) => element instanceof HTMLFormElement);
  for (const element of ready) if (!(element instanceof HTMLFormElement)) replay(element);
  if (forms.length) setTimeout(() => forms.forEach(replay), 50);
}

const never = () => () => undefined;

export function EarlyInput() {
  // Skriptet behövs bara i sidan som kommer från servern.
  const fromServer = useSyncExternalStore(never, () => false, () => true);
  useEffect(() => {
    window.__awake = true;
    const now = () => flush(true);
    const fields = () => flush(false);
    now();
    // Delar av sidan kan vakna lite senare. Ett klick får aldrig hinna före det som står i fälten.
    const timer = setInterval(now, 50);
    const events = ["pointerdown", "keydown"] as const;
    for (const name of events) document.addEventListener(name, fields, true);
    const stop = () => {
      clearInterval(timer);
      for (const name of events) document.removeEventListener(name, fields, true);
    };
    const done = setTimeout(stop, 10_000);
    return () => {
      clearTimeout(done);
      stop();
    };
  }, []);
  return fromServer ? <script dangerouslySetInnerHTML={{ __html: listen }} /> : null;
}
