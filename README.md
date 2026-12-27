# Fixli

Privatpersoner som hjälper varandra med vardagen. Next.js, Supabase och MapLibre.

## Köra lokalt

Kräver Node 22 eller senare.

```
npm install
npm run dev
```

Kopiera `.env.example` till `.env.local` och fyll i värdena. Appen ligger på http://localhost:3000 och använder den riktiga databasen.

### Demoläge

```
npm run demo
```

Startar http://localhost:3001 med påhittade annonser och en databas i minnet. Inget når molnet.

| Konto | Lösenord | |
| --- | --- | --- |
| demo@fixli.se | demo-losenord | Har annonser, svar och chattar |
| moderator@fixli.se | demo-losenord | Moderatorpanel. Engångskoden är 123456 |
| admin@fixli.se | demo-losenord | Adminpanel. Engångskoden är 123456 |

## Kommandon

| Kommando | Gör |
| --- | --- |
| `npm test` | Databas- och enhetstester |
| `npm run test:e2e` | Webbläsartester mot demot |
| `npm run typecheck`, `npm run lint` | Kontroller |
| `npm run images` | Bygger om bilder och ikoner från `assets/` |
| `npm run admin -- namn@example.com "Namn"` | Skapar ett adminkonto i den riktiga databasen |

## Databas

Migrationerna ligger i `supabase/migrations`. Filnamnen motsvarar versionerna i molnet. Testerna kör samma filer i PGlite, utan Docker.

## Publicera

1. Importera förrådet i Vercel. Inställningarna för Next.js hittas automatiskt.
2. Lägg in värdena från `.env.example` som miljövariabler i Vercel. `NEXT_PUBLIC_SITE_URL` ska vara `https://www.fixli.se`, som också är standardvärdet.
3. Peka domänen mot Vercel. Välj `fixli.se` som huvuddomän och låt `www` skicka vidare.
4. I Supabase, under Authentication och URL Configuration: sätt Site URL till `https://fixli.se` och lägg till `https://fixli.se/**`.
5. Koppla mejlen, se nedan.

### Mejl

Allt går via Resend. Appen skickar själv, så ingen SMTP-inställning behövs.

1. Verifiera `fixli.se` i Resend och lägg `RESEND_API_KEY` i Vercel.
2. I Supabase, under Authentication och Hooks: lägg till Send Email av typen HTTPS med adressen `https://fixli.se/api/auth-mejl`. Lägg nyckeln i Vercel som `SEND_EMAIL_HOOK_SECRET`, publicera om och slå sedan på kopplingen.
3. Öppna `/admin/mejl` och skicka ett provmejl.

Notiser köas i databasen. `private.dispatch_mail` körs varje minut av pg_cron och anropar `/api/utskick` när något väntar. Ingen schemalagd funktion i Vercel behövs. Gränserna `mail_per_day` och `mail_per_month` håller utskicken inom gratisplanen. Schemat i `vercel.json` läser bara från databasen en gång per dygn, så att Supabase inte pausar projektet.

I demot går alla mejl att läsa på http://127.0.0.1:54321/mejl.
