import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createClient, getUser } from "./supabase";

const getStatus = cache(async () => {
  if (!(await getUser())) return { roles: [] as string[], strong: false };
  const supabase = await createClient();
  const [{ data }, level] = await Promise.all([supabase.rpc("my_account"), supabase.auth.mfa.getAuthenticatorAssuranceLevel()]);
  return { roles: (data?.roles ?? []) as string[], strong: level.data?.currentLevel === "aal2" };
});

export const getRoles = async () => (await getStatus()).roles;
export async function isStaff() {
  const { roles, strong } = await getStatus();
  return roles.length > 0 && strong;
}

// Databasen gör samma kontroll. Den här styr bara vart man skickas.
export async function requireStaff(path = "/admin") {
  const { roles, strong } = await getStatus();
  if (!(await getUser())) redirect(`/logga-in?till=${encodeURIComponent(path)}`);
  if (!roles.length) notFound();
  if (!strong) redirect(`/sakerhet?till=${encodeURIComponent(path)}`);
  return { admin: roles.includes("admin") };
}

export async function requireAdmin(path: string) {
  if (!(await requireStaff(path)).admin) notFound();
}