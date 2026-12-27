"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Marker, type Map as MapLibre } from "maplibre-gl";
import Supercluster from "supercluster";
import { CategoryIcon } from "@/components/category-icon";
import { KINDS, mainCategory, priceLabel, type Category, type Filters, type ListingSummary, type Ongoing } from "@/lib/shared";
import { circleBounds, createMap, drawCircle, SWEDEN } from "./map";

type Box = NonNullable<Filters["omrade"]>;

function MapMarker({ map, lng, lat, zIndex, children }: { map: MapLibre; lng: number; lat: number; zIndex: number; children: React.ReactNode }) {
  const [element] = useState(() => document.createElement("div"));
  const marker = useRef<Marker | null>(null);
  useEffect(() => {
    const added = new Marker({ element }).setLngLat([lng, lat]).addTo(map);
    marker.current = added;
    return () => void added.remove();
  }, [map, element, lng, lat]);
  useEffect(() => {
    if (marker.current) marker.current.getElement().style.zIndex = String(zIndex);
  }, [zIndex, map, lng, lat]);
  return createPortal(children, element);
}

export default function ResultsMap({
  listings, ongoing = [], categories, filters, activeId, onSelect, onHover, onArea, bottomPadding = 0, embedded = false,
}: {
  listings: ListingSummary[];
  ongoing?: Ongoing[];
  categories: Category[];
  filters: Filters;
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  onArea: (box: Box | null) => void;
  bottomPadding?: number;
  embedded?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<{ box: Box; zoom: number } | null>(null);
  const initial = useRef(filters);
  const handlers = useRef({ onSelect, onArea });
  useEffect(() => {
    handlers.current = { onSelect, onArea };
  });

  useEffect(() => {
    let created: MapLibre;
    try {
      const { omrade } = initial.current;
      created = createMap(container.current!, { embedded, ...(omrade && { bounds: omrade }) });
    } catch {
      // Webbläsaren saknar WebGL. Listan fungerar ändå.
      queueMicrotask(() => setFailed(true));
      return;
    }
    const read = (): Box => {
      const b = created.getBounds();
      return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    };
    const update = () => setView({ box: read(), zoom: created.getZoom() });
    created.on("load", update);
    created.on("moveend", (event) => {
      update();
      // Bara när en människa flyttat kartan, inte när den anpassas till fönster eller sökning.
      if (("originalEvent" in event && event.originalEvent) || "chosen" in event || "geolocateSource" in event) {
        handlers.current.onArea(read());
      }
    });
    created.on("click", () => handlers.current.onSelect(null));
    queueMicrotask(() => {
      setMap(created);
      update();
    });
    const observer = new ResizeObserver(() => created.resize());
    observer.observe(container.current!);
    return () => {
      observer.disconnect();
      created.remove();
    };
  }, [embedded]);

  // Panorerar till träffarna när sökningen ändras, men inte när användaren valt en kartruta.
  const { lat, lng, radie, omrade } = filters;
  useEffect(() => {
    if (!map) return;
    const near = lat !== null && lng !== null && !omrade;
    drawCircle(map, near ? { lat, lng, meters: radie * 1000 } : null);
    if (omrade) return;
    let bounds = SWEDEN;
    if (near) bounds = circleBounds(lat, lng, radie * 1000);
    else if (listings.length) {
      const lngs = listings.map((l) => l.lng);
      const lats = listings.map((l) => l.lat);
      bounds = [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
    }
    const height = map.getContainer().clientHeight;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    map.fitBounds(
      bounds,
      { padding: { top: 60, left: 40, right: 60, bottom: 40 + Math.min(bottomPadding, height / 2) }, maxZoom: 14, duration: reduced ? 0 : 700 },
    );
  }, [map, listings, lat, lng, radie, omrade, bottomPadding]);

  const index = useMemo(() => {
    const cluster = new Supercluster<{ listing: ListingSummary }>({ radius: 54, maxZoom: 15 });
    return cluster.load(
      listings.map((listing) => ({
        type: "Feature", properties: { listing }, geometry: { type: "Point", coordinates: [listing.lng, listing.lat] },
      })),
    );
  }, [listings]);
  const features = view ? index.getClusters(view.box, Math.round(view.zoom)) : [];

  return (
    <div className="relative h-full w-full bg-tint">
      <div ref={container} className="h-full w-full" />
      {failed && (
        <p role="status" className="absolute inset-0 grid place-items-center p-8 text-center text-lg">
          Kartan kan inte visas i den här webbläsaren. Alla annonser finns i listan.
        </p>
      )}
      {/* Pågående uppdrag är bara lugna prickar, så att de lediga syns tydligast. */}
      {map && ongoing.map((item) => (
        <MapMarker key={item.key} map={map} lng={item.lng} lat={item.lat} zIndex={0}>
          <span title="Pågående" className="pointer-events-none block size-3.5 rounded-full border-2 border-surface bg-muted opacity-60 shadow-sm" />
        </MapMarker>
      ))}
      {map && features.map((feature) => {
        const [fLng, fLat] = feature.geometry.coordinates as [number, number];
        if ("cluster" in feature.properties) {
          const { cluster_id: id, point_count: count } = feature.properties;
          const active = activeId !== null && index.getLeaves(id, Infinity).some((leaf) => leaf.properties.listing.id === activeId);
          const size = count < 10 ? 44 : count < 30 ? 52 : 62;
          return (
            <MapMarker key={`c${id}`} map={map} lng={fLng} lat={fLat} zIndex={active ? 3 : 1}>
              <button
                type="button"
                aria-label={`${count} annonser här, zooma in`}
                onClick={(event) => {
                  event.stopPropagation();
                  map.easeTo(
                    { center: [fLng, fLat], zoom: Math.min(index.getClusterExpansionZoom(id) + 0.3, 17), offset: [0, -bottomPadding / 2] },
                    { chosen: true },
                  );
                }}
                style={{ width: size, height: size }}
                className={`grid cursor-pointer place-items-center rounded-full border-3 border-surface font-bold text-on-primary shadow-lg ring-6 ring-primary/20 transition-transform hover:scale-108 ${active ? "scale-110 bg-ink text-page" : "bg-primary"}`}
              >
                {count}
              </button>
            </MapMarker>
          );
        }
        const { listing } = feature.properties as { listing: ListingSummary };
        const active = listing.id === activeId;
        const seek = listing.kind === "seek";
        return (
          <MapMarker key={listing.id} map={map} lng={fLng} lat={fLat} zIndex={active ? 4 : 2}>
            <button
              type="button"
              aria-label={`${listing.title}, ${KINDS[listing.kind]}, ${priceLabel(listing)}`}
              aria-pressed={active}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(listing.id);
              }}
              onPointerEnter={(event) => event.pointerType === "mouse" && onHover(listing.id)}
              onPointerLeave={() => onHover(null)}
              className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-full border-2 pl-1 pr-3 text-sm font-bold shadow-md transition-transform hover:scale-106 ${
                active ? "scale-112 border-ink bg-ink text-page" : "border-surface bg-surface text-ink"
              }`}
            >
              <span className={`grid size-7 place-items-center rounded-full ${seek ? "bg-seek text-on-seek" : "bg-primary text-on-primary"}`}>
                <CategoryIcon slug={mainCategory(categories, listing.category_id)?.slug} size={16} />
              </span>
              {listing.price_type === "offers" ? "Förslag" : priceLabel(listing)}
            </button>
          </MapMarker>
        );
      })}
    </div>
  );
}
