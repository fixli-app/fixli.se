// Samma regler som private.contact_in_text i databasen, som alltid har sista ordet. Här används de för att säga till direkt i formuläret.
const unit = "(?! ?(?:km|kvm|m|meter|mil|min|minuter|tim|timmar|st|kr|kronor|kg|%))";
const number = `\\d{1,3}[A-Za-z]?(?![0-9A-Za-zåäö])${unit}`;
const patterns = [
  /(?<!\d)(?:\+46|0046|0)[ /()-]*[1-9](?:[ /()-]*\d){6,10}(?!\d)/,
  /(?<!\d)07\d(?:[ ./-]*\d){7}(?!\d)/,
  /(?<!\d)(?:19|20)?\d{6}[-+]\d{4}(?!\d)/,
  /[^\s@]+@[^\s@]+\.[A-Za-zÅÄÖåäö]{2,}/,
  /(?<![a-z0-9])@[a-z0-9_.]{3,}/i,
  /https?:\/\/|www\.|(?<![a-z0-9@._-])[a-z0-9-]{2,}\.(?:se|com|nu|net|org|io)(?![a-z0-9])/i,
  /(?:portkod|dörrkod|låskod)[^\d]{0,15}\d{3,}/i,
  new RegExp(`[A-ZÅÄÖ][a-zåäöéü]+(?:gatan|gata|vägen|väg|gränden|gränd|stigen|stig|allén|allé|torget|torg|leden) ${number}`),
  new RegExp(`[A-ZÅÄÖ][a-zåäöéü]+ (?:gatan|gata|vägen|väg|gränd|torg|allé) ${number}`),
  /(?<!\d)[1-9]\d{2} \d{2} [A-ZÅÄÖ][a-zåäö]/,
];

export const hasContact = (text: string) => patterns.some((pattern) => pattern.test(text));
export const contactInText = "Ta bort telefonnummer, e-post, länkar och gatunummer ur texten. De skriver du under Plats och Kontakt, där bara inloggade ser dem.";
