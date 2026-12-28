import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", ".next-demo/**", ".next-build/**", "public/maplibre/**", "next-env.d.ts", "assets/**"] },
  ...nextVitals,
  ...nextTs,
  { files: ["tests/**", "scripts/**"], rules: { "@typescript-eslint/no-explicit-any": "off" } },
];
export default config;
