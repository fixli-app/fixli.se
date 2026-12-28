// Lokalt demoläge: samma migrationer i en databas i minnet, påhittade annonser och en liten
// ersättare för Supabases API. Når aldrig molnet. Kör: npm run demo
import { createHmac, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import QRCode from "qrcode";
import { createDb, type Row } from "../tests/db/harness.ts";
import { cities, people, samples } from "./demo-data.ts";

const API_PORT = 54321;
const APP_PORT = 3001;
const SECRET = "bara-for-lokal-demo";
const PASSWORD = "demo-losenord";
const SERVICE_KEY = "demo-hemlig";
const ROBOT = process.env.DEMO_ROBOT ?? "";
const MFA_CODE = "123456";

const db = await createDb();
const accounts = new Map<string, { id: string; password: string }>();
const factors = new Map<string, { id: string; status: string }>();
// Påhittad inloggning med Google och liknande.
// Engångslänkar från mejl, och de mejl som skickats. Läs dem på http://127.0.0.1:54321/mejl
const links = new Map<string, string>();
const outbox: { to: string; subject: string; html: string; text: string; at: Date }[] = [];
const HOOK_KEY = randomBytes(32).toString("base64");
async function authMail(type: string, email: string, redirect: string) {
  const id = accounts.get(email)?.id;
  if (!id) return;
  const token = randomBytes(24).toString("hex");
  links.set(token, id);
  const body = JSON.stringify({ user: { email }, email_data: { token: "123456", token_hash: token, redirect_to: redirect, email_action_type: type } });
  const time = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", Buffer.from(HOOK_KEY, "base64")).update(`demo.${time}.${body}`).digest("base64");
  await fetch(`http://localhost:${APP_PORT}/api/auth-mejl`, { method: "POST", body, headers: { "webhook-id": "demo", "webhook-timestamp": time, "webhook-signature": `v1,${signature}` } });
}
const linked = new Map<string, Set<string>>();
const codes = new Map<string, string>();
const files = new Map<string, { data: Buffer; type: string }>();

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sign = (body: string) => createHmac("sha256", SECRET).update(body).digest("base64url");
const literal = (value: unknown): string => {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) return literal(`{${value.map((v) => JSON.stringify(String(v))).join(",")}}`);
  return `'${(typeof value === "object" ? JSON.stringify(value) : String(value)).replaceAll("'", "''")}'`;
};
const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Otillåtet namn: ${name}`);
  return name;
};

function readToken(request: IncomingMessage): { sub: string; aal: string } | null {
  const [head, body, signature] = (request.headers.authorization ?? "").replace("Bearer ", "").split(".");
  if (!signature || sign(`${head}.${body}`) !== signature) return null;
  return JSON.parse(Buffer.from(body!, "base64url").toString());
}

async function userJson(id: string) {
  const [user] = await db.admin("select id, email, email_confirmed_at, raw_user_meta_data, created_at from auth.users where id = $1", [id]);
  const factor = factors.get(id);
  return user && { ...user, factors: factor ? [{ ...factor, factor_type: "totp", created_at: user.created_at, updated_at: user.created_at }] : [], aud: "authenticated", role: "authenticated", app_metadata: { providers: [...(linked.get(id) ?? ["email"])] }, user_metadata: user.raw_user_meta_data };
}

async function session(id: string, aal = "aal1", method = "password") {
  const expires = Math.floor(Date.now() / 1000) + 86_400;
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, aal, amr: [{ method, timestamp: expires - 86_400 }], role: "authenticated", exp: expires })}`;
  return { access_token: `${body}.${sign(body)}`, token_type: "bearer", expires_in: 86_400, expires_at: expires, refresh_token: `${id}:${aal}`, user: await userJson(id) };
}

async function addUser(name: string, email: string, password: string) {
  const id = await db.user(name);
  await db.admin("update auth.users set email = $1 where id = $2", [email, id]);
  accounts.set(email, { id, password });
  return id;
}

