import type { Metadata } from "next";
import Image from "next/image";
import { InstallButton } from "@/components/install-button";
import { InstallGuide } from "@/components/install-guide";

export const metadata: Metadata = {
  title: "Lägg till Fixli som app",
  description: "Så lägger du till Fixli på hemskärmen i iPhone, Android eller på datorn. Gratis och klart på en halv minut.",
  alternates: { canonical: "/installera" },
};

export default function InstallPage() {
  return (
    <div className="wrap max-w-2xl pt-10 lg:pt-14">
      <Image src="/ikoner/192.png" alt="" width={80} height={80} className="size-20 rounded-3xl border border-line bg-white shadow-sm" />
      <h1 className="mt-5 text-4xl font-extrabold">Lägg till Fixli som app</h1>
      <p className="mb-7 mt-3 text-xl leading-relaxed text-muted">Då ligger Fixli bland dina andra appar och öppnas med ett tryck. Du behöver ingen appbutik, det är gratis och tar nästan ingen plats.</p>
      <InstallButton directOnly className="btn mb-6 w-full">Installera nu</InstallButton>
      <div className="panel"><InstallGuide /></div>
      <h2 className="mt-12 text-2xl font-bold">Vill du ta bort den?</h2>
      <p className="mt-3 text-lg leading-relaxed">Håll fingret på ikonen och välj Ta bort eller Avinstallera, som med andra appar. Ditt konto och dina annonser finns kvar.</p>
    </div>
  );
}
