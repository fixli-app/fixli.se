// Delas av server och klient. Inga hemligheter eller serveranrop här.

export type Kind = "seek" | "offer";
export type PriceType = "fixed" | "hourly" | "offers" | "swap";
export type Timing = "date" | "flexible" | "asap" | "recurring";

export type Category = {
  id: number;
  parent_id: number | null;
  slug: string;
  name: string;
  description: string;
  keywords: string[];
  image: string | null;
  requires_license: boolean;
};

export type ListingSummary = {
  id: string;
  short_id: string;
  slug: string;
  kind: Kind;
  title: string;
  excerpt: string;
  category_id: number;
  price_type: PriceType;
  price_amount: number | null;
  timing: Timing;
  starts_on: string | null;
  urgent: boolean;
  city: string;
  city_slug: string;
  lat: number;
  lng: number;
  published_at: string;
  distance_m: number | null;
  image: string | null;
};

// Godkända bilder. "s" är en liten beskuren version för kort och listor.
export const mediaUrl = (path: string, size?: "s") =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/${path}${size ? "-s" : ""}.webp`;

export type ListingImage = { id: string; path: string | null; alt: string; width: number; height: number; state: string };
export type OwnImage = { id: string; upload_path: string; alt: string; review_state: string };

export type Place = { label: string; detail: string; city: string; lat: number; lng: number };

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; field?: string };

export const PRICE_TYPES: Record<PriceType, string> = {
  fixed: "Fast pris",
  hourly: "Timpris",
  offers: "Lämna förslag",
  swap: "Gentjänst",
};
export const TIMINGS: Record<Timing, string> = {
  asap: "Så snart som möjligt",
  date: "Ett visst datum",
  flexible: "Flexibelt",
  recurring: "Återkommande",
};
export const KINDS: Record<Kind, string> = { seek: "Söker hjälp", offer: "Erbjuder hjälp" };
export const RADII = [2, 5, 10, 20, 50];
export const DEFAULT_RADIUS = 10;

export type Filters = {
  q: string;
  typ: "" | "soker" | "erbjuder";
  kategori: string[];
  plats: string;
  lat: number | null;
  lng: number | null;
  radie: number;
  omrade: [number, number, number, number] | null;
  ersattning: PriceType[];
  maxpris: number | null;
  nar: Timing[];
  bild: boolean;
  konto: boolean;
  sort: "nyast" | "narmast";
};

type RawParams = Record<string, string | string[] | undefined>;

export function parseFilters(params: RawParams): Filters {
  const text = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim().slice(0, 120) : "";
  };
  const list = (key: string) => [...new Set(text(key).split(",").filter(Boolean))].slice(0, 25);
  const number = (key: string, min: number, max: number) => {
    const value = Number(text(key));
    return text(key) !== "" && value >= min && value <= max ? value : null;
  };
  const lat = number("lat", 54, 70);
  const lng = number("lng", 9, 26);
  const box = text("omrade").split(",").map(Number);
  const validBox =
    box.length === 4 && box.every(Number.isFinite) && Math.abs(box[0]!) <= 180 && Math.abs(box[2]!) <= 180 &&
    Math.abs(box[1]!) <= 85 && Math.abs(box[3]!) <= 85 && box[0]! < box[2]! && box[1]! < box[3]!;
  const typ = text("typ");
  return {
    q: text("q").slice(0, 80),
    typ: typ === "soker" || typ === "erbjuder" ? typ : "",
    kategori: list("kategori"),
    plats: text("plats"),
    lat: lng === null ? null : lat,
    lng: lat === null ? null : lng,
    radie: RADII.includes(Number(text("radie"))) ? Number(text("radie")) : DEFAULT_RADIUS,
    omrade: validBox ? (box as Filters["omrade"]) : null,
    ersattning: list("ersattning").filter((v): v is PriceType => Object.hasOwn(PRICE_TYPES, v)),
    maxpris: number("maxpris", 1, 1_000_000),
    nar: list("nar").filter((v): v is Timing => Object.hasOwn(TIMINGS, v)),
    bild: text("bild") === "1",
    konto: text("konto") === "1",
    sort: text("sort") === "narmast" ? "narmast" : "nyast",
  };
}

export function searchHref(filters: Partial<Filters>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === null || value === undefined || value === "" || value === false) continue;
    if (Array.isArray(value)) {
      if (value.length) query.set(key, key === "omrade" ? value.map((v) => Number(v).toFixed(4)).join(",") : value.join(","));
    } else if (!(key === "sort" && value === "nyast") && !(key === "radie" && value === DEFAULT_RADIUS)) {
      query.set(key, value === true ? "1" : String(value));
    }
  }
  const text = query.toString().replaceAll("%2C", ",");
  return text ? `/sok?${text}` : "/sok";
}

// Samma regler som private.slugify i databasen.
export function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[åäáàæ]/g, "a")
    .replace(/[öøó]/g, "o")
    .replace(/[éè]/g, "e")
    .replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function priceLabel(l: { price_type: PriceType; price_amount: number | null }) {
  const amount = l.price_amount?.toLocaleString("sv-SE");
  if (l.price_type === "fixed") return `${amount} kr`;
  if (l.price_type === "hourly") return `${amount} kr/tim`;
  return PRICE_TYPES[l.price_type];
}

// Mittenspannet bland priserna. Kräver minst fem annonser, annars säger siffran ingenting.
export function priceRange(listings: Pick<ListingSummary, "price_type" | "price_amount">[], type: "fixed" | "hourly") {
  const amounts = listings.filter((l) => l.price_type === type && l.price_amount).map((l) => l.price_amount!).sort((a, b) => a - b);
  if (amounts.length < 5) return null;
  return { low: amounts[Math.floor(amounts.length * 0.2)]!, high: amounts[Math.floor(amounts.length * 0.8)]!, count: amounts.length };
}

export const todayInSweden = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });

export const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("sv-SE", { day: "numeric", month: "long", timeZone: "Europe/Stockholm" });

export function timingLabel(l: { timing: Timing; starts_on: string | null; recurrence?: string | null }) {
  if (l.timing === "date" && l.starts_on) return formatDate(l.starts_on);
  if (l.timing === "recurring" && l.recurrence) return l.recurrence;
  return TIMINGS[l.timing];
}

export function ageLabel(date: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(date).getTime()) / 60_000));
  if (minutes < 60) return minutes < 2 ? "Nyss" : `${minutes} min sedan`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} tim sedan`;
  const days = Math.round(hours / 24);
  return days === 1 ? "I går" : days < 14 ? `${days} dagar sedan` : formatDate(date);
}