// Sidan som i verkligheten visas av Google eller Apple. Svarar med en adress att skicka vidare till, eller en sida.
async function authorize(params: URLSearchParams): Promise<{ location: string } | { html: string }> {
  const back = new URL(params.get("redirect_to") ?? "");
  if (back.origin !== `http://localhost:${APP_PORT}`) throw new Error("Otillåten adress");
  const email = params.get("email")?.trim().toLowerCase();
  if (params.has("avbryt")) {
    back.searchParams.set("error", "access_denied");
    return { location: back.href };
  }
  const provider = params.get("provider") ?? "google";
  if (!email && params.has("name")) {
    back.searchParams.set("error", "server_error");
    back.searchParams.set("error_description", "Error getting user email from external provider");
    return { location: back.href };
  }
  if (!email) {
    const clean = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const hidden = ["provider", "redirect_to"].map((key) => `<input type="hidden" name="${key}" value="${clean(params.get(key) ?? "")}">`).join("");
    return { html: `<!doctype html><html lang="sv"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Låtsasinloggning</title><style>body{font:17px system-ui;max-width:24rem;margin:12vh auto;padding:0 1rem;color:#263238}input,button{font:inherit;width:100%;padding:.8rem;margin:.3rem 0 1rem;box-sizing:border-box;border:1px solid #bbb;border-radius:.6rem}button{background:#263238;color:#fff;cursor:pointer}button[name]{background:none;color:inherit}</style><h1>Låtsasinloggning</h1><p>Här visas i verkligheten sidan från ${clean({ google: "Google", apple: "Apple", azure: "Microsoft", facebook: "Facebook" }[provider] ?? provider)}. I demot kan du skriva vad du vill.</p><form>${hidden}<label>Namn<input name="name" value="Vera Lind"></label><label>E-post<input name="email" type="email" value="vera.lind@example.com"></label><button>Fortsätt</button><button name="avbryt" value="1" formnovalidate>Avbryt</button></form></html>` };
  }
  let id = accounts.get(email)?.id;
  if (!id) {
    const [row] = await db.admin("insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, now(), $2) returning id", [email, JSON.stringify({ email, full_name: params.get("name") })]);
    id = row!.id as string;
    accounts.set(email, { id, password: crypto.randomUUID() });
    linked.set(id, new Set());
  } else if (!linked.has(id)) linked.set(id, new Set(["email"]));
  linked.get(id)!.add(provider);
  const code = crypto.randomUUID();
  codes.set(code, id);
  back.searchParams.set("code", code);
  return { location: back.href };
}

