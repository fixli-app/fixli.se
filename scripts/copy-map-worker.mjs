// Kartans bakgrundstråd måste ligga som egen fil på vår domän.
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("public/maplibre", { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  await copyFile(`node_modules/maplibre-gl/dist/${file}`, `public/maplibre/${file}`);
}
