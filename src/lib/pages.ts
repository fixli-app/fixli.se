// Informationssidor. Texterna ska granskas av en jurist före lansering, se docs/JURIDIK.md.

import { contactEmail } from "@/lib/contact";
import { incomeLimit, taxLinks } from "@/lib/tax";

export type InfoPage = { slug: string; title: string; intro: string; updated: string; sections: { heading: string; body: string[]; list?: string[]; link?: { href: string; label: string } }[] };

const updated = "2026-12-23";

export const infoPages: InfoPage[] = [
  {
    slug: "om", title: "Om Fixli", updated,
    intro: "Fixli är en plats där privatpersoner hjälper varandra med vardagen. Någon behöver bära en soffa. Någon annan har en timme över.",
    sections: [
      { heading: "Varför Fixli finns", body: ["De flesta av oss bor nära någon som kan det vi själva inte kan. Problemet är att vi inte vet om det. Fixli visar på en karta vem som behöver hjälp och vem som kan hjälpa till."] },
      { heading: "Så är det tänkt", body: ["Du lägger upp en annons eller svarar på en. Ni chattar, kommer överens och hjälps åt. Efteråt lämnar ni omdömen om varandra.", "Fixli är till för privatpersoner. Det kostar inget att använda och vi tar ingen del av det ni kommer överens om."] },
      { heading: "Vem som står bakom", body: ["Fixli drivs av Teknikgubbarna.se, som också kom på idén och har byggt tjänsten."], link: { href: "https://teknikgubbarna.se", label: "Till Teknikgubbarna.se" } },
    ],
  },
  {
    slug: "regler", title: "Regler", updated: "2026-12-27",
    intro: "Reglerna gäller annonser, svar, chatt, profiler, omdömen och bilder.",
    sections: [
      { heading: "Det här får inte finnas på Fixli", body: [], list: ["Sexuella tjänster eller sexuellt innehåll", "Nakenbilder och intima bilder av någon, även sådana som är skapade eller ändrade med AI", "Droger, narkotika och dopningsmedel", "Hot, våld och vapen", "Stöldgods, bedrägerier och andra brott", "Hets eller kränkningar mot en person eller grupp", "Reklam för företag och kedjebrev"] },
      { heading: "Arbete som kräver behörighet", body: ["Fasta elinstallationer får bara utföras av ett registrerat elinstallationsföretag. Även vissa arbeten med vatten, avlopp och gas kräver särskild behörighet. Erbjud inte sådant om du inte har den, och fråga alltid innan du anlitar någon."] },
      { heading: "Så kontrollerar vi", body: ["Texter kontrolleras automatiskt mot en ordlista. Det som är tydligt förbjudet stoppas direkt. Det som är tveksamt granskas av en person. Bilder från nya konton granskas innan de visas.", "Alla kan rapportera annonser, även utan konto. Är du inloggad kan du också rapportera profiler, omdömen och enskilda meddelanden. Den du rapporterar får inte veta vem du är, och du får besked när vi har tittat på det. Du får alltid en motivering om vi tar bort något du har skrivit, och du kan överklaga i sex månader."] },
      { heading: "Vad som kan hända", body: ["Vi kan ta bort innehåll, granska nästa sak du skriver eller stänga av kontot. Vid misstanke om brott kan vi lämna uppgifter till polisen när lagen kräver det."] },
    ],
  },
  {
    slug: "villkor", title: "Användarvillkor", updated: "2026-12-28",
    intro: "De här villkoren gäller när du använder Fixli.",
    sections: [
      { heading: "Vem som driver Fixli", body: [`Fixli drivs av Teknikgubbarna.se. Du når oss på ${contactEmail}.`] },
      { heading: "Vem som får använda Fixli", body: ["Du ska vara minst 18 år och privatperson. Du ansvarar för att uppgifterna du lämnar stämmer och för det som görs med ditt konto."] },
      { heading: "Vad Fixli är och inte är", body: ["Fixli är en mötesplats. Avtalet om ett uppdrag är mellan dig och den andra personen. Fixli är inte arbetsgivare, inte part i avtalet och utför inga uppdrag.", "Vi kontrollerar inte användarnas kunskaper, försäkringar eller bakgrund. Ett omdöme är en persons åsikt, inte en garanti från oss."] },
      { heading: "Pengar, skatt och försäkring", body: ["Ingen betalning går genom Fixli. Ni kommer själva överens om pris och hur ni betalar.", "Den som får ersättning ansvarar själv för skatt och avgifter. Ni ansvarar också själva för att ha de försäkringar som behövs."], link: { href: "/tjana-pengar-lagligt", label: "Läs om skatt när du hjälper andra" } },
      { heading: "Ditt innehåll", body: ["Du äger det du skriver och dina bilder. Du ger Fixli rätt att visa dem i tjänsten så länge de är publicerade. Lägg bara upp bilder du har rätt att använda.", "När ett uppdrag är avslutat visar vi det som ett anonymt exempel i sex månader. Namn, bilder, kontaktuppgifter och sådant i texten som pekar ut någon tas bort först. Vill du inte det tar du bort annonsen, så försvinner exemplet direkt."] },
      { heading: "Ansvar", body: ["Vi gör vårt bästa för att tjänsten ska fungera, men kan inte lova att den alltid är tillgänglig eller fri från fel. Dina rättigheter enligt tvingande lag påverkas inte av villkoren."] },
      { heading: "Avsluta och ändra", body: ["Du kan radera ditt konto när du vill under Säkerhet och konto. Om villkoren ändras på ett sätt som spelar roll för dig berättar vi det i förväg."] },
      { heading: "Tvister", body: ["Hör av dig till oss först, så försöker vi lösa det. Svensk lag gäller."], link: { href: "/kontakt", label: "Kontakta oss" } },
    ],
  },
  {
    slug: "integritet", title: "Integritetspolicy", updated: "2026-12-28",
    intro: "Här står vilka personuppgifter Fixli samlar in, vad de används till, vilka som får se dem och hur länge de sparas.",
    sections: [
      { heading: "Vem som ansvarar", body: [`Policyn gäller webbplatsen och appen Fixli på fixli.se. Teknikgubbarna.se driver Fixli och ansvarar för personuppgifterna. Du når oss på ${contactEmail}.`] },
      { heading: "Det här sparar vi", body: [], list: ["Konto: namn, e-post, krypterat lösenord och att du intygat att du är minst 18 år. Du kan också logga in med ett Google-konto, se nedan", "Profil: profilbild, ort, beskrivning, kunskaper, ledig tid, bilder på tidigare jobb och omdömen", "Annonser: text, bilder, exakt plats och de kontaktuppgifter du lägger in", "Kommunikation: svar, chattmeddelanden, bilder och tidsförslag i chatten samt ärenden till oss", "Sparade annonser: bara du ser vilka du har sparat", "Säkerhet: rapporter, beslut, stoppade texter och vilka kontaktuppgifter ett konto har visat", "Felrapporter: vad som gick fel och på vilken sida, utan koppling till dig"] },
      { heading: "När du loggar in med Google", body: ["Väljer du Fortsätt med Google visar Google vad som delas innan du godkänner. Vi hämtar bara det som hör till själva inloggningen. Vi kan inte läsa din Gmail, dina kontakter, din kalender eller dina filer, och vi får aldrig ditt lösenord."], list: [
        "Det vi får: ditt namn, din e-postadress och att Google har bekräftat den, ett id-nummer för ditt Google-konto och länken till din profilbild",
        "Det vi använder det till: skapa ditt konto, känna igen dig när du loggar in, föreslå ett namn som du själv kan ändra och mejla dig om det som händer på Fixli. Profilbilden från Google visas inte",
        "Så sparas det: krypterat hos Supabase i Stockholm, som sköter inloggningen åt oss, så länge du har kvar kontot",
        "Vilka som får det: bara de leverantörer som driver tjänsten åt oss och som står längre ner. Andra användare ser namnet du valt, aldrig din e-postadress om du inte själv lägger ut den i en annons",
        "Det vi aldrig gör: säljer uppgifterna, använder dem till reklam eller tränar AI med dem",
        "Så tar du bort det: radera kontot under Säkerhet och konto, så raderas även uppgifterna från Google. Du kan också ta bort Fixlis åtkomst i ditt Google-konto",
      ], link: { href: "https://myaccount.google.com/connections", label: "Hantera åtkomst i ditt Google-konto" } },
      { heading: "Googles regler för uppgifterna", body: ["Fixlis användning och överföring av uppgifter från Googles API:er följer Googles policy för användaruppgifter i API-tjänster, även kraven på begränsad användning (Limited Use)."], link: { href: "https://developers.google.com/terms/api-services-user-data-policy", label: "Läs Googles policy" } },
      { heading: "Varför vi får göra det", body: ["Det mesta behövs för att kunna leverera tjänsten du har bett om, alltså för att uppfylla avtalet med dig. Skydd mot bedrägeri och missbruk bygger på vårt berättigade intresse av en trygg tjänst. Vissa uppgifter måste vi spara enligt lag, till exempel beslut om borttaget innehåll."] },
      { heading: "Vad andra ser", body: ["Dina annonser är synliga för alla, tillsammans med ditt snittbetyg och hur snabbt du brukar svara. Ditt namn, din profil och dina omdömen ser bara den som är inloggad. Kontaktuppgifter visas bara för konton med bekräftad e-post, och bara de du valt att visa.", "Telefonnummer, e-post och gatunummer går inte att skriva i själva annonstexten, eftersom alla kan läsa den.", "Chatten, med bilder och tider, ser bara du och den du skriver med. Granskare kan läsa enskilda meddelanden som har rapporterats eller fastnat i den automatiska kontrollen.", "Den exakta platsen visas aldrig. På kartan syns en punkt som är flyttad 300 till 500 meter i slumpad riktning."] },
      { heading: "Hur länge", body: [], list: ["Konto, profil och annonser: tills du raderar dem", "Annonser utan konto: raderas sex månader efter att de avslutats", "Avslutade uppdrag som anonyma exempel: sex månader, eller tills du tar bort annonsen", "Bilder: slutar visas direkt när annonsen avslutas. Filerna raderas när uppdraget är klart, efter två veckor om annonsen gått ut och efter tre månader om du tagit bort den. Är annonsen rapporterad kan det dröja lite längre", "Koden i adressen till en borttagen annons, utan innehåll: två år", "Vilka kontaktuppgifter du har visat: 90 dagar", "Felrapporter: 30 dagar", "Säkerhetskopior: högst tre månader. De är krypterade och används bara om databasen går förlorad", "Aviseringar och stoppade texter: 180 dagar", "Logg över beslut i adminpanelen, med det innehåll beslutet gällde: två år", "Avstängda konton: en kontrollsumma av e-postadressen, så länge avstängningen gäller, så att det inte går att skapa ett nytt konto"] },
      { heading: "Vilka som hanterar uppgifter åt oss", body: ["Databas, inloggning och bilder ligger hos Supabase i Stockholm. Webbplatsen körs hos Vercel. Krypterade säkerhetskopior ligger hos GitHub, som inte kan öppna dem. Mejl skickas via Resend. När du skapar konto, loggar in med lösenord eller skickar ett formulär kontrollerar Cloudflare Turnstile att du inte är en robot, och får då din IP-adress och teknisk information om webbläsaren. Kartbilder hämtas från OpenFreeMap och platssökningar går via vår server till Photon, som drivs av Komoot i Tyskland.", "En del av företagen har ägare utanför EU. När uppgifter förs över dit ska det finnas godkända skyddsåtgärder, till exempel EU:s standardavtal."] },
      { heading: "Så skyddas uppgifterna", body: ["All trafik är krypterad, och uppgifterna är krypterade där de lagras. Databasen avgör vem som får läsa vad, så att en användare inte kommer åt någon annans uppgifter. Personal måste logga in i två steg, och besluten de tar loggas."] },
      { heading: "Om policyn ändras", body: ["Här på sidan står när texten senast ändrades. Ändrar vi hur vi använder dina uppgifter berättar vi det i förväg, och frågar dig när det behövs."] },
      { heading: "Dina rättigheter", body: [`Du kan hämta alla dina uppgifter och radera kontot själv under Säkerhet och konto. Mejla ${contactEmail} om du vill att vi rättar, begränsar eller slutar använda uppgifter.`, "Är du inte nöjd kan du klaga hos Integritetsskyddsmyndigheten, IMY."], link: { href: "https://www.imy.se", label: "Till IMY" } },
    ],
  },
  {
    slug: "radera-uppgifter", title: "Radera dina uppgifter", updated: "2026-12-27",
    intro: "Du kan när som helst radera ditt konto och dina uppgifter hos Fixli. Det gäller även om du loggar in med Google.",
    sections: [
      { heading: "Gör det själv", body: ["Det sker direkt och går inte att ångra."], list: ["Logga in på Fixli och öppna Konto", "Välj Säkerhet och konto", "Skriv ordet radera längst ner och bekräfta"], link: { href: "/sakerhet", label: "Till Säkerhet och konto" } },
      { heading: "Om du inte kan logga in", body: [`Mejla ${contactEmail} från den adress som kontot har och skriv att du vill radera dina uppgifter. Vi svarar inom en månad. Vi kan behöva kontrollera att kontot är ditt.`] },
      { heading: "Det som tas bort", body: ["Kontot, profilen, annonserna, bilderna och de uppgifter vi fått från Google, om du loggar in den vägen."] },
      { heading: "Det som kan finnas kvar en tid", body: ["Beslut om borttaget innehåll sparas i upp till två år, eftersom vi kan behöva visa hur vi har följt lagen. Krypterade säkerhetskopior raderas efter högst tre månader. Är ett konto avstängt sparas en kontrollsumma av e-postadressen så länge avstängningen gäller."], link: { href: "/integritet", label: "Läs integritetspolicyn" } },
    ],
  },
  {
    slug: "cookies", title: "Cookies", updated: "2026-12-28",
    intro: "Fixli använder bara det som krävs för att sidan ska fungera. Därför finns det inget att godkänna eller neka.",
    sections: [
      { heading: "Det här sparas i din webbläsare", body: [], list: ["sb-…-auth-token: håller dig inloggad. Sätts av Fixli när du loggar in och försvinner när du loggar ut, annars efter högst 400 dagar.", "sb-…-auth-token-code-verifier: gör inloggning via länk i mejl säker. Tas bort när länken har använts.", "fixli-utkast (lokal lagring): din påbörjade annons, så att inget försvinner. Tas bort när du publicerar.", "fixli-cookies, fixli-app och fixli-besok (lokal lagring): att du har sett rutan om cookies, om du har svarat på frågan om att lägga till Fixli som app och ungefär hur många sidor du har öppnat, så att vi inte frågar för tidigt. Det stannar i din webbläsare och skickas aldrig till oss."] },
      { heading: "Det vi inte använder", body: ["Ingen annonsering, ingen spårning och ingen statistik som följer dig. Om det ändras frågar vi dig först, och då blir det lika lätt att säga nej som ja."] },
      { heading: "Kartan", body: ["Kartbilderna hämtas från OpenFreeMap när du öppnar en karta. De sätter inga cookies, men ser din IP-adress som alla webbplatser gör."] },
    ],
  },
  {
    slug: "tjana-pengar-lagligt", title: "Tjäna pengar lagligt", updated: "2026-12-28",
    intro: "Får du betalt för att hjälpa någon ska det oftast tas upp i deklarationen. Här är det viktigaste, kontrollerat mot Skatteverket i december 2026.",
    sections: [
      { heading: "När du behöver deklarera", body: [`Du ska deklarera och betala skatt om alla dina inkomster tillsammans når Skatteverkets gräns. Den är ${incomeLimit}. Lön, pension och uppdrag räknas ihop.`] },
      { heading: "Om du hjälper till då och då", body: ["Småuppdrag åt andra räknas som inkomst av tjänst. Det räknas inte som hobby, eftersom du gör det på uppdrag av någon annan. Hur du redovisar beror på hur mycket samma privatperson har betalat dig under året."], list: ["Under 1 000 kronor: ta upp det vid punkt 1.5. Du betalar inga egenavgifter", "1 000 till 9 999 kronor: fyll i bilaga T1 och punkt 1.6. Du betalar egenavgifter själv, om ni inte har kommit överens om något annat", "10 000 kronor eller mer: den som betalar ska dra skatt och betala arbetsgivaravgifter. Du tar upp det vid punkt 1.1"], link: { href: taxLinks.services, label: "Skatteverket om att sälja tjänster" } },
      { heading: "Det du får dra av", body: ["Du får dra av det som behövdes för att göra jobbet, till exempel resor och verktyg. Privata kostnader som mobil och internet får du inte dra av."] },
      { heading: "Egenanställning", body: ["Du kan låta ett egenanställningsföretag, till exempel Frilans Finans, fakturera åt dig. De betalar ut lön, drar skatt och betalar arbetsgivaravgifter mot en avgift. Du slipper starta företag, och kunden kan få rutavdrag för sådant som städning och trädgårdsarbete.", "Kom överens med företaget innan du och kunden bestämmer priset. Enligt Skatteverket går det inte att be dem skicka en faktura i efterhand. Fixli har inget samarbete med något sådant företag."], link: { href: "/tjana-extra-pengar#frilans-finans", label: "Så kommer du igång med Frilans Finans" } },
      { heading: "F-skatt och eget företag", body: ["Gör du det regelbundet, självständigt och för att gå med vinst kan det räknas som näringsverksamhet. Då behöver du registrera företag och godkännas för F-skatt. Fixli är till för privatpersoner, så driver du företag är det inte rätt plats för dina annonser."], link: { href: "https://www.skatteverket.se/foretag", label: "Skatteverket för företag" } },
      { heading: "Gentjänster", body: ["Kräver ni en tjänst i utbyte mot en annan ska båda ta upp värdet, enligt samma gräns som för pengar. Hjälper du någon utan att begära något tillbaka är det skattefritt."], link: { href: taxLinks.swaps, label: "Skatteverket om att byta tjänster" } },
      { heading: "Bra vanor", body: [], list: ["Skriv upp vad du fått betalt, av vem och när", "Spara kvitton och överenskommelser i sju år", "Kom överens om priset skriftligt i chatten"] },
    ],
  },
  {
    slug: "tillganglighet", title: "Tillgänglighet", updated,
    intro: "Fixli ska gå att använda för alla. Målet är nivå AA i WCAG 2.2.",
    sections: [
      { heading: "Så har vi gjort", body: ["Allt går att nå med tangentbord. Kartan har alltid en lista med samma annonser. Sidan följer din inställning för mörkt läge och mindre rörelse."] },
      { heading: "Det vi vet brister", body: ["Sidan har inte granskats av en utomstående expert än. Att rita ett område på kartan kräver mus eller pekskärm. Välj Runt en plats i stället om du använder tangentbord."] },
      { heading: "Säg till", body: ["Hittar du något som inte fungerar vill vi veta det."], link: { href: "/kontakt", label: "Rapportera ett hinder" } },
    ],
  },
  {
    slug: "sakerhetsbrister", title: "Rapportera säkerhetsbrister", updated,
    intro: "Har du hittat ett säkerhetshål i Fixli? Tack för att du berättar det för oss först.",
    sections: [
      { heading: "Så gör du", body: [`Skriv till ${contactEmail}. Beskriv vad du hittat, hur man återskapar det och vad det kan leda till. Skriv på svenska eller engelska.`] },
      { heading: "Det vi ber dig om", body: [], list: ["Använd egna testkonton och rör inte andras uppgifter", "Belasta inte tjänsten och skicka inte skräppost", "Ge oss rimlig tid att åtgärda felet innan du berättar om det"] },
      { heading: "Det du kan räkna med", body: ["Vi svarar så snart vi kan och berättar när felet är löst. Följer du det som står här kommer vi inte att vidta rättsliga åtgärder mot dig. Vi betalar ingen belöning."] },
    ],
  },
];

