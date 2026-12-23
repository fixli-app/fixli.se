// Stoppar bygget om långa eller halvlånga tankstreck finns i källkod eller migrationer.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const hits = [];
for (const root of ["src", "supabase"]) {
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.(tsx?|css|sql|json|md|html)$/.test(file)) continue;
    readFileSync(join(root, file), "utf8")
      .split("\n")
      .forEach((line, i) => /[\u2013\u2014]/.test(line) && hits.push(`${join(root, file)}:${i + 1}: ${line.trim()}`));
  }
}
if (hits.length) {
  console.error(`Tankstreck hittades:\n${hits.join("\n")}`);
  process.exit(1);
}
