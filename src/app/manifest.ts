import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Fixli", short_name: "Fixli", description: "Privatpersoner som hjälper varandra med vardagen.", lang: "sv", start_url: "/", scope: "/",
    display: "standalone", background_color: "#f7faf9", theme_color: "#f7faf9", categories: ["lifestyle", "social"],
    icons: [
      { src: "/ikoner/192.png", sizes: "192x192", type: "image/png" }, { src: "/ikoner/512.png", sizes: "512x512", type: "image/png" },
      { src: "/ikoner/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" }, { src: "/ikoner/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Skapa annons", url: "/skapa" }, { name: "Karta", url: "/sok" }, { name: "Meddelanden", url: "/meddelanden" }],
  };
}