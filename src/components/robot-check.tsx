"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

// Cloudflare Turnstile. Utan nyckel är skyddet avstängt och formulären fungerar som vanligt.
const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type Turnstile = { render(box: HTMLElement, options: Record<string, unknown>): string; reset(id: string): void; remove(id: string): void };
declare global {
  interface Window { turnstile?: Turnstile }
}

let loading: Promise<Turnstile> | undefined;
function load() {
  return (loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile saknas")));
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Turnstile gick inte att ladda"));
    };
    document.head.append(script);
  }));
}

type Check = { widget: string | null; token: string; failed: boolean };

// Lägg <RobotBox check={check} /> i formuläret och skicka med getToken() till servern. Varje token gäller en gång.
export function useRobotCheck() {
  const check = useRef<Check>({ widget: null, token: "", failed: false });
  const getToken = useCallback(async () => {
    if (!siteKey) return "";
    const state = check.current;
    // Kontrollen brukar vara klar innan formuläret är ifyllt. Visas en ruta behöver personen lite tid.
    for (let i = 0; i < 150 && !state.token && !state.failed; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    const value = state.token;
    state.token = "";
    state.failed = false;
    if (state.widget) window.turnstile?.reset(state.widget);
    return value;
  }, []);
  return { check, getToken };
}

export function RobotBox({ check }: { check: RefObject<Check> }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const state = check.current;
    if (!siteKey) return;
    let gone = false;
    load().then((turnstile) => {
      if (gone || !box.current) return;
      state.widget = turnstile.render(box.current, {
        sitekey: siteKey, language: "sv", size: "flexible", appearance: "interaction-only", "response-field": false,
        callback: (value: string) => { state.token = value; },
        "expired-callback": () => { state.token = ""; },
        "error-callback": () => { state.failed = true; return true; },
      });
    }, () => { state.failed = true; });
    return () => {
      gone = true;
      if (state.widget) window.turnstile?.remove(state.widget);
      Object.assign(state, { widget: null, token: "", failed: false });
    };
  }, [check]);
  return siteKey ? <div ref={box} /> : null;
}
