import { site } from "./site";

// Reklamfilmen. Den ligger på Fixli och inte hos YouTube, så att ingen spåras av att titta.
export const film = {
  title: "Fixli: hitta hjälp i närheten",
  description: "Kort animerad film. Någon söker på gräsklippning, en kartnål landar i mobilen och verktyg flyger fram och blir Fixlis logotyp.",
  src: "/bilder/fixli-film.mp4",
  poster: "/bilder/fixli-film.jpg",
  seconds: 8,
  published: "2026-12-28",
};

export const filmData = {
  "@type": "VideoObject",
  name: film.title,
  description: film.description,
  thumbnailUrl: site + film.poster,
  contentUrl: site + film.src,
  uploadDate: `${film.published}T08:00:00+01:00`,
  duration: `PT${film.seconds}S`,
  inLanguage: "sv-SE",
};