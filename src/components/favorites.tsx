"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { Heart } from "lucide-react";
import { setFavorite } from "@/app/konto/actions";

const Favorites = createContext<{ ids: ReadonlySet<string>; toggle: (id: string) => void }>({ ids: new Set(), toggle: () => undefined });

export function FavoritesProvider({ initial, signedIn, children }: { initial: string[]; signedIn: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(initial));
  const change = (id: string, on: boolean) => setIds((current) => {
    const next = new Set(current);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });
  async function toggle(id: string) {
    if (!signedIn) return router.push(`/logga-in?till=${encodeURIComponent(path + location.search)}`);
    const on = !ids.has(id);
    change(id, on);
    const result = await setFavorite(id, on).catch(() => ({ ok: false }));
    if (!result.ok) change(id, !on);
  }
  return <Favorites value={{ ids, toggle }}>{children}</Favorites>;
}

export function SaveButton({ id, label = false, className = "" }: { id: string; label?: boolean; className?: string }) {
  const { ids, toggle } = useContext(Favorites);
  const saved = ids.has(id);
  return (
    <button type="button" aria-pressed={saved} aria-label={label ? undefined : "Spara annonsen"} title={saved ? "Sparad" : "Spara annonsen"} onClick={() => toggle(id)}
      className={label ? `btn-quiet w-full ${className}` : `grid size-10 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-tint hover:text-seek aria-pressed:text-seek ${className}`}>
      <Heart size={label ? 19 : 21} aria-hidden fill={saved ? "currentColor" : "none"} className={label && saved ? "text-seek" : ""} />
      {label && (saved ? "Sparad" : "Spara annonsen")}
    </button>
  );
}