export const helpTopics = [
  { q: "Hur lägger jag upp en annons?", a: "Skriv med egna ord på startsidan vad du behöver, till exempel vad, var, när och pris. Då fyller vi i annonsen och frågar bara efter det som saknas. Du kan också trycka på Skapa annons och följa stegen. Det du skriver sparas i webbläsaren, så du kan ta en paus. Annonsen ligger uppe i 60 dagar och går att förlänga." },
  { q: "Hur lägger jag till Fixli som app?", a: "På iPhone trycker du på dela-knappen i Safari och väljer Lägg till på hemskärmen. På Android trycker du på de tre prickarna i Chrome och väljer Lägg till på startskärmen. Hela guiden finns under Fixli som app längst ner på sidan." },
  { q: "Kostar det något?", a: "Nej. Det är gratis att lägga upp annonser och att svara. Fixli tar ingen del av det ni kommer överens om." },
  { q: "Varför granskas min annons?", a: "Texten innehåller något som en person behöver titta på, eller så har flera av dina texter stoppats. Annonsen syns när den är godkänd." },
  { q: "Varför syns inte mina bilder?", a: "De första bilderna från ett nytt konto granskas. När du har haft konto i en vecka och fått en bild godkänd visas nya bilder direkt." },
  { q: "Kan andra se var jag bor?", a: "Nej. På kartan syns ett ungefärligt område. Adressen visas bara om du själv väljer det, och bara för den som är inloggad och öppnar dina kontaktuppgifter." },
  { q: "Hur väljer jag vem som ska hjälpa mig?", a: "Gå till Mina annonser och öppna annonsen. Där ser du alla svar bredvid varandra. När du väljer någon öppnas en chatt." },
  { q: "Vad betyder Pågående?", a: "Att någon redan är vald till uppdraget. Då ser bara de som är med vad det handlar om, alla andra ser ett suddigt kort. När alla har markerat det som klart försvinner det. Blir det inget av kan någon av dem öppna det igen, och då syns det för alla." },
  { q: "Hur bestämmer vi en tid?", a: "Öppna chatten och tryck på Föreslå tid. Den andra svarar med ett tryck. När tiden är bestämd kan du lägga den i kalendern, och ni får båda en påminnelse." },
  { q: "Vad händer med uppdraget när det är klart?", a: "Det försvinner från kartan och går inte att svara på. I sex månader visas det som ett exempel märkt Avslutat, utan namn, bilder och kontaktuppgifter. Vill du inte det går du till Mina annonser och tar bort det." },
  { q: "Varför får jag inte skriva mitt telefonnummer i texten?", a: "Annonstexten kan läsas av alla, även den som inte är inloggad. Skriv numret under Kontakt i stället. Då visas det bara för den som har ett konto med bekräftad e-post." },
  { q: "Hur sparar jag en annons till senare?", a: "Tryck på hjärtat på annonsen. Alla du har sparat finns under Sparade. Ingen annan ser vad du sparar." },
  { q: "Hur byter jag profilbild?", a: "Gå till Konto och välj en bild. Bilder från nya konton granskas innan andra ser dem. Där kan du också visa bilder på jobb du har gjort." },
  { q: "Kan jag fråga samma person igen?", a: "Ja. Öppna Mina annonser, gå till det avslutade uppdraget och välj att fråga igen. Du får en färdig kopia att ändra, och personen får frågan direkt när du publicerar." },
  { q: "När kan jag lämna omdöme?", a: "När ni båda har markerat att jobbet är klart. Du har 14 dagar på dig. Omdömena visas när båda har skrivit, eller när tiden har gått ut." },
  { q: "Någon ber om pengar i förskott. Vad gör jag?", a: "Betala inte. Lämna aldrig ut koder eller BankID. Rapportera personen via menyn i chatten eller på profilen, och blockera den." },
  { q: "Hur rapporterar jag en annons eller person?", a: "Tryck på Rapportera på annonsen, profilen eller meddelandet och välj vad som är fel. En person på Fixli tittar på det och du får besked. Den du rapporterar får inte veta vem du är." },
  { q: "Min annons är borttagen eller mitt konto avstängt. Vad gör jag?", a: "Under Aviseringar och Mina annonser ser du varför. Där kan du också överklaga inom sex månader. En person läser det du skriver och svarar dig." },
  { q: "Hur blockerar jag någon?", a: "Öppna chatten, tryck på de tre prickarna och välj Blockera. Då kan ingen av er skriva till den andra." },
  { q: "Kan jag logga in med Google?", a: "Ja, välj Fortsätt med Google när du loggar in eller skapar konto. Har du redan ett konto med samma e-postadress hamnar du i det. Fixli får aldrig se ditt Google-lösenord och kan inte läsa din mejl." },
  { q: "Jag har glömt lösenordet", a: "Välj Glömt lösenordet på inloggningssidan, så får du en länk i mejlen." },
  { q: "Hur raderar jag mitt konto?", a: "Gå till Konto och sedan Säkerhet och konto. Längst ner kan du radera kontot. Det går inte att ångra." },
  { q: "Hur får jag veta när något händer?", a: "Vi mejlar dig när någon svarar, skriver eller föreslår en tid, om du inte redan har sett det i Fixli. Under Bevakningar kan du stänga av mejlen eller välja tysta timmar. Hittar du inte mejlen, titta i skräpposten och markera Fixli som en säker avsändare." },
];
