import { suggestCategories, type Category, type Kind, type PriceType, type Timing } from "./shared";

// Gör en vanlig mening till ett annonsutkast. Allt sker med regler på plats, texten skickas ingenstans.

export type Understood = {
  kind: Kind;
  title: string;
  description: string;
  category_id: number | null;
  price_type: PriceType | null;
  price_amount: number | null;
  swap_offer: string;
  timing: Timing | null;
  starts_on: string;
  recurrence: string;
  urgent: boolean;
  place: string;
  phone: string;
};

// \b räknar inte å, ä och ö som bokstäver.
const word = (pattern: string, flags = "iu") => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, flags);

const WEEKDAYS = ["söndag", "måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag"];
const MONTHS = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
const MONTH = "jan(?:uari)?|feb(?:ruari)?|mars|apr(?:il)?|maj|juni|juli|aug(?:usti)?|sep(?:t|tember)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?";

// Orter som känns igen även utan stor bokstav. Andra orter behöver versal för att inte blandas ihop med vanliga ord.
const TOWNS = "stockholm|göteborg|malmö|uppsala|linköping|västerås|örebro|helsingborg|norrköping|jönköping|umeå|lund|borås|sundsvall|gävle|eskilstuna|södertälje|karlstad|täby|växjö|halmstad|höganäs|ängelholm|landskrona|kristianstad|trollhättan|östersund|falun|borlänge|kalmar|skövde|karlskrona|varberg|uddevalla|nyköping|motala|visby|luleå|kiruna|skellefteå|örnsköldsvik|härnösand|falkenberg|trelleborg|ystad|hässleholm|enköping|norrtälje|sandviken|solna|sollentuna|nacka|huddinge|mölndal|kungsbacka|alingsås|lidköping|mariestad|katrineholm|västervik|oskarshamn|ludvika|mora|piteå|boden";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, days: number) => iso(new Date(new Date(`${day}T12:00:00Z`).getTime() + days * 86_400_000));
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function findDate(text: string, today: string): { match: string; date: string } | null {
  const hit = (pattern: string) => word(pattern).exec(text);
  let found = hit("i ?övermorgon|övermorgon");
  if (found) return { match: found[0], date: addDays(today, 2) };
  found = hit("i ?morgon(?: (?:bitti|kväll|eftermiddag|förmiddag))?");
  if (found) return { match: found[0], date: addDays(today, 1) };
  found = hit("i ?dag|i ?kväll|i eftermiddag");
  if (found) return { match: found[0], date: today };

  const upcoming = (month: number, day: number) => {
    const year = Number(today.slice(0, 4));
    for (const y of [year, year + 1]) {
      const date = new Date(Date.UTC(y, month, day, 12));
      if (date.getUTCMonth() === month && iso(date) >= today) return iso(date);
    }
    return null;
  };
  found = hit(`(?:(?:på )?(?:${WEEKDAYS.join("|")})(?:en)? )?(?:den )?(\\d{1,2})(?:[:.]?e)? (${MONTH})`);
  if (found) {
    const date = upcoming(MONTHS.findIndex((m) => m.startsWith(found![2]!.toLowerCase().slice(0, 3))), Number(found[1]));
    if (date) return { match: found[0], date };
  }
  found = hit("den (\\d{1,2})/(\\d{1,2})");
  if (found) {
    const date = upcoming(Number(found[2]) - 1, Number(found[1]));
    if (date) return { match: found[0], date };
  }

  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  found = hit(`(?:nu )?(?:på )?(${WEEKDAYS.join("|")})(?:en)?(?: (?:förmiddag|eftermiddag|kväll|morgon))?`);
  if (found) return { match: found[0], date: addDays(today, (WEEKDAYS.indexOf(found[1]!.toLowerCase()) - weekday + 7) % 7 || 7) };
  found = hit("(?:nu )?(?:i|till) helgen");
  if (found) return { match: found[0], date: addDays(today, (6 - weekday + 7) % 7) };
  return null;
}

