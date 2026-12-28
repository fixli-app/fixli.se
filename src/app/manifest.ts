import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Fixli", short_name: "Fixli", description: "Privatpersoner som hjälper varandra med vardagen.", lang: "sv", start_url: "/", scope: "/",
    display: "standalone", background_color: "#f7faf9", theme_color: "#f7faf9", categories: ["lifestyle", "social"],
    icons: [
      { src: "/ikoner/192.png", sizes: "192x192", type: "image/png" }, { src: "/ikoner/512.png", sizes: "512x512", type: "image/png" },
      { src: "/ikoner/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" }, { src: "/ikoner/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Visas i Androids och Chromes ruta när man installerar.
    screenshots: [
      { src: "/bilder/app-start.jpg", sizes: "780x1688", type: "image/jpeg", form_factor: "narrow", label: "Skriv vad du behöver, så gör Fixli annonsen" },
      { src: "/bilder/app-skapa.jpg", sizes: "780x1688", type: "image/jpeg", form_factor: "narrow", label: "Lägg upp en annons på en minut" },
      { src: "/bilder/app-dator.jpg", sizes: "1280x800", type: "image/jpeg", form_factor: "wide", label: "Fixli på datorn" },
    ],
    shortcuts: [{ name: "Skapa annons", url: "/skapa" }, { name: "Karta", url: "/sok" }, { name: "Meddelanden", url: "/meddelanden" }],
  };
}