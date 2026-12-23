import { Check } from "lucide-react";
import { DAYS, PARTS, type Availability, type Day, type Part } from "@/lib/shared";

const days = Object.entries(DAYS) as [Day, string][];
const parts = Object.entries(PARTS) as [Part, string][];

// Veckan som rutnät. Med onChange går rutorna att kryssa i.
export function AvailabilityGrid({ value, onChange }: { value: Availability; onChange?: (value: Availability) => void }) {
  const has = (day: Day, part: Part) => value[day]?.includes(part) ?? false;
  function toggle(day: Day, part: Part) {
    const next = has(day, part) ? value[day]!.filter((p) => p !== part) : [...(value[day] ?? []), part];
    onChange?.({ ...value, [day]: next });
  }
  return (
    <table className="w-full table-fixed border-separate border-spacing-1 text-center text-sm">
      <thead>
        <tr>
          <td className="w-24" />
          {days.map(([day, name]) => <th key={day} scope="col" className="pb-1 font-semibold"><abbr title={name} className="no-underline">{name.slice(0, 2)}</abbr></th>)}
        </tr>
      </thead>
      <tbody>
        {parts.map(([part, name]) => (
          <tr key={part}>
            <th scope="row" className="pr-2 text-left font-normal text-muted">{name}</th>
            {days.map(([day, dayName]) => {
              const on = has(day, part);
              const look = `grid h-10 w-full place-items-center rounded-lg ${on ? "bg-primary text-on-primary" : "bg-page"}`;
              return (
                <td key={day}>
                  {onChange ? (
                    <label className={`${look} cursor-pointer border border-line hover:border-primary has-focus-visible:outline-3 has-focus-visible:outline-primary`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(day, part)} aria-label={`${dayName} ${name.toLowerCase()}`} className="sr-only" />
                      {on && <Check size={17} aria-hidden />}
                    </label>
                  ) : <span className={look}>{on ? <Check size={17} aria-hidden /> : null}<span className="sr-only">{on ? "Kan" : "Kan inte"}</span></span>}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
