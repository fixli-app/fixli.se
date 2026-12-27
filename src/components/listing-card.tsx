import Image from "next/image";
import Link from "next/link";
import { SaveButton } from "@/components/favorites";
import { Clock3, Hourglass, MapPin, Zap } from "lucide-react";
import {
  ageLabel, distanceLabel, KINDS, listingHref, mainCategory, mediaUrl, priceLabel, timingLabel,
  type Category, type Kind, type ListingSummary,
} from "@/lib/shared";

export function KindBadge({ kind }: { kind: Kind }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${kind === "seek" ? "bg-seek-tint text-seek" : "bg-tint text-primary"}`}>
      <span aria-hidden className={`size-2 bg-current ${kind === "seek" ? "rounded-full" : "rotate-45 rounded-[1px]"}`} />
      {KINDS[kind]}
    </span>
  );
}

export function OngoingBadge() {
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-xs font-bold text-page"><Hourglass size={12} aria-hidden /> Pågående</span>;
}

export function ListingCard({ listing, categories, active = false, compact = false, priority = false, ongoing = false }: {
  listing: ListingSummary;
  categories: Category[];
  active?: boolean;
  compact?: boolean;
  priority?: boolean;
  ongoing?: boolean;
}) {
  const category = mainCategory(categories, listing.category_id);
  return (
    <article className={`group relative flex h-full gap-4 rounded-2xl border bg-surface p-3 transition-[box-shadow,border-color] hover:shadow-lg ${active ? "border-primary shadow-lg" : "border-line"}`}>
      <Image
        src={listing.image ? mediaUrl(listing.image, "s") : category?.image ?? "/kategorier/ovrigt.webp"}
        unoptimized={Boolean(listing.image)}
        alt=""
        width={240}
        height={240}
        sizes="128px"
        priority={priority}
        className={`shrink-0 rounded-xl object-cover ${compact ? "size-24" : "h-auto min-h-28 w-28 sm:w-32"}`}
      />
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <SaveButton id={listing.id} className={`absolute z-10 ${compact ? "bottom-2 right-2" : "right-2 top-2"}`} />
        <div className={`flex flex-wrap items-center gap-2 ${compact ? "" : "pr-9"}`}>
          {ongoing ? <OngoingBadge /> : <KindBadge kind={listing.kind} />}
          {!ongoing && listing.urgent && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-seek">
              <Zap size={14} aria-hidden fill="currentColor" /> Brådskande
            </span>
          )}
        </div>
        <h3 className={`mt-1.5 line-clamp-2 font-bold leading-snug group-hover:text-primary ${compact ? "" : "text-lg"}`}>
          <Link href={listingHref(listing, categories)} className="after:absolute after:inset-0 after:rounded-2xl">
            {listing.title}
          </Link>
        </h3>
        <p className="mt-auto pt-1.5 font-extrabold">{priceLabel(listing)}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
          <span className="inline-flex items-center gap-1">
            <MapPin size={14} aria-hidden />
            {listing.city}
            {listing.distance_m !== null && `, ${distanceLabel(listing.distance_m)}`}
          </span>
          {!compact && (
            <span className="inline-flex items-center gap-1">
              <Clock3 size={14} aria-hidden />
              {timingLabel(listing)}
            </span>
          )}
          {!compact && <time dateTime={listing.published_at} suppressHydrationWarning>{ageLabel(listing.published_at)}</time>}
        </p>
      </div>
    </article>
  );
}
