"use client";

import { useEffect } from "react";

export function useCrashReport(error: unknown) {
  useEffect(() => {
    // Fel med digest kommer från servern, som redan har rapporterat dem.
    if (typeof error === "object" && error !== null && "digest" in error && error.digest) return;
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    navigator.sendBeacon("/api/krasch", JSON.stringify({ path: location.pathname.slice(0, 500), message: message.slice(0, 2000) }));
  }, [error]);
}