export function distanceLabel(meters: number) {
  if (meters < 950) return `${Math.max(1, Math.round(meters / 100)) * 100} m bort`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)} km bort`;
}

export function listingHref(
  l: Pick<ListingSummary, "kind" | "category_id" | "city_slug" | "slug" | "short_id">,
  categories: Category[],
) {
  const category = categories.find((c) => c.id === l.category_id)?.slug ?? "ovrigt";
  return `/${l.kind === "seek" ? "uppdrag" : "erbjuds"}/${category}/${l.city_slug}/${l.slug}-${l.short_id}`;
}

// Rubriken med ort, för sidan och sökmotorerna. Står orten redan där skrivs den inte en gång till.
export function placedTitle(title: string, city: string) {
  const text = title.trim().replace(/[.!?,;:]+$/, "");
  const mentioned = new RegExp(`(?<!\\p{L})${city.replace(/[^\p{L}\p{N} ]/gu, "\\$&")}(?!\\p{L})`, "iu").test(text);
  return mentioned ? text : `${text} i ${city}`;
}
// Tjänsten läggs till när den får plats, så att två likadana rubriker ändå skiljer sig åt.
export function searchTitle(title: string, city: string, category?: string) {
  const text = placedTitle(title, city);
  return category && text.length + category.length < 55 && !text.toLowerCase().includes(category.toLowerCase()) ? `${text} | ${category}` : text;
}
export function shorten(text: string, length: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= length ? flat : `${flat.slice(0, length - 1).replace(/\s+\S*$/, "").replace(/[.,;:-]+$/, "")}…`;
}

export function mainCategory(categories: Category[], id: number | null) {
  const own = categories.find((c) => c.id === id);
  return own?.parent_id ? categories.find((c) => c.id === own.parent_id) : own;
}

// Föreslår kategori utifrån rubriken med vanlig textmatchning.
export function suggestCategories(title: string, categories: Category[]): Category[] {
  const words = title.toLowerCase().split(/[^a-zåäöé0-9]+/).filter((w) => w.length > 1);
  const score = (text: string) =>
    Math.max(0, ...words.map((w) => {
      if (w === text) return 3;
      if (w.length < 4 || text.length < 4) return 0;
      if (w.startsWith(text) || text.startsWith(w)) return 2;
      if (w.includes(text)) return 1.5;
      // Böjningar, till exempel "tavlor" och "tavla".
      let same = 0;
      while (same < w.length && w[same] === text[same]) same++;
      return same >= 4 && same >= Math.max(w.length, text.length) - 2 ? 1 : 0;
    }));
  return categories
    .map((category) => {
      const parent = mainCategory(categories, category.id)!;
      const names = category.name.toLowerCase().split(/[^a-zåäö0-9]+/).filter((w) => w.length > 3 && w !== "till");
      const own = Math.max(0, ...names.map(score));
      const inherited = Math.max(0, ...parent.keywords.map(score));
      return { category, score: category.parent_id ? (own ? own + inherited + 1 : 0) : inherited + own / 2 };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => c.category);
}

export type Person = { id: string; display_name: string; avatar: string | null; city: string | null; created_at: string; rating: number | null; reviews: number };
export type ListingRef = Pick<ListingSummary, "id" | "short_id" | "slug" | "kind" | "title" | "category_id" | "city" | "city_slug" | "price_type" | "price_amount"> & { status: string; taken?: boolean };
// Ett uppdrag där någon redan är vald. Innehållet finns bara med för de två det gäller.
export type Ongoing = { key: string; category_id: number; city: string | null; lat: number; lng: number; listing: ListingSummary | null };
export type Interest = {
  id: string;
  message: string;
  price_amount: number | null;
  status: "sent" | "accepted" | "declined" | "withdrawn";
  review_state: string;
  created_at: string;
  role: "owner" | "sender";
  other: Person | null;
  my_done: boolean;
  other_done: boolean;
  review_until: string | null;
  reviewed: boolean;
  conversation_id: string | null;
  listing: ListingRef;
};
export type ConversationSummary = {
  id: string; last_message_at: string; title: string | null; other: Person | null; unread: number;
  last: { body: string; mine: boolean } | null;
};
export type ConversationDetail = {
  id: string; other_id: string; other: Person | null; blocked: boolean; blocked_by_me: boolean;
  listing: ListingRef | null; interest: Interest | null;
};
export type Message = { id: string; sender_id: string; body: string; image_path: string | null; review_state: string; created_at: string };
export type Profile = Person & {
  bio: string | null; skills: string[]; availability: Availability; reply_minutes: number | null; jobs: number; portfolio: ListingImage[];
  latest: { id: string; rating: number; body: string; published_at: string; author: string | null }[];
};

export const personName = (person: Person | null) => person?.display_name ?? "Borttaget konto";
export type Watch = {
  id: string; name: string; kind: Kind | null; category_ids: number[]; keywords: string[]; max_price: number | null;
  lat: number | null; lng: number | null; radius_m: number | null; area: { type: "Polygon"; coordinates: [number, number][][] } | null;
  cadence: "instant" | "daily" | "weekly"; via_email: boolean; urgent_only: boolean; active: boolean;
};
export const DAYS = { mon: "Måndag", tue: "Tisdag", wed: "Onsdag", thu: "Torsdag", fri: "Fredag", sat: "Lördag", sun: "Söndag" } as const;
export const PARTS = { morning: "Förmiddag", afternoon: "Eftermiddag", evening: "Kväll" } as const;
export type Day = keyof typeof DAYS;
export type Part = keyof typeof PARTS;
export type Availability = Partial<Record<Day, Part[]>>;
export const hasAvailability = (a: Availability) => Object.values(a).some((parts) => parts.length > 0);

export type Appointment = {
  id: string; proposer_id: string; starts_at: string; note: string; status: "proposed" | "accepted" | "declined" | "cancelled"; created_at: string;
};
export type ProfileImage = { id: string; kind: "avatar" | "portfolio"; upload_path: string; caption: string; review_state: string };

export function replyLabel(minutes: number | null) {
  if (minutes === null) return null;
  if (minutes <= 60) return "Svarar oftast inom en timme";
  if (minutes <= 360) return "Svarar oftast inom några timmar";
  return minutes <= 1440 ? "Svarar oftast inom ett dygn" : "Svarar oftast efter några dagar";
}

// Tolkar datum och klockslag som svensk tid, även om enheten står på en annan tidszon.
export function stockholmTime(date: string, time: string) {
  const guess = new Date(`${date}T${time}:00Z`);
  if (Number.isNaN(guess.getTime())) return null;
  const shown = new Date(`${guess.toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" }).replace(" ", "T")}Z`);
  return new Date(2 * guess.getTime() - shown.getTime()).toISOString();
}