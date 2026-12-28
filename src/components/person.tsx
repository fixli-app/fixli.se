import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { mediaUrl, personName, type Person } from "@/lib/shared";

export function Avatar({ name, path, size = 48 }: { name: string; path?: string | null; size?: number }) {
  if (path) return <Image src={mediaUrl(path, "s")} alt="" width={size} height={size} unoptimized style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover" />;
  return (
    <span aria-hidden style={{ width: size, height: size, fontSize: size * 0.4 }} className="grid shrink-0 place-items-center rounded-full bg-primary font-bold text-on-primary">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

export function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span role="img" aria-label={`${value.toLocaleString("sv-SE")} av 5`} className="inline-flex gap-0.5 text-star">
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} aria-hidden fill={n <= Math.round(value) ? "currentColor" : "none"} />)}
    </span>
  );
}

export function Rating({ person }: { person: Pick<Person, "rating" | "reviews"> }) {
  if (person.rating === null) return <span className="text-sm text-muted">Inga omdömen än</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Star size={15} aria-hidden fill="currentColor" className="text-star" />
      <strong>{person.rating.toLocaleString("sv-SE", { minimumFractionDigits: 1 })}</strong>
      <span className="text-muted">({person.reviews} {person.reviews === 1 ? "omdöme" : "omdömen"})</span>
    </span>
  );
}

export function PersonLine({ person, size, missing = personName(null) }: { person: Person | null; size?: number; missing?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={person?.display_name ?? missing} path={person?.avatar} size={size} />
      <div className="min-w-0">
        {person ? (
          <>
            <Link href={`/profil/${person.id}`} className="block truncate font-bold hover:text-primary hover:underline">{person.display_name}</Link>
            <Rating person={person} />
          </>
        ) : <p className="font-bold">{missing}</p>}
      </div>
    </div>
  );
}
