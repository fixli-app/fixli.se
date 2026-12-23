"use client";

import { useState } from "react";
import { Check, UserPlus } from "lucide-react";

export function InviteButton({ className = "btn-quiet" }: { className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => {
      const url = location.origin;
      const text = "Jag använder Fixli för att få och ge hjälp här i närheten. Kom med du också!";
      try {
        if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: "Fixli", text, url });
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      } catch {
        // Användaren stängde delningsrutan.
      }
    }}>
      {copied ? <Check size={19} aria-hidden /> : <UserPlus size={19} aria-hidden />}
      <span aria-live="polite">{copied ? "Texten är kopierad" : "Bjud in en granne"}</span>
    </button>
  );
}