export function understand(input: string, categories: Category[], today: string): Understood {
  let rest = input.replace(/\s+/g, " ").trim();
  let description = rest;
  // Det som hamnar i egna fält tas bort ur rubriken.
  const cut = (match: string) => {
    rest = rest.replace(match, " ");
  };
  const result: Understood = {
    kind: word("(?:jag|vi) (?:kan|erbjuder|hjälper|ställer upp)|erbjuder|hjälper gärna|vill (?:gärna )?hjälpa").test(rest) && !word("behöver|söker").test(rest) ? "offer" : "seek",
    title: "", description: "", category_id: null, price_type: null, price_amount: null, swap_offer: "",
    timing: null, starts_on: "", recurrence: "", urgent: false, place: "", phone: "",
  };

  // Telefonnummer och gatuadresser ska aldrig stå i den öppna texten.
  const phone = /(?<!\d)(?:\+46|0)[\d\s-]{6,13}\d(?!\d)/.exec(rest);
  if (phone) {
    const lead = new RegExp(`(?:[,.]? ?(?:ring|sms:?a|telefon|tel|mobil|nås på|nummer)(?: (?:mig|oss))?(?: på)?:? ?)?${phone[0].replace("+", "\\+")}`, "iu");
    result.phone = phone[0].trim();
    description = description.replace(lead, "");
    rest = rest.replace(lead, " ");
  }
  const street = /(?:(?:på|vid|från) )?(\p{Lu}[\p{L}]*(?:gatan|gata|vägen|väg|gränd|stigen|stig|gården|torget|torg|backen|allén?) \d{1,4}(?:[A-Za-z]| \p{Lu})?)(?![\p{L}\p{N}])/u.exec(rest);
  if (street) {
    description = description.replace(street[0], "");
    cut(street[0]);
  }

  const price = word("(?:(?:för|betalar|ger|kostar|pris|ca|cirka|runt|ungefär|max) )*(\\d{1,3}(?: \\d{3})+|\\d{2,6}) ?(?:kronor|kr|sek|:-)(?:(?: ?/ ?| per | i )(?:timmen|timme|tim|h))?").exec(rest)
    ?? /(\d{2,6}):-/.exec(rest);
  if (price) {
    result.price_amount = Number(price[1]!.replace(/\s/g, ""));
    result.price_type = /(?:timmen|timme|tim|h)$/iu.test(price[0]) ? "hourly" : "fixed";
    cut(price[0]);
  } else {
    const swap = /(?:,? ?(?:i utbyte|byter|byte|byta))? mot ((?!betalning|ersättning)[^.,!?]{3,120})/iu.exec(rest);
    const treat = "mot (?:(?:en|ett|lite|god|gott|hemlagad|hemkokt|hembakt|hembakat) )*(?:middag|lunch|fika|kaffe|mat|sylt|bullar|kaka|tårta|barnvakt|hjälp)";
    if (word(`gentjänst|i utbyte|byter|byte|byta mot|${treat}`).test(rest) && swap) {
      result.price_type = "swap";
      result.swap_offer = capital(swap[1]!.trim());
      cut(swap[0]);
    }
  }

  const recurring = word(`(?:varje|varannan) (?:dag|vecka|månad|${WEEKDAYS.join("|")})|(?:på )?(?:vardagar|helger|${WEEKDAYS.map((d) => `${d}ar`).join("|")})(?: (?:och|till) (?:${WEEKDAYS.map((d) => `${d}ar`).join("|")}))?|(?:en|två|tre|1|2|3) gång(?:er)? (?:i veckan|per vecka|i månaden)`).exec(rest);
  const date = recurring ? null : findDate(rest, today);
  const soon = word("(?:så )?snarast(?: möjligt)?|så (?:snart|fort) som möjligt|akut|omgående|brådskande").exec(rest);
  if (recurring) {
    result.timing = "recurring";
    result.recurrence = capital(recurring[0].replace(/^på /i, ""));
    cut(recurring[0]);
  } else if (date) {
    result.timing = "date";
    result.starts_on = date.date;
    const range = new RegExp(`(?:från )?(?:och med )?${date.match}(?: (?:till|t\\.?o\\.?m\\.?|och)(?: och med)? (?:den )?\\d{1,2}(?: (?:${MONTH}))?(?![\\p{L}\\p{N}]))?`, "iu").exec(rest);
    cut(range?.[0] ?? date.match);
  } else if (soon) {
    result.timing = "asap";
    result.urgent = /akut|omgående|brådskande/i.test(soon[0]);
    cut(soon[0]);
  }

  const city = /(?<![\p{L}\p{N}])(?:i|på|nära|vid|utanför) (\p{Lu}\p{Ll}{2,}(?: \p{Lu}\p{Ll}{2,})?)(?![\p{L}\p{N}])/u.exec(rest) ?? word(`(?:i|nära|utanför) (${TOWNS})`).exec(rest);
  if (city) cut(city[0]);
  result.place = [street?.[1]?.trim(), city && city[1]!.split(" ").map(capital).join(" ")].filter(Boolean).join(", ");

  let title = rest.replace(/^(?:hej+|hallå|god(?:morgon| ?kväll| ?dag))[ ,!.]+/iu, "").split(/[.!?\n]/).find((part) => part.trim().length > 4) ?? rest;
  title = title.trim()
    .replace(/^(?:(?:jag|vi) )?(?:behöver|söker|vill ha|skulle behöva|letar efter) (?:lite )?(?:(?:hjälp|någon|en person|nån)(?= |$) ?)?(?:med )?(?:(?:som|att) )?(?:kan (?:hjälpa (?:mig|oss|till)(?: med)?(?: att)? )?)?(?:att )?/iu, "")
    .replace(/^(?:kan|finns det) (?:någon|nån)(?: som kan)? (?:hjälpa (?:mig|oss|till) (?:med )?(?:att )?)?/iu, "")
    .replace(/^(?:någon|nån) som (?:kan|vill) /iu, "")
    .replace(/^hjälp (?:(?:mig|oss) )?(?:med )?(?:att )?/iu, "")
    .replace(/^(?:(?:jag|vi) )?(?:kan (?:hjälpa till )?|erbjuder (?:mig )?|hjälper gärna till )(?:med )?(?:att )?/iu, "");
  for (let before = ""; before !== title;) {
    before = title;
    title = title.replace(/\s+/g, " ").replace(/ ([,;:])/g, "$1").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").replace(/ (?:och|för|på|i|till|den|ca|kl|med|från|betalar|gärna|tack)$/iu, "");
  }
  if (title.length > 70) title = title.slice(0, 71).replace(/\s+\S*$/, "").replace(/[,;:-]+$/, "");
  result.title = capital(title);

  const [first, second] = [suggestCategories(result.title, categories), suggestCategories(description, categories)].find((found) => found.length) ?? [];
  // "Måla inomhus" och "Måla utomhus" passar lika bra. Då är huvudkategorin ärligare än en gissning.
  const unsure = first?.parent_id && first.parent_id === second?.parent_id && first.name.split(" ")[0] === second.name.split(" ")[0];
  result.category_id = (result.title && (unsure ? first.parent_id : first?.id)) || null;

  description = description.replace(/\s+/g, " ").replace(/ ([,.!?])/g, "$1").replace(/^[\s,.;:-]+|[\s,;]+$/g, "");
  if (description.length >= 20) result.description = capital(description) + (/[.!?]$/.test(description) ? "" : ".");
  return result;
}
