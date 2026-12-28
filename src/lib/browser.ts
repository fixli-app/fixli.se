"use client";

import { useSyncExternalStore } from "react";

// Små val som sparas i webbläsaren. Går det inte att spara, till exempel i privat läge, gäller de tills fliken stängs.
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function recall(key: string) {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function remember(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((listener) => listener());
}

// Läser något som bara webbläsaren vet. Servern får standardvärdet, så att sidan ser likadan ut när den vaknar.
export const useBrowser = <T extends string | number | boolean | null>(read: () => T, server: T) => useSyncExternalStore(subscribe, read, () => server);

export type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global {
  interface Window { __install?: InstallEvent }
}
if (typeof window !== "undefined") {
  const tell = () => listeners.forEach((listener) => listener());
  // Skriptet i sidhuvudet har redan sparat frågan i window.__install.
  window.addEventListener("beforeinstallprompt", tell);
  window.addEventListener("appinstalled", () => {
    window.__install = undefined;
    tell();
  });
}

export type Device = "iphone" | "android" | "dator";
export const isInstalled = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const canPrompt = () => Boolean(window.__install);
export function device(): Device {
  const agent = navigator.userAgent;
  if (/android/i.test(agent)) return "android";
  // iPad säger att den är en Mac, men har pekskärm.
  return /iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && navigator.maxTouchPoints > 1) ? "iphone" : "dator";
}
// Länkar som öppnas inne i till exempel Facebook går inte att installera därifrån.
export const insideOtherApp = () => /FBAN|FBAV|Instagram|Messenger|Snapchat|TikTok|musical_ly/i.test(navigator.userAgent);
