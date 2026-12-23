// Tillåter bara sidor på den egna webbplatsen.
export const safePath = (path: string | null | undefined, fallback = "/konto") =>
  path && /^\/(?![/\\])[^\\\s]*$/.test(path) ? path : fallback;