"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CirclePlus, House, Map, MessageCircle, UserRound } from "lucide-react";
import { contactEmail } from "@/lib/contact";

const items = [
  ["/", "Hem", House],
  ["/sok", "Karta", Map],
  ["/skapa", "Skapa", CirclePlus],
  ["/meddelanden", "Chatt", MessageCircle],
  ["/konto", "Konto", UserRound],
] as const;

export function HeaderBar({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const width = path === "/sok" || path.startsWith("/meddelanden") ? "px-4 sm:px-6" : "wrap";
  return <div className={`${width} flex h-[4.5rem] items-center justify-between gap-3`}>{children}</div>;
}

export function Dot({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full border-2 border-surface bg-seek px-1 text-[0.6875rem] font-bold leading-none text-on-seek">
      <span className="sr-only">Olästa: </span>{count > 9 ? "9+" : count}
    </span>
  );
}

export function BottomNav({ unread }: { unread: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Snabbmeny" className="fixed inset-x-0 bottom-0 z-30 border-t print:hidden border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid h-16 grid-cols-5">
        {items.map(([href, label, Icon]) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={`flex h-full flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? "text-primary" : "text-muted"}`}>
                <span className="relative">
                  <Icon size={href === "/skapa" ? 26 : 22} aria-hidden strokeWidth={active ? 2.5 : 2} />
                  {href === "/meddelanden" && <Dot count={unread} />}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const columns = (signedIn: boolean): [string, [string, string][]][] => [
  ["Hitta", [["/sok", "Karta och annonser"], ["/smajobb", "Småjobb nära dig"], ["/tjana-extra-pengar", "Tjäna extra pengar"], ["/skapa", "Skapa annons"], ["/bevakningar", "Bevakningar"], signedIn ? ["/konto", "Mitt konto"] : ["/skapa-konto", "Skapa konto"], ["/installera", "Fixli som app"]]],
  ["Hjälp", [["/hjalp", "Vanliga frågor"], ["/kontakt", "Kontakt"], ["/regler", "Regler"], ["/tjana-pengar-lagligt", "Tjäna pengar lagligt"]]],
  ["Om oss", [["/om", "Om Fixli"], ["/villkor", "Villkor"], ["/integritet", "Integritet"], ["/cookies", "Cookies"], ["/tillganglighet", "Tillgänglighet"]]],
];

export function Footer({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  if (path === "/sok" || path.startsWith("/meddelanden")) return null;
  return (
    <footer className="mt-24 border-t border-line bg-surface print:hidden">
      <div className="wrap grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="text-muted">
          <p className="text-lg font-bold text-ink">Fixli</p>
          <p className="mt-2">Privatpersoner som hjälper varandra.</p>
          <a href={`mailto:${contactEmail}`} className="mt-2 inline-block break-all py-1.5 hover:text-ink hover:underline">{contactEmail}</a>
          {process.env.NEXT_PUBLIC_COMPANY_NAME && <address className="mt-4 text-sm not-italic">{process.env.NEXT_PUBLIC_COMPANY_NAME}<br />Org.nr {process.env.NEXT_PUBLIC_COMPANY_NUMBER}<br />{process.env.NEXT_PUBLIC_COMPANY_ADDRESS}</address>}
        </div>
        {columns(signedIn).map(([title, links]) => (
          <nav key={title} aria-label={title}>
            <p className="font-bold">{title}</p>
            <ul className="mt-2">{links.map(([href, label]) => <li key={href}><Link href={href} className="inline-block py-1.5 text-muted hover:text-ink hover:underline">{label}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line"><div className="wrap flex flex-col gap-1.5 py-5 text-muted sm:flex-row sm:items-baseline sm:justify-between">
        <p className="text-sm">Fixli drivs av <a href="https://teknikgubbarna.se" target="_blank" rel="noopener" className="font-semibold underline underline-offset-2 hover:text-ink">Teknikgubbarna.se</a></p>
        <p className="text-[0.625rem] opacity-90">Webbdesign: Haris Hasanbegovic, Höganäs</p>
      </div></div>
    </footer>
  );
}
