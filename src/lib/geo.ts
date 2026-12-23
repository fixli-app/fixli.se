import "server-only";
import type { Place } from "./shared";

// Photon bygger på OpenStreetMap. Byt PHOTON_URL till en egen server när trafiken växer.
const PHOTON_URL = process.env.PHOTON_URL || "https://photon.komoot.io";

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: Partial<Record<
    "name" | "street" | "housenumber" | "postcode" | "city" | "district" | "county" | "countrycode" | "type" | "osm_value", string
  >>;
};

// "Stockholms kommun" blir "Stockholm", men "Borås kommun" blir "Borås".
const town = (name?: string) =>
  name?.endsWith(" kommun") ? name.slice(0, -7).replace(/(?<!ås|fors|näs|Grum)s$/, "") : name;

function toPlace({ geometry, properties: p }: Feature): Place | null {
  if (p.countrycode !== "SE" || p.osm_value === "administrative" || p.osm_value === "municipality") return null;
  const street = p.street && [p.street, p.housenumber].filter(Boolean).join(" ");
  const isTown = p.type === "city";
  const label = (p.type === "house" && p.housenumber ? street ?? p.name : p.name ?? street) ?? p.postcode;
  const city = town(isTown ? p.name : p.city ?? p.district ?? p.name);
  if (!label || !city) return null;
  const detail = isTown ? p.county : [p.postcode, city === label ? p.county : city].filter(Boolean).join(" ");
  const [lng, lat] = geometry.coordinates;
  return { label, detail: detail ?? "", city, lat, lng };
}

async function photon(path: string, init?: RequestInit): Promise<Place[]> {
  const response = await fetch(`${PHOTON_URL}${path}`, {
    ...init,
    headers: { "user-agent": "Fixli (https://fixli.se)" },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Platssökning: ${response.status}`);
  const { features } = (await response.json()) as { features: Feature[] };
  const seen = new Set<string>();
  return features.map(toPlace).filter((p): p is Place => {
    const key = `${p?.label}|${p?.detail}`;
    return p !== null && !seen.has(key) && Boolean(seen.add(key));
  });
}

export async function findPlaces(query: string) {
  const places = await photon(`/api/?q=${encodeURIComponent(query)}&limit=8&bbox=10.5,55,24.5,69.5`, {
    next: { revalidate: 86_400 },
  } as RequestInit);
  // Orten själv går före gator och torp som råkar heta likadant.
  const rank = (p: Place) => (p.label === p.city && !/\d/.test(p.detail) ? 0 : 1);
  return places.sort((a, b) => rank(a) - rank(b));
}

export const placeAt = async (lat: number, lng: number) =>
  (await photon(`/reverse?lat=${lat}&lon=${lng}&limit=1`, { cache: "no-store" }))[0] ?? null;