async function auth(path: string, params: URLSearchParams, body: Row, request: IncomingMessage): Promise<[number, unknown]> {
  const guarded = ["signup", "recover", "resend"].includes(path) || (path === "token" && params.get("grant_type") === "password");
  if (ROBOT && guarded && body.gotrue_meta_security?.captcha_token !== "XXXX.DUMMY.TOKEN.XXXX") return [400, { error_code: "captcha_failed", msg: "Saknar kontroll" }];
  if (path === "signup") {
    if (accounts.has(body.email)) return [422, { error_code: "user_already_exists", msg: "Finns redan" }];
    return [200, await session(await addUser(body.data?.display_name ?? "Ny medlem", body.email, body.password))];
  }
  if (path === "token" && params.get("grant_type") === "password") {
    const account = accounts.get(body.email);
    if (account?.password !== body.password) return [400, { error_code: "invalid_credentials", msg: "Fel uppgifter" }];
    return [200, await session(account!.id)];
  }
  if (path === "settings") return [200, { external: { email: true, google: true, azure: true, facebook: true } }];
  if (path === "token" && params.get("grant_type") === "pkce") {
    const id = codes.get(body.auth_code);
    codes.delete(body.auth_code);
    return id ? [200, await session(id)] : [400, { error_code: "flow_state_not_found", msg: "Okänd kod" }];
  }
  if (path === "token") {
    const [id, aal] = String(body.refresh_token).split(":");
    return (await userJson(id!)) ? [200, await session(id!, aal)] : [400, { msg: "Ogiltig" }];
  }
  if (path === "recover") {
    await authMail("recovery", body.email, params.get("redirect_to") ?? "");
    return [200, {}];
  }
  if (path === "resend") return [200, {}];
  if (path === "verify") {
    const id = links.get(body.token_hash);
    links.delete(body.token_hash);
    return id ? [200, await session(id, "aal1", "otp")] : [403, { error_code: "otp_expired", msg: "Gammal länk" }];
  }
  const me = readToken(request)?.sub;
  if (path === "user" && request.method === "PUT" && me) {
    const account = [...accounts.values()].find((a) => a.id === me);
    if (body.password && account) account.password = body.password;
    if (body.data) await db.admin("update auth.users set raw_user_meta_data = raw_user_meta_data || $1::jsonb where id = $2", [JSON.stringify(body.data), me]);
    return [200, await userJson(me)];
  }
  if (path === "factors" && me) {
    factors.set(me, { id: crypto.randomUUID(), status: "unverified" });
    const uri = `otpauth://totp/Fixli-demo?secret=JBSWY3DPEHPK3PXP&issuer=Fixli`;
    return [200, { id: factors.get(me)!.id, type: "totp", totp: { qr_code: await QRCode.toString(uri, { type: "svg" }), secret: "JBSWY3DPEHPK3PXP", uri } }];
  }
  if (path.endsWith("/challenge")) return [200, { id: crypto.randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 }];
  if (path.endsWith("/verify") && me) {
    if (body.code !== MFA_CODE) return [422, { error_code: "mfa_verification_failed", msg: "Fel kod" }];
    factors.get(me)!.status = "verified";
    return [200, await session(me, "aal2")];
  }
  if (path.startsWith("factors/") && request.method === "DELETE" && me) {
    factors.delete(me);
    return [200, {}];
  }
  if (path.startsWith("admin/users/") && request.method === "GET" && request.headers.apikey === SERVICE_KEY) {
    const user = await userJson(path.split("/")[2]!);
    return user ? [200, user] : [404, { msg: "Finns inte" }];
  }
  if (path.startsWith("admin/users/") && request.method === "DELETE" && request.headers.apikey === SERVICE_KEY) {
    await db.admin("delete from auth.users where id = $1", [path.split("/")[2]]);
    for (const [email, a] of accounts) if (a.id === path.split("/")[2]) accounts.delete(email);
    return [200, {}];
  }
  if (path === "user") {
    const user = await userJson(readToken(request)?.sub ?? "00000000-0000-0000-0000-000000000000");
    return user ? [200, user] : [403, { error_code: "bad_jwt", msg: "Inte inloggad" }];
  }
  return [path === "logout" ? 204 : 404, null];
}

function storage(path: string, body: Buffer, request: IncomingMessage): [number, unknown] {
  const key = path.replace(/^object\/(public\/|authenticated\/)?/, "");
  if (request.method === "GET") return files.has(key) ? [200, files.get(key)] : [404, { message: "Finns inte" }];
  if (request.method === "DELETE") {
    for (const name of JSON.parse(body.toString()).prefixes) files.delete(`${key}/${name}`);
    return [200, []];
  }
  files.set(key, { data: body, type: request.headers["content-type"] ?? "application/octet-stream" });
  return [200, { Key: key }];
}

