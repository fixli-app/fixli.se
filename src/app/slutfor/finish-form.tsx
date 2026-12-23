"use client";

import { useActionState } from "react";
import { finishAccount } from "@/app/auth/actions";
import { AgeCheck, ErrorText, Field } from "@/components/auth-forms";

export function FinishForm({ name, till }: { name: string; till: string }) {
  const [state, action, pending] = useActionState(finishAccount, {});
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="till" value={till} />
      <Field label="Namn" name="name" defaultValue={state.name ?? name} minLength={2} maxLength={40} autoComplete="given-name" hint="Syns för andra. Förnamnet räcker." />
      <AgeCheck />
      <ErrorText>{state.error}</ErrorText>
      <button className="btn w-full" disabled={pending}>{pending ? "Sparar" : "Klar"}</button>
    </form>
  );
}
