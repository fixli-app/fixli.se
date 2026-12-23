import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Decide, type Choice } from "@/app/admin/controls";
import { isStaff } from "@/lib/staff";

// Syns bara för admin och moderatorer som loggat in med tvåstegsinloggning.
export async function StaffTools({ choices }: { choices: Choice[] }) {
  if (!choices.length || !(await isStaff())) return null;
  return (
    <section aria-label="Moderering" className="mt-5 rounded-2xl border border-dashed border-line p-4">
      <p className="mb-3 flex items-center justify-between gap-3 text-sm font-semibold"><span className="flex items-center gap-2"><ShieldCheck size={17} aria-hidden className="text-primary" /> Moderering</span><Link href="/admin/ko" className="link">Granskning</Link></p>
      <Decide choices={choices} />
    </section>
  );
}
