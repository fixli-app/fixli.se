// Påhittat innehåll för det lokala demoläget. Används aldrig mot den riktiga databasen.

export const people = ["Anna", "Erik", "Fatima", "Johan", "Lina", "Mehmet", "Sara", "Oskar", "Karin", "Ali"];

export const cities: [name: string, lat: number, lng: number, amount: number][] = [
  ["Stockholm", 59.3293, 18.0686, 34],
  ["Göteborg", 57.7089, 11.9746, 20],
  ["Malmö", 55.605, 13.0038, 15],
  ["Örebro", 59.2741, 15.2066, 18],
  ["Uppsala", 59.8586, 17.6389, 10],
  ["Västerås", 59.6099, 16.5448, 6],
  ["Linköping", 58.4108, 15.6214, 7],
  ["Norrköping", 58.5877, 16.1924, 4],
  ["Helsingborg", 56.0465, 12.6945, 5],
  ["Jönköping", 57.7826, 14.1618, 5],
  ["Karlstad", 59.3793, 13.5036, 4],
  ["Gävle", 60.6749, 17.1413, 4],
  ["Sundsvall", 62.3908, 17.3069, 3],
  ["Umeå", 63.8258, 20.263, 5],
  ["Luleå", 65.5848, 22.1547, 3],
  ["Östersund", 63.1792, 14.6357, 2],
  ["Visby", 57.6348, 18.2948, 3],
  ["Kiruna", 67.8558, 20.2253, 1],
];

type Sample = {
  kind: "seek" | "offer"; category: string; title: string; description: string;
  price_type: "fixed" | "hourly" | "offers" | "swap"; price_amount?: number; swap_offer?: string;
  timing: "date" | "flexible" | "asap" | "recurring"; recurrence?: string; urgent?: boolean;
};

