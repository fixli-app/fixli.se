"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2, Undo2 } from "lucide-react";
import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import { createMap, prefersDark } from "./map";

export type Ring = [number, number][];

// Rita ett område genom att klicka ut hörnen. Hörnen går att ångra ett i taget.
export default function DrawMap({ ring, onChange }: { ring: Ring; onChange: (ring: Ring) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [failed, setFailed] = useState(false);
  const state = useRef({ ring, onChange });
  useEffect(() => {
    state.current = { ring, onChange };
  });

  useEffect(() => {
    let created: MapLibre;
    try {
      created = createMap(container.current!);
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    created.on("click", (event) => {
      if (state.current.ring.length < 60) state.current.onChange([...state.current.ring, [event.lngLat.lng, event.lngLat.lat]]);
    });
    created.getCanvas().style.cursor = "crosshair";
    created.on("load", () => {
      const color = prefersDark() ? "#6fd0c4" : "#00786d";
      created.addSource("ritat", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      created.addLayer({ id: "yta", type: "fill", source: "ritat", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": color, "fill-opacity": 0.18 } });
      created.addLayer({ id: "kant", type: "line", source: "ritat", paint: { "line-color": color, "line-width": 3 } });
      created.addLayer({ id: "horn", type: "circle", source: "ritat", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 6, "circle-color": "#ffffff", "circle-stroke-color": color, "circle-stroke-width": 3 } });
      const { ring: start } = state.current;
      if (start.length) {
        const lngs = start.map((p) => p[0]);
        const lats = start.map((p) => p[1]);
        created.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 50, duration: 0 });
      }
      setMap(created);
    });
    return () => created.remove();
  }, []);

  useEffect(() => {
    if (!map) return;
    const data: FeatureCollection = { type: "FeatureCollection", features: ring.map((p) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } })) };
    if (ring.length > 2) data.features.unshift({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]!]] } });
    else if (ring.length === 2) data.features.unshift({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: ring } });
    map.getSource<GeoJSONSource>("ritat")?.setData(data);
  }, [map, ring]);

  return (
    <div>
      <div className="relative h-88 overflow-hidden rounded-2xl border border-line bg-tint sm:h-112">
        <div ref={container} className="h-full w-full" />
        {failed && <p className="absolute inset-0 grid place-items-center p-6 text-center">Kartan kan inte visas här. Välj en plats och ett avstånd i stället.</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="chip disabled:opacity-50" disabled={!ring.length} onClick={() => onChange(ring.slice(0, -1))}><Undo2 size={17} aria-hidden /> Ångra hörn</button>
        <button type="button" className="chip disabled:opacity-50" disabled={!ring.length} onClick={() => onChange([])}><Trash2 size={17} aria-hidden /> Börja om</button>
        <p role="status" className="text-sm text-muted">{ring.length < 3 ? "Zooma in och klicka ut minst tre hörn." : `Området har ${ring.length} hörn.`}</p>
      </div>
    </div>
  );
}
