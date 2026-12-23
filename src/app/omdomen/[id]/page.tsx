import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { InterestActions, ReviewForm } from "@/components/social";
import { formatDate, personName } from "@/lib/shared";
import { getInterest, requireUser } from "@/lib/social";

export const metadata: Metadata = { title: "Omdöme", robots: { index: false } };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/omdomen/${id}`);
  const interest = await getInterest(id);
  if (!interest || interest.status !== "accepted") notFound();
  const name = personName(interest.other);
  const ready = interest.my_done && interest.other_done;
  return (
    <div className="wrap grid max-w-4xl items-start gap-10 pt-8 md:grid-cols-[1fr_17rem] lg:pt-12">
      <div>
        <p className="text-muted">{interest.listing.title}</p>
        <h1 className="mb-6 mt-1 text-3xl font-extrabold sm:text-4xl">{ready ? `Hur var det med ${name}?` : "Är jobbet klart?"}</h1>
        {ready ? <ReviewForm id={id} name={name} reviewed={interest.reviewed} /> : (
          <>
            {!ready && <p className="mb-5 text-lg text-muted">När ni båda har bekräftat kan ni lämna omdömen om varandra.</p>}
            <InterestActions interest={interest} />
          </>
        )}
        {ready && !interest.reviewed && interest.review_until && <p className="mt-6 text-sm text-muted">Du kan lämna omdöme till och med {formatDate(interest.review_until)}. {name} ser det först när ni båda har skrivit, eller när tiden har gått ut.</p>}
      </div>
      <Image src="/bilder/hjalp.webp" alt="" width={1000} height={1000} sizes="272px" className="hidden h-auto w-full rounded-3xl bg-white p-4 md:block" />
    </div>
  );
}