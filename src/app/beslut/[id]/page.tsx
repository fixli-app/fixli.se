import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { appeal } from "@/app/meddelanden/actions";
import { AppealForm, AppealStatus } from "@/components/appeal-form";
import { formatDate } from "@/lib/shared";
import { getDecisions, requireUser } from "@/lib/social";

export const metadata: Metadata = { title: "Beslut", robots: { index: false } };

const what: Record<string, string> = { listing: "Din annons", image: "En av dina bilder", profile: "Din profil", message: "Ett meddelande", interest: "Ett av dina svar", review: "Ett omdöme" };
const outcome: Record<string, string> = { approve: "är godkänd", reject: "är borttagen", suspend: "är avstängt", restore: "är återställd" };
const neuter: Record<string, string> = { approve: "är godkänt", reject: "är borttaget", restore: "är återställt" };

export default async function DecisionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/beslut/${id}`, { complete: false });
  const decision = (await getDecisions()).find((d) => d.id === id);
  if (!decision) notFound();
  const { target_type: type, action } = decision;
  const account = type === "profile" && (action === "suspend" || action === "restore");
  const title = account ? `Ditt konto ${action === "suspend" ? "är avstängt" : "är öppet igen"}` : `${what[type]} ${["message", "interest", "review"].includes(type) ? neuter[action] : outcome[action]}`;
  // Sex månader, samma gräns som i databasen.
  const open = new Date(decision.created_at) > new Date(new Date().setMonth(new Date().getMonth() - 6));
  return (
    <div className="wrap max-w-2xl pt-8 lg:pt-12">
      <p className="text-muted">Beslut från Fixli, {formatDate(decision.created_at)}</p>
      <h1 className="mt-1 text-3xl font-extrabold">{title}</h1>
      <div className="panel my-6 space-y-3">
        {type === "listing" && decision.heading && <p className="text-lg font-bold">{decision.heading}</p>}
        <p><strong>Varför:</strong> {decision.reason}</p>
        {action === "suspend" && <p>Så länge kontot är avstängt kan du inte skriva, svara eller lägga upp något, och dina annonser syns inte. Du kan fortfarande <Link href="/sakerhet" className="link">hämta dina uppgifter eller radera kontot</Link>.</p>}
        {type === "listing" && action === "reject" && <p>Annonsen syns inte längre för någon annan.</p>}
        <p className="text-sm text-muted">{decision.reason.startsWith("E-postadressen hör till") ? "Beslutet är fattat automatiskt." : "Beslutet är fattat av en person på Fixli."} <Link href="/regler" className="underline">Läs reglerna</Link></p>
      </div>
      {decision.appeal ? <AppealStatus appeal={decision.appeal} answer={decision.appeal_answer} granted={decision.appeal_granted} />
        : (action === "reject" || action === "suspend") && (open ? <AppealForm send={appeal.bind(null, id)} /> : <p className="text-muted">Tiden för att överklaga har gått ut.</p>)}
    </div>
  );
}
