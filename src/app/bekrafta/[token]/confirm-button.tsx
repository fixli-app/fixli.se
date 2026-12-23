"use client";

import { useState, useTransition } from "react";
import { guestConfirm } from "@/app/skapa/guest-actions";

export function ConfirmButton({ token }: { token: string }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button type="button" className="btn px-8" disabled={pending} onClick={() => startTransition(async () => {
        const result = await guestConfirm(token);
        if (result && !result.ok) setError(result.error);
      })}>Publicera annonsen</button>
      <p role="alert" className="mt-5 font-semibold text-danger empty:hidden">{error}</p>
    </>
  );
}