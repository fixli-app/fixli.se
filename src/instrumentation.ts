import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  try {
    const { reportCrash } = await import("@/lib/crash");
    const code = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : undefined;
    // Sökvägen i koden, inte adressen, som kan innehålla en hemlig länk.
    await reportCrash("server", `${request.method} ${context.routePath}`, error instanceof Error ? error.message : String(error), code);
  } catch (failure) {
    console.error("Larmet gick inte att skicka:", failure);
  }
};