async function rest(path: string, params: URLSearchParams, body: Row, request: IncomingMessage): Promise<[number, unknown]> {
  const token = readToken(request);
  const run = (sql: string) => request.headers.apikey === SERVICE_KEY ? db.server(sql) : (token ? db.as(token.sub, sql, [], token.aal) : db.anon(sql));
  if (path.startsWith("rpc/")) {
    const name = ident(path.slice(4));
    const [info] = await db.admin("select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [name]);
    const args = Object.entries(body).map(([key, value]) => `${ident(key)} => ${literal(value)}`).join(", ");
    if (info?.proretset) return [200, await run(`select * from public.${name}(${args})`)];
    return [200, (await run(`select public.${name}(${args}) as value`))[0]?.value ?? null];
  }
  const where: string[] = [];
  let order = "";
  for (const [key, value] of params) {
    if (key === "select" || key === "limit" || key === "offset" || key === "columns") continue;
    if (key === "order") {
      order = ` order by ${value.split(",").map((part) => {
        const [column, direction] = part.split(".");
        return `${ident(column!)} ${direction === "desc" ? "desc" : "asc"}`;
      }).join(", ")}`;
      continue;
    }
    const [, operator, operand] = /^(eq|neq|is|in)\.(.*)$/s.exec(value) ?? [];
    if (operator === "eq") where.push(`${ident(key)} = ${literal(operand)}`);
    else if (operator === "neq") where.push(`${ident(key)} <> ${literal(operand)}`);
    else if (operator === "is" && operand === "null") where.push(`${ident(key)} is null`);
    else throw new Error(`Filtret stöds inte i demot: ${key}=${value}`);
  }
  const target = `public.${ident(path)}`;
  const filter = where.length ? ` where ${where.join(" and ")}` : "";
  if (request.method === "POST") {
    const keys = Object.keys(body).map(ident);
    const back = request.headers.prefer?.includes("return=representation") ? ` returning ${(params.get("select") ?? "*").split(",").map(ident).join(", ")}` : "";
    return [201, await run(`insert into ${target} (${keys.join(", ")}) values (${Object.values(body).map(literal).join(", ")})${back}`)];
  }
  if (request.method === "PATCH") {
    await run(`update ${target} set ${Object.entries(body).map(([k, v]) => `${ident(k)} = ${literal(v)}`).join(", ")}${filter}`);
    return [204, null];
  }
  if (request.method === "DELETE") {
    await run(`delete from ${target}${filter}`);
    return [204, null];
  }
  if (request.method === "HEAD") {
    const [row] = await run(`select count(*)::int as n from ${target}${filter}`);
    return [200, { count: row!.n }];
  }
  const limit = (params.has("limit") ? ` limit ${Number(params.get("limit"))}` : "") + (params.has("offset") ? ` offset ${Number(params.get("offset"))}` : "");
  const columns = (params.get("select") ?? "*").split(",").map((c) => (c === "*" ? c : ident(c.trim()))).join(", ");
  return [200, await run(`select ${columns} from ${target}${filter}${order}${limit}`)];
}

console.log("Fyller demot med påhittade annonser");
const me = await addUser("Haris", "demo@fixli.se", PASSWORD);
const owners: string[] = [];
for (const name of people) owners.push(await addUser(name, `${name.toLowerCase()}@example.com`, PASSWORD));
const boss = await addUser("Admin", "admin@fixli.se", PASSWORD);
await db.admin("insert into public.user_roles values ($1, 'admin')", [boss]);
const slugs = new Map((await db.admin("select slug, id from public.categories")).map((c) => [c.slug as string, c.id as number]));
let n = 0;
for (const [city, lat, lng, amount] of cities) {
  for (let i = 0; i < amount; i++, n++) {
    const sample = samples[(n * 7) % samples.length]!;
    const owner = owners[n % owners.length]!;
    // Gyllene vinkeln ger en jämn men naturlig spridning runt centrum.
    const angle = n * 2.399963;
    const distance = 0.004 + 0.045 * Math.sqrt(((n * 37) % 100) / 100);
    const [saved] = await db.as(owner, `select public.save_listing(${literal({
      ...sample, category_id: slugs.get(sample.category), city,
      lat: lat + distance * Math.sin(angle) * 0.6, lng: lng + distance * Math.cos(angle),
      contact: { phone: `070-174 06 ${String(5 + (n % 90)).padStart(2, "0")}`, show_phone: true, email: "demo@example.com", show_email: n % 3 === 0 },
    })}) as r`);
    if (!saved!.r.ok) throw new Error(`Demotexten stoppades: ${sample.title}`);
    await db.as(owner, `select public.set_listing_status('${saved!.r.id}', 'publish')`);
    await db.admin("update public.listings set published_at = now() - $1::interval where id = $2", [`${n * 97} minutes`, saved!.r.id]);
  }
}

// Avslutade uppdrag, som visas som anonyma exempel. Namnen i texten ska vara borta på sidan.
const finished = await addUser("Nellie", "nellie@example.com", PASSWORD);
for (const sample of samples.filter((s) => s.kind === "seek" && s.category !== "kattpassning").slice(0, 4)) {
  const [saved] = await db.as(finished, `select public.save_listing(${literal({
    ...sample, description: `${sample.description} Fråga efter Nellie när du kommer.`, category_id: slugs.get(sample.category), city: "Kalmar", lat: 56.6634, lng: 16.3568,
    contact: { phone: "070-174 06 05", show_phone: true },
  })}) as r`);
  const { id, slug, short_id } = saved!.r;
  for (const action of ["publish", "complete"]) await db.as(finished, `select public.set_listing_status('${id}', '${action}')`);
  console.log(`Avslutat exempel: http://localhost:${APP_PORT}/uppdrag/${sample.category}/kalmar/${slug}-${short_id}`);
}

// Demokontot får en egen annons med svar, en pågående chatt och ett par omdömen.
const call = async (user: string, sql: string) => (await db.as(user, `select ${sql} as r`))[0]!.r;
async function myListing(title: string, description: string, category: string, price: number) {
  const { id } = await call(me, `public.save_listing(${literal({
    kind: "seek", title, description, category_id: slugs.get(category), price_type: "fixed", price_amount: price, timing: "flexible",
    city: "Örebro", lat: 59.2712, lng: 15.2134, contact: { phone: "070-174 06 05", show_phone: true },
  })})`);
  await call(me, `public.set_listing_status('${id}', 'publish')`);
  return id as string;
}
const shed = await myListing("Bygga ihop ett litet förråd", "Ett färdigt förråd i delar ska upp på en plan yta bakom huset. Grunden är klar och alla skruvar finns med. Vi blir två och jag bjuder på lunch.", "snickeri-bygg", 1800);
await call(owners[1]!, `public.send_interest('${shed}', 'Hej! Jag har byggt två likadana förråd och har egen skruvdragare. Kan på lördag eller söndag.', 1800)`);
await call(owners[2]!, `public.send_interest('${shed}', 'Jag bor fem minuter bort och kan de flesta kvällar efter fem.', 1500)`);
await call(owners[4]!, `public.send_interest('${shed}', 'Min pappa och jag hjälps gärna åt, så går det snabbare. Vi har vattenpass och såg.', 2000)`);
for (const [helper, title, theirs, mine] of [
  [owners[3]!, "Bära upp en tvättmaskin", "Tydlig med vad som skulle göras och hade kaffe klart när jag kom.", "Kom i tid och var försiktig med trapphuset. Rekommenderas."],
  [owners[1]!, "Klippa häcken mot gatan", "Lätt att komma överens med.", "Häcken blev jättefin och allt ris kördes bort."],
] as const) {
  const id = await myListing(title, "Ett kort uppdrag som redan är utfört och finns med för att visa omdömen.", "smafix", 400);
  const { id: interest } = await call(helper, `public.send_interest('${id}', 'Jag kan hjälpa till med det här.', 400)`);
  const { conversation_id: chat } = await call(me, `public.answer_interest('${interest}', true)`);
  await call(helper, `public.send_message('${chat}', 'Hej! När passar det att jag kommer?')`);
  await call(me, `public.send_message('${chat}', 'Hej! Torsdag efter klockan fem vore perfekt.')`);
  await call(helper, `public.send_message('${chat}', 'Då säger vi det. Vi ses på torsdag.')`);
  for (const user of [me, helper]) await call(user, `public.confirm_done('${interest}')`);
  await call(helper, `public.write_review('${interest}', 5, ${literal(theirs)})`);
  await call(me, `public.write_review('${interest}', 5, ${literal(mine)})`);
}

// Profiler med ledig tid, kunskaper och bilder på tidigare jobb.
const about: [string, string, string[], object][] = [
  [me, "Bor i villa med för många projekt. Bjuder alltid på kaffe.", ["snickra", "köra släp"], { sat: ["morning", "afternoon"], sun: ["morning"] }],
  [owners[0]!, "Pensionerad lärare som gillar att ha något för händerna.", ["läxhjälp", "trädgård"], { mon: ["morning"], tue: ["morning"], wed: ["morning"], thu: ["morning"] }],
  [owners[1]!, "Snickare på fritiden. Har egna verktyg och kommer i tid.", ["snickra", "måla", "montera möbler"], { thu: ["evening"], fri: ["evening"], sat: ["morning", "afternoon"], sun: ["afternoon"] }],
  [owners[3]!, "Stark i ryggen och har kombi. Hjälper gärna till med flytt.", ["bära", "köra"], { mon: ["evening"], wed: ["evening"], sat: ["morning", "afternoon", "evening"] }],
  [owners[4]!, "Studerar till trädgårdsmästare.", ["klippa häck", "beskära träd"], { fri: ["afternoon"], sat: ["morning", "afternoon"] }],
];
for (const [user, bio, skills, availability] of about) await call(user, `public.update_profile(${literal({ bio, skills, availability, city: "Örebro" })})`);
for (const [user, slug, caption] of [
  [me, "snickeri-bygg", "Hylla till hallen"], [owners[1]!, "snickeri-bygg", "Bänk av överblivet virke"], [owners[1]!, "maleri-tapetsering", "Sovrum som fick ny färg"],
  [owners[1]!, "montering", "Garderob hos en granne"], [owners[3]!, "flytt-transport", "Flytt från tredje våningen"],
] as const) {
  const path = `${user}/${crypto.randomUUID()}`;
  const data = readFileSync(`public/kategorier/${slug}.webp`);
  for (const name of [`${path}.webp`, `${path}-s.webp`]) for (const bucket of ["uploads", "media"]) files.set(`${bucket}/${name}`, { data, type: "image/webp" });
  await db.admin("insert into public.profile_images (user_id, kind, upload_path, media_path, caption, review_state) values ($1, 'portfolio', $2, $2, $3, 'clear')", [user, path, caption]);
}
// En pågående kontakt med ett förslag på tid som väntar på svar.
const desk = await myListing("Flytta ett skrivbord till vinden", "Skrivbordet är av furu och går att ta isär. Trappan är rak. Räkna med tjugo minuter.", "barhjalp", 300);
const { id: deskReply } = await call(owners[1]!, `public.send_interest('${desk}', 'Det fixar jag gärna. Jag bor runt hörnet.', 300)`);
const { conversation_id: deskChat } = await call(me, `public.answer_interest('${deskReply}', true)`);
await call(me, `public.send_message('${deskChat}', 'Vad bra! När kan du?')`);
await call(owners[1]!, `public.propose_time('${deskChat}', date_trunc('day', now()) + interval '2 days 17 hours', 'Jag tar med verktyg')`);

await call(owners[6]!, `public.report_content('profile', '${owners[7]!}', 'spam', 'Skickar samma meddelande till alla i området.')`);
const old = await call(owners[8]!, `public.save_listing(${literal({
  kind: "seek", title: "Rensa vinden efter morfar", description: "Mest gamla tidningar och möbler, men också ett gammalt vapen som ska lämnas till polisen.",
  category_id: slugs.get("kora-till-atervinningen"), price_type: "offers", timing: "flexible", city: "Uppsala", lat: 59.86, lng: 17.64,
  contact: { phone: "070-174 06 20", show_phone: true },
})})`);
await call(owners[8]!, `public.set_listing_status('${old.id}', 'publish')`);

// En moderator som redan har arbetat, så att granskningen och loggen har något att visa.
const moderator = await addUser("Moa", "moderator@fixli.se", PASSWORD);
await db.as(boss, "insert into public.user_roles (user_id, role) values ($1, 'moderator')", [moderator], "aal2");
const judge = (type: string, target: string, action: string, reason: string) => db.as(moderator, "select public.moderate($1, $2, $3, $4) as id", [type, target, action, reason], "aal2").then((rows) => rows[0]!.id as string);
async function shady(user: string, title: string, description: string) {
  const { id } = await call(user, `public.save_listing(${literal({
    kind: "offer", title, description, category_id: slugs.get("ovrigt"), price_type: "fixed", price_amount: 2500, timing: "flexible",
    city: "Örebro", lat: 59.281, lng: 15.22, contact: { phone: "070-174 06 21", show_phone: true },
  })})`);
  await call(user, `public.set_listing_status('${id}', 'publish')`);
  return id as string;
}
const pushy = await shady(owners[9]!, "Billig flytthjälp om du betalar i dag", "Jag tar hela flytten för halva priset, men bara om du skickar pengarna först. Jag kan börja direkt.");
await call(owners[2]!, `public.report_content('listing', '${pushy}', 'fraud', 'Ville ha hela summan innan vi ens hade setts.')`);
await call(owners[5]!, `public.report_content('listing', '${pushy}', 'fraud', '')`);
const firm = await shady(owners[7]!, "Städfirma med fasta priser", "Vi är tio anställda och kör i hela länet. Ring vårt kontor för offert och kampanjpriser.");
await call(owners[4]!, `public.report_content('listing', '${firm}', 'spam', 'Det här är ett företag.')`);
await judge("listing", firm, "reject", "Annonsen är reklam för ett företag.");
const lawn = await shady(owners[8]!, "Klipper gräs och häckar i Örebro", "Jag har egen gräsklippare och häcksax och kan de flesta kvällar i veckan.");
const removal = await judge("listing", lawn, "reject", "Annonsen är reklam för ett företag.");
await call(owners[8]!, `public.appeal_decision('${removal}', 'Jag har inget företag. Det är min egen gräsklippare och jag gör det på fritiden.')`);

createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk) => chunks.push(chunk)).on("end", async () => {
    const url = new URL(request.url!, "http://localhost");
    const [, area, , ...segments] = url.pathname.split("/");
    let status = 500;
    let result: unknown;
    try {
      if (area === "storage") {
        const [code, file] = storage(decodeURIComponent(segments.join("/")), Buffer.concat(chunks), request);
        const stored = file as { data?: Buffer; type?: string };
        response.writeHead(code, { "content-type": stored?.type ?? "application/json" });
        return void response.end(stored?.data ?? JSON.stringify(file));
      }
      if (area === "auth" && segments[0] === "authorize") {
        const answer = await authorize(url.searchParams);
        if ("location" in answer) response.writeHead(302, { location: answer.location });
        else response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return void response.end("html" in answer ? answer.html : undefined);
      }
      if (area === "resend") {
        const mail = JSON.parse(Buffer.concat(chunks).toString());
        outbox.unshift({ to: mail.to[0], subject: mail.subject, html: mail.html, text: mail.text, at: new Date() });
        response.writeHead(200, { "content-type": "application/json" });
        return void response.end(JSON.stringify({ id: crypto.randomUUID() }));
      }
      if (area === "mejl") {
        const json = url.searchParams.has("json");
        response.writeHead(200, { "content-type": json ? "application/json" : "text/html; charset=utf-8" });
        const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
        return void response.end(json ? JSON.stringify(outbox) : `<!doctype html><html lang="sv"><meta charset="utf-8"><title>Demots inkorg</title><body style="font:16px system-ui;max-width:46rem;margin:2rem auto;padding:0 1rem"><h1>Mejl som demot har skickat</h1>${outbox.map((m) => `<h2 style="font-size:1rem">${safe(m.subject)}, till ${safe(m.to)}</h2><iframe srcdoc="${safe(m.html)}" sandbox="allow-popups allow-top-navigation-by-user-activation" style="width:100%;height:26rem;border:1px solid #ccc;border-radius:12px"></iframe>`).join("") || "<p>Inget än. Prova Glömt lösenordet.</p>"}</body></html>`);
      }
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
      [status, result] = await (area === "auth" ? auth : rest)(segments.join("/"), url.searchParams, body, request);
      if (request.headers.accept?.includes("pgrst.object") && Array.isArray(result)) result = result[0];
    } catch (error) {
      const { code = "", message, detail } = error as { code?: string; message: string; detail?: string };
      status = code.startsWith("PT") ? Number(code.slice(2)) : 400;
      result = { code, message, details: detail ?? null, hint: null };
      if (!code.startsWith("PT")) console.error("Demo-API:", message);
    }
    const count = (result as { count?: number } | null)?.count;
    response.writeHead(status, { "content-type": "application/json", ...(request.method === "HEAD" && { "content-range": `*/${count}` }) });
    response.end(status === 204 ? undefined : JSON.stringify(result));
  });
}).listen(API_PORT, "127.0.0.1");

