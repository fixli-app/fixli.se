import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { include: ["tests/db/**/*.test.ts", "tests/unit/**/*.test.ts"] },
});