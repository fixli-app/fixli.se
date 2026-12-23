// Skapar ett adminkonto, eller ger ett befintligt konto rollen. Kör: npm run admin -- namn@example.com "Namn"
import { randomInt } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const [email, name = "Admin"] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!email || !process.env.SUPABASE_SECRET_KEY) throw new Error("Ange e-post, och fyll i SUPABASE_SECRET_KEY i .env.local.");

const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
const password = Array.from({ length: 20 }, () => letters[randomInt(letters.length)]).join("");

const created = await admin.auth.admin.createUser({
  email, password, email_confirm: true, user_metadata: { display_name: name, age_confirmed: "true" },
});
let id = created.data.user?.id;
if (created.error) {
  if (created.error.code !== "email_exists") throw created.error;
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  id = data.users.find((u) => u.email === email.toLowerCase())?.id;
  console.log("Kontot fanns redan. Lösenordet är oförändrat.");
} else {
  await writeFile("ADMIN-INLOGGNING.txt", `Adress: ${process.env.NEXT_PUBLIC_SITE_URL}/logga-in\nE-post: ${email}\nLösenord: ${password}\n\nByt lösenord under Konto och radera sedan den här filen.\n`);
  console.log("Kontot är skapat. Inloggningen finns i ADMIN-INLOGGNING.txt");
}
const { error } = await admin.from("user_roles").upsert({ user_id: id, role: "admin" });
if (error) throw error;
console.log("Rollen admin är satt.");