console.log(`${n} annonser klara. Logga in med demo@fixli.se, moderator@fixli.se eller admin@fixli.se och ${PASSWORD}. Engångskod: ${MFA_CODE}. Mejl som skickas syns på http://127.0.0.1:${API_PORT}/mejl`);
// I demot finns ingen som vaktar sidan.
await db.admin("update private.site_watch set last_ok = now()");
await db.admin("select public.save_alert_key('demo')");
// Exempeldata ska inte ge mejl när demot startar.
await db.admin("update public.notification_deliveries set sent_at = now()");
const env = {
    ...process.env,
    NEXT_DIST_DIR: process.env.DEMO_BUILD ? ".next-build" : ".next-demo",
    NEXT_PUBLIC_DEMO: "1",
    NEXT_PUBLIC_SITE_URL: `http://localhost:${APP_PORT}`,
    NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${API_PORT}`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "demo",
    SUPABASE_SECRET_KEY: SERVICE_KEY,
    RESEND_API_KEY: "demo",
    RESEND_URL: `http://127.0.0.1:${API_PORT}/resend`,
    SEND_EMAIL_HOOK_SECRET: `v1,whsec_${HOOK_KEY}`,
    // DEMO_ROBOT=1 slår på robotskyddet med Cloudflares provnycklar, DEMO_ROBOT=2 med dem som alltid säger nej. Kräver internet.
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: ROBOT && `${ROBOT}x00000000000000000000${ROBOT === "1" ? "AA" : "AB"}`,
    TURNSTILE_SECRET_KEY: ROBOT && `${ROBOT}x0000000000000000000000000000000AA`,
};
// DEMO_BUILD=1 bygger appen och kör den som på riktiga sidan. Startar långsammare men svarar mycket snabbare.
const next = "node_modules/next/dist/bin/next";
const built = Boolean(process.env.DEMO_BUILD);
if (built && spawnSync(process.execPath, [next, "build"], { stdio: "inherit", env }).status) process.exit(1);
const app = spawn(process.execPath, [next, built ? "start" : "dev", "-p", String(APP_PORT)], { stdio: "inherit", env });
// Motsvarar schemat i Supabase, men tätare.
setInterval(async () => {
  try {
    await db.admin("select private.dispatch_mail()");
    const calls = await db.admin("delete from net.calls returning url, headers, body");
    for (const { body } of calls.filter((c) => c.url.startsWith("https://api.resend.com/"))) outbox.unshift({ to: body.to[0], subject: body.subject, html: body.text, text: body.text, at: new Date() });
    const call = calls.find((c) => c.url.startsWith("https://fixli.se/"));
    if (call) await fetch(call.url.replace("https://fixli.se", `http://localhost:${APP_PORT}`), { method: "POST", headers: call.headers });
  } catch (error) {
    console.error("Demots schema:", (error as Error).message);
  }
}, 4000);
app.on("exit", (code) => process.exit(code ?? 0));
