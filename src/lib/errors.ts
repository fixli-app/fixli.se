import { contactInText } from "./contact-text";

const messages: Record<string, string> = {
  contact_in_text: contactInText,
  content_blocked: "Texten bryter mot våra regler. Ändra den och försök igen.",
  incomplete: "Något saknas i annonsen.",
  not_signed_in: "Du behöver logga in först.",
  not_verified: "Bekräfta din e-post och ålder först.",
  suspended: "Ditt konto är avstängt. Du kan läsa varför och överklaga.",
  own_report: "Du kan inte rapportera dig själv.",
  own_content: "Du kan inte avgöra ärenden som gäller dig själv. En admin får ta det.",
  own_decision: "Du kan inte pröva ditt eget beslut. Någon annan behöver svara på överklagan.",
  staff_protected: "Personen har en roll i adminpanelen. Bara admin kan göra det här.",
  admin_decision: "Beslutet är fattat av admin och kan bara ändras av admin.",
  role_needs_account: "Personen behöver ha bekräftat sin e-post och ålder först.",
  appeal_length: "Skriv mellan 10 och 2000 tecken.",
  rate_limited: "Du har gjort det här många gånger på kort tid. Vänta en stund.",
  contact_limit: "Du har visat många kontaktuppgifter i dag. Försök igen i morgon.",
  not_found: "Det du letar efter finns inte längre.",
  invalid_transition: "Något har redan ändrats. Ladda om sidan.",
  listing_closed: "Annonsen är avslutad och går inte att ändra.",
  outside_sweden: "Platsen måste ligga i Sverige.",
  blocked: "Det går inte att skriva till den här personen.",
  no_recipient: "Den här annonsen går inte att svara på här.",
  already_sent: "Du har redan skickat det här.",
  invalid_time: "Välj en tid som inte har varit, högst ett år fram.",
  not_worked_together: "Du kan bara fråga någon du redan gjort klart ett uppdrag med.",
  not_done: "Båda behöver bekräfta att det är klart först.",
  review_closed: "Det har gått mer än 14 dagar, så det går inte längre att lämna omdöme.",
};

export const explain = (code: string) => messages[code] ?? "Något gick fel. Försök igen om en stund.";
export const failure = (error: { message: string; details?: string | null }) =>
  ({ ok: false, error: explain(error.message), field: error.details || undefined }) as const;