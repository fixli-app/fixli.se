import type { FeatureCollection } from "geojson";
import { AttributionControl, GeolocateControl, Map as MapLibre, NavigationControl, setWorkerUrl, type GeoJSONSource, type LngLatBoundsLike } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export const SWEDEN: LngLatBoundsLike = [[10.6, 55.2], [24.3, 69.1]];

const light: Record<string, [string, string]> = {
  background: ["background-color", "#f5f8f6"],
  water: ["fill-color", "#b5dcd9"],
  waterway: ["line-color", "#b5dcd9"],
  park: ["fill-color", "#d8eadb"],
  landcover_wood: ["fill-color", "#dcebdd"],
  landuse_residential: ["fill-color", "#eef3f0"],
  building: ["fill-color", "#e2e9e6"],
};
const dark: Record<string, [string, string]> = {
  background: ["background-color", "#182326"],
  water: ["fill-color", "#0e3438"],
  waterway: ["line-color", "#0e3438"],
  landcover_wood: ["fill-color", "#1a2b29"],
  landuse_park: ["fill-color", "#1a2f2b"],
  landuse_residential: ["fill-color", "#1b272a"],
  building: ["fill-color", "#223035"],
  highway_path: ["line-color", "#26353a"],
  highway_minor: ["line-color", "#2b3b40"],
  highway_major_casing: ["line-color", "#1b272a"],
  highway_major_inner: ["line-color", "#374a50"],
  highway_major_subtle: ["line-color", "#33454a"],
  highway_motorway_casing: ["line-color", "#1b272a"],
  highway_motorway_inner: ["line-color", "#456067"],
  highway_motorway_subtle: ["line-color", "#3b5157"],
  railway: ["line-color", "#2b3b40"],
  railway_transit: ["line-color", "#2b3b40"],
  railway_minor: ["line-color", "#2b3b40"],
  "aeroway-area": ["fill-color", "#1f2c30"],
  "aeroway-runway": ["line-color", "#2b3b40"],
  "aeroway-runway-casing": ["line-color", "#1f2c30"],
};

export const prefersDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

export function createMap(container: HTMLElement, options: { bounds?: LngLatBoundsLike; center?: [number, number]; zoom?: number; embedded?: boolean } = {}) {
  setWorkerUrl(new URL("/maplibre/maplibre-gl-worker.mjs", location.origin).href);
  const isDark = prefersDark();
  const map = new MapLibre({
    container,
    style: `https://tiles.openfreemap.org/styles/${isDark ? "dark" : "positron"}`,
    ...(options.center ? { center: options.center, zoom: options.zoom ?? 12 } : { bounds: options.bounds ?? SWEDEN }),
    attributionControl: false,
    // Inbäddad i en sida ska rullning flytta sidan, inte kartan.
    cooperativeGestures: options.embedded ?? false,
    dragRotate: false,
    pitchWithRotate: false,
    maxZoom: 17,
    minZoom: 3,
    locale: {
      "NavigationControl.ZoomIn": "Zooma in",
      "NavigationControl.ZoomOut": "Zooma ut",
      "GeolocateControl.FindMyLocation": "Visa var jag är",
      "GeolocateControl.LocationNotAvailable": "Platsen går inte att hämta",
      "AttributionControl.ToggleAttribution": "Visa kartkällor",
      "Map.Title": "Karta",
      "CooperativeGesturesHandler.WindowsHelpText": "Håll ner Ctrl och rulla för att zooma",
      "CooperativeGesturesHandler.MacHelpText": "Håll ner ⌘ och rulla för att zooma",
      "CooperativeGesturesHandler.MobileHelpText": "Använd två fingrar för att flytta kartan",
    },
  });
  map.touchZoomRotate.disableRotation();
  // På mobilen täcker listan kartans nederkant, så källorna visas upptill.
  map.addControl(new AttributionControl({ compact: true }), window.innerWidth < 1024 ? "top-left" : "bottom-right");
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new GeolocateControl({ fitBoundsOptions: { maxZoom: 13 } }), "top-right");
  // Källorna fälls ihop bakom en knapp på små skärmar.
  if (window.innerWidth < 1024) {
    map.once("idle", () => container.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
  }
  map.once("style.load", () => {
    for (const [layer, [property, color]] of Object.entries(isDark ? dark : light)) {
      if (map.getLayer(layer)) map.setPaintProperty(layer, property as "fill-color", color);
    }
    for (const layer of map.getStyle().layers) {
      if (layer.type !== "symbol" || !("source-layer" in layer)) continue;
      if (["place", "water_name"].includes(layer["source-layer"] ?? "")) {
        map.setLayoutProperty(layer.id, "text-field", ["coalesce", ["get", "name:sv"], ["get", "name"]]);
      }
    }
  });
  return map;
}

export function circleBounds(lat: number, lng: number, meters: number): [[number, number], [number, number]] {
  const dLat = meters / 111_320;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  return [[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]];
}

// Ritar, flyttar eller tar bort en cirkel på kartan.
export function drawCircle(map: MapLibre, circle: { lat: number; lng: number; meters: number } | null) {
  const data: FeatureCollection = { type: "FeatureCollection", features: [] };
  if (circle) {
    const [[west, south]] = circleBounds(circle.lat, circle.lng, circle.meters);
    const ring = Array.from({ length: 73 }, (_, i) => {
      const angle = (i / 36) * Math.PI;
      return [circle.lng + (circle.lng - west) * Math.cos(angle), circle.lat + (circle.lat - south) * Math.sin(angle)];
    });
    data.features.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });
  }
  const apply = () => {
    const source = map.getSource<GeoJSONSource>("circle");
    if (source) return void source.setData(data);
    const color = prefersDark() ? "#6fd0c4" : "#00786d";
    map.addSource("circle", { type: "geojson", data });
    map.addLayer({ id: "circle-fill", type: "fill", source: "circle", paint: { "fill-color": color, "fill-opacity": 0.1 } });
    map.addLayer({ id: "circle-line", type: "line", source: "circle", paint: { "line-color": color, "line-width": 2, "line-dasharray": [2, 1.5] } });
  };
  if (map.isStyleLoaded() || map.getSource("circle")) apply();
  else map.once("load", apply);
}
