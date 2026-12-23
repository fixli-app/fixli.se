"use client";

import { useEffect, useRef } from "react";
import { Marker, type Map as MapLibre } from "maplibre-gl";
import { circleBounds, createMap, drawCircle, prefersDark, SWEDEN } from "./map";

// Visar ett ungefärligt område, eller en nål som går att flytta när onPick finns.
export default function PointMap({ point, meters, onPick }: {
  point: { lat: number; lng: number } | null;
  meters?: number;
  onPick?: (lat: number, lng: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const state = useRef<{ map: MapLibre; marker: Marker | null } | null>(null);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  });

  useEffect(() => {
    try {
      const map = createMap(container.current!, { bounds: SWEDEN });
      map.scrollZoom.disable();
      map.on("click", (event) => pick.current?.(event.lngLat.lat, event.lngLat.lng));
      state.current = { map, marker: null };
      return () => {
        state.current = null;
        map.remove();
      };
    } catch {
      // Utan WebGL syns bara platsens namn, som står bredvid kartan.
    }
  }, []);

  const { lat, lng } = point ?? {};
  useEffect(() => {
    const current = state.current;
    if (!current || lat === undefined || lng === undefined) return;
    const { map } = current;
    if (meters) {
      drawCircle(map, { lat, lng, meters });
      map.fitBounds(circleBounds(lat, lng, meters * 1.7), { duration: 0 });
      return;
    }
    if (current.marker) {
      current.marker.setLngLat([lng, lat]);
      map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 13) });
      return;
    }
    const marker = new Marker({ draggable: true, color: prefersDark() ? "#6fd0c4" : "#00786d", scale: 1.2 }).setLngLat([lng, lat]).addTo(map);
    marker.getElement().setAttribute("aria-label", "Nål för platsen, går att dra");
    marker.on("dragend", () => {
      const at = marker.getLngLat();
      pick.current?.(at.lat, at.lng);
    });
    current.marker = marker;
    map.jumpTo({ center: [lng, lat], zoom: 14 });
  }, [lat, lng, meters]);

  return <div ref={container} className="h-full w-full" />;
}
