import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 pt-20">
      <h1 className="text-3xl font-extrabold">Sidan finns inte</h1>
      <p className="mb-8 mt-3 text-muted">Adressen kan vara felskriven, eller så har sidan tagits bort.</p>
      <Link href="/" className="btn">Till startsidan</Link>
    </div>
  );
}
