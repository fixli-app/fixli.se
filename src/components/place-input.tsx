"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LoaderCircle, LocateFixed, MapPin, X } from "lucide-react";
import type { Place } from "@/lib/shared";

export function PlaceInput({ value, onChange, name, placeholder = "Ort eller adress", label, className = "" }: {
  value: string;
  onChange: (place: Place | null, text: string) => void;
  name?: string;
  placeholder?: string;
  label: string;
  className?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const typed = useRef(false);
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }

  useEffect(() => {
    if (!typed.current || text.trim().length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/platser?q=${encodeURIComponent(text.trim())}`, { signal: abort.signal });
        if (!response.ok) throw new Error();
        const found: Place[] = await response.json();
        setPlaces(found);
        setActive(-1);
        setOpen(true);
        setMessage(found.length ? "" : "Ingen plats hittades. Kontrollera stavningen.");
      } catch {
        if (!abort.signal.aborted) setMessage("Platssökningen svarar inte just nu.");
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [text]);

  function choose(place: Place) {
    typed.current = false;
    const shown = place.city === place.label ? place.label : `${place.label}, ${place.city}`;
    setText(shown);
    setOpen(false);
    setMessage("");
    onChange(place, shown);
  }

  function locate() {
    if (!navigator.geolocation) return setMessage("Din webbläsare kan inte visa var du är.");
    setBusy(true);
    setMessage("");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const response = await fetch(`/api/platser?lat=${coords.latitude}&lng=${coords.longitude}`);
          const [found]: Place[] = response.ok ? await response.json() : [];
          if (found) choose({ ...found, lat: coords.latitude, lng: coords.longitude });
          else setMessage("Vi hittar ingen adress där du är.");
        } catch {
          setMessage("Platssökningen svarar inte just nu.");
        }
        setBusy(false);
      },
      () => {
        setBusy(false);
        setMessage("Vi får inte läsa din position. Skriv en ort i stället.");
      },
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  return (
    <div className={`relative ${className}`} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}>
      <MapPin size={20} aria-hidden className="pointer-events-none absolute left-4 top-3.5 text-muted" />
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={open && places.length > 0}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        name={name}
        value={text}
        maxLength={120}
        autoComplete="off"
        placeholder={placeholder}
        className="field pl-11 pr-12"
        onFocus={() => places.length > 0 && typed.current && setOpen(true)}
        onChange={(event) => {
          typed.current = true;
          setText(event.target.value);
          setMessage("");
          if (event.target.value.trim().length < 2) setOpen(false);
          onChange(null, event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (!open || !places.length) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setActive((i) => (i + (event.key === "ArrowDown" ? 1 : -1) + places.length) % places.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            choose(places[Math.max(active, 0)]!);
          }
        }}
      />
      {text ? (
        <button type="button" aria-label="Rensa plats" className="icon-btn absolute right-1 top-1" onClick={() => { typed.current = false; setText(""); setPlaces([]); setOpen(false); setMessage(""); onChange(null, ""); }}>
          <X size={18} aria-hidden />
        </button>
      ) : (
        <button type="button" aria-label="Använd min position" title="Använd min position" disabled={busy} className="icon-btn absolute right-1 top-1 text-primary" onClick={locate}>
          {busy ? <LoaderCircle size={20} aria-hidden className="animate-spin" /> : <LocateFixed size={20} aria-hidden />}
        </button>
      )}
      <ul id={id} role="listbox" aria-label="Platser" hidden={!open || !places.length} className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
        {places.map((place, i) => (
          <li
            key={`${place.label}${place.detail}`}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-tint ${i === active ? "bg-tint" : ""}`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(place)}
          >
            <MapPin size={18} aria-hidden className="shrink-0 text-primary" />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{place.label}</span>
              <span className="block truncate text-sm text-muted">{place.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <p role="status" className="mt-1.5 text-sm text-muted empty:hidden">{message}</p>
    </div>
  );
}
