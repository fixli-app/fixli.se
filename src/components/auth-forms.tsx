"use client";

import { useActionState } from "react";
import { signIn, signUp } from "@/app/auth/actions";

export function Field({ label, hint, ...props }: { label: string; hint?: string } & React.ComponentProps<"input">) {
  const hintId = hint && `${props.name}-hint`;
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      <input {...props} required aria-describedby={hintId} className="field" />
      {hint && <span id={hintId} className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  );
}

export function AgeCheck() {
  return (
    <label className="flex min-h-12 items-center gap-3">
      <input type="checkbox" name="age" required className="size-6 accent-primary" />
      Jag är minst 18 år
    </label>
  );
}

export function ErrorText({ children }: { children?: string }) {
  return <p role="alert" className="font-semibold text-danger empty:hidden">{children}</p>;
}

export function SignUpForm({ till }: { till?: string }) {
  const [state, action, pending] = useActionState(signUp, {});
  if (state.sentTo) {
    return (
      <div role="status" className="rounded-2xl bg-tint p-6">
        <h2 className="text-xl font-bold">Kolla din e-post</h2>
        <p className="mt-2">Om {state.sentTo} går att registrera har vi skickat en länk dit. Klicka på den för att bekräfta kontot.</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="till" value={till ?? ""} />
      <Field label="Namn" name="name" defaultValue={state.name} minLength={2} maxLength={40} autoComplete="given-name" hint="Syns för andra. Förnamnet räcker." />
      <Field label="E-post" name="email" type="email" defaultValue={state.email} autoComplete="email" />
      <Field label="Lösenord" name="password" type="password" minLength={10} maxLength={72} autoComplete="new-password" hint="Minst 10 tecken." />
      <AgeCheck />
      <ErrorText>{state.error}</ErrorText>
      <button className="btn w-full" disabled={pending}>{pending ? "Skapar konto" : "Skapa konto"}</button>
    </form>
  );
}

export function SignInForm({ till }: { till?: string }) {
  const [state, action, pending] = useActionState(signIn, {});
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="till" value={till ?? ""} />
      <Field label="E-post" name="email" type="email" defaultValue={state.email} autoComplete="email" />
      <Field label="Lösenord" name="password" type="password" autoComplete="current-password" />
      <ErrorText>{state.error}</ErrorText>
      <button className="btn w-full" disabled={pending}>{pending ? "Loggar in" : "Logga in"}</button>
    </form>
  );
}