export const samples: Sample[] = [
  { kind: "seek", category: "barhjalp", title: "Bära en soffa från tredje våningen", description: "Hissen är för liten för soffan, så den måste tas i trappan. Den väger ungefär 60 kilo och delar sig inte. Bilen står redan utanför, det är bara bärandet jag behöver hjälp med. Räkna med en halvtimme.", price_type: "fixed", price_amount: 400, timing: "asap", urgent: true },
  { kind: "offer", category: "hundpromenad", title: "Rastar din hund på vardagar", description: "Jag jobbar hemifrån och går gärna en längre runda mitt på dagen. Har haft egna hundar i tolv år och är van vid både små och stora. Vi ses en gång först så att hunden får lära känna mig.", price_type: "fixed", price_amount: 120, timing: "recurring", recurrence: "Vardagar mellan 11 och 14" },
  { kind: "seek", category: "mobelmontering", title: "Skruva ihop en garderob", description: "Garderoben är två meter bred med skjutdörrar. Alla delar ligger uppackade i sovrummet. Jag har skruvdragare och kan hjälpa till att hålla.", price_type: "fixed", price_amount: 700, timing: "flexible" },
  { kind: "offer", category: "dator-och-skrivare", title: "Hjälper dig med datorn hemma", description: "Långsam dator, skrivare som vägrar eller filer som ska flyttas till en ny. Jag kommer hem till dig och förklarar i lugn takt vad jag gör. Betala bara om det löser sig.", price_type: "hourly", price_amount: 250, timing: "flexible" },
  { kind: "seek", category: "snoskottning", title: "Skotta uppfarten i vinter", description: "En uppfart på ungefär 40 kvadratmeter och en gång fram till dörren. Det behöver vara klart före halv åtta på morgonen när det har snöat. Skyffel och sand finns i garaget.", price_type: "fixed", price_amount: 250, timing: "recurring", recurrence: "När det snöar" },
  { kind: "offer", category: "matematik", title: "Läxhjälp i matte för gymnasiet", description: "Jag läser till ingenjör och har hjälpt elever i Matte 1 till 4 i två år. Vi ses hemma hos dig eller på biblioteket. Första gången är gratis så att vi ser om det passar.", price_type: "hourly", price_amount: 220, timing: "recurring", recurrence: "Kvällar och helger" },
  { kind: "seek", category: "hanga-upp-saker", title: "Hänga upp tavlor och en spegel", description: "Fem tavlor och en tung spegel ska upp på en betongvägg. Jag saknar slagborr, så du behöver ta med en egen. Det mesta är redan utmätt med penna på väggen.", price_type: "offers", timing: "flexible" },
  { kind: "offer", category: "putsa-fonster", title: "Putsar fönster i lägenheter", description: "Tar in- och utsida, även mellan rutorna om de går att öppna. Jag har med mig allt som behövs. En vanlig trea tar ungefär två timmar.", price_type: "fixed", price_amount: 600, timing: "flexible" },
  { kind: "seek", category: "kattpassning", title: "Se till två katter under julen", description: "De behöver mat morgon och kväll och lite sällskap. Båda är snälla men blyga de första minuterna. Vi är borta i sex dagar och nyckeln lämnar jag personligen.", price_type: "fixed", price_amount: 900, timing: "asap" },
  { kind: "offer", category: "slipning-av-knivar-och-verktyg", title: "Slipar knivar medan du väntar", description: "Köksknivar, saxar och yxor. Jag slipar för hand på vattensten och de flesta knivar tar tio minuter. Lämna gärna flera på en gång så blir det billigare.", price_type: "fixed", price_amount: 60, timing: "flexible" },
  { kind: "seek", category: "mala-inomhus", title: "Måla om ett sovrum", description: "Rummet är 12 kvadratmeter och ska gå från mörkblått till vitt, så det blir nog två lager. Färg och rollers är inköpta. Listerna är redan tejpade.", price_type: "fixed", price_amount: 2200, timing: "flexible" },
  { kind: "offer", category: "cykelreparation", title: "Lagar din cykel på gården", description: "Punktering, växlar som hoppar och bromsar som tjuter. Vanliga delar har jag hemma, annat beställer jag till inköpspris. Oftast klart samma dag.", price_type: "swap", swap_offer: "Gärna hembakat bröd eller hjälp med barnvagnen", timing: "flexible" },
  { kind: "seek", category: "kora-till-atervinningen", title: "Köra skräp till återvinningen", description: "Tre säckar trädgårdsavfall, en trasig byrå och lite kartong. Du behöver ha bil med släp eller en större kombi. Jag är hemma och hjälper till att lasta.", price_type: "fixed", price_amount: 350, timing: "asap" },
  { kind: "offer", category: "foto-och-film", title: "Fotar på kalas och bröllop", description: "Jag har fotat i åtta år och gillar att fånga det som händer mellan de uppställda bilderna. Du får alla bilder i full storlek inom en vecka.", price_type: "hourly", price_amount: 450, timing: "flexible" },
  { kind: "seek", category: "wifi-och-natverk", title: "Få wifi att nå hela huset", description: "Routern står i källaren och på övervåningen är det nästan ingen täckning. Jag vill ha hjälp att välja rätt utrustning och få den på plats.", price_type: "offers", timing: "flexible" },
  { kind: "offer", category: "hackklippning", title: "Klipper häckar med egen utrustning", description: "Batteridriven häcksax, stege och presenning tar jag med. Jag kör bort klippet om du har plats att ställa släpet. Skicka gärna en ungefärlig längd så får du ett pris.", price_type: "hourly", price_amount: 280, timing: "flexible" },
  { kind: "seek", category: "musiklektioner", title: "Pianolektioner för en nybörjare på 58", description: "Jag har ärvt ett piano och vill lära mig spela några visor. Tålamod är viktigare än examen. Helst hemma hos mig en gång i veckan.", price_type: "hourly", price_amount: 300, timing: "recurring", recurrence: "En kväll i veckan" },
  { kind: "offer", category: "hemstadning", title: "Städar hemma hos dig varannan vecka", description: "Noggrann och van vid både stora hus och små lägenheter. Jag tar med mikrofiberdukar men använder gärna dina medel. Kan ta mig till dig med buss.", price_type: "hourly", price_amount: 230, timing: "recurring", recurrence: "Varannan vecka" },
  { kind: "seek", category: "brandvarnare", title: "Sätta upp brandvarnare åt mamma", description: "Det är högt i tak och hon ska inte klättra på stegar längre. Tre brandvarnare är köpta och ligger på köksbordet. Stege finns i förrådet.", price_type: "swap", swap_offer: "Middag och en burk hemkokt lingonsylt", timing: "asap" },
  { kind: "seek", category: "servering-och-disk", title: "Hjälp i köket på femtioårsfest", description: "Vi blir fyrtio gäster och behöver någon som håller ordning på disk och kaffe mellan klockan sex och elva. Du får mat och skjuts hem.", price_type: "fixed", price_amount: 1000, timing: "flexible" },
  { kind: "offer", category: "dackbyte", title: "Byter däck hemma hos dig", description: "Jag har domkraft, momentnyckel och kompressor i bilen. Hjulen ska vara monterade på fälg. Det tar en halvtimme och jag kontrollerar trycket innan jag åker.", price_type: "fixed", price_amount: 300, timing: "flexible" },
  { kind: "seek", category: "lampor-och-belysning", title: "Byta en taklampa med stickpropp", description: "Lampan har vanlig lamppropp så det behövs ingen elektriker. Det är högt i tak och jag har svårt med höjder. Lampan är köpt.", price_type: "fixed", price_amount: 200, timing: "flexible" },
  { kind: "seek", category: "handla-och-arenden", title: "Handla mat en gång i veckan", description: "Jag har brutit foten och kommer inte ut på några veckor. Affären ligger fem minuter bort. Jag skickar en lista och betalar med Swish direkt.", price_type: "fixed", price_amount: 150, timing: "recurring", recurrence: "En gång i veckan" },
];
