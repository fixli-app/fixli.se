"use client";

import dynamic from "next/dynamic";

// Utkastet ligger i webbläsaren, så formuläret kan inte renderas på servern.
export const ListingFormLoader = dynamic(() => import("./listing-form"), {
  ssr: false,
  loading: () => (
    <div className="mx-auto max-w-2xl animate-pulse space-y-6" role="status" aria-label="Laddar">
      <div className="h-1.5 rounded-full bg-line" />
      <div className="h-10 w-2/3 rounded-xl bg-line" />
      <div className="grid gap-3 sm:grid-cols-2"><div className="h-24 rounded-2xl bg-line" /><div className="h-24 rounded-2xl bg-line" /></div>
    </div>
  ),
});