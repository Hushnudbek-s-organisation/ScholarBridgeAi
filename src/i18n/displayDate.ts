// Some Chromium builds accept "uz" but render months as M01...M12 and
// weekdays in English. Keep the site's written dates consistent on those
// devices, including during hydration. Date-only database fields use UTC.
// Personal study sessions and timestamps use the viewer's local clock.
export const uzMonths = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
export const uzWeekdays = ["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Yak"];
const fullDays = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];

type Format = { format: (value: number | Date) => string };
type Options = Intl.DateTimeFormatOptions;
const formatters = new Map<string, Format>();
const two = (n: number) => String(n).padStart(2, "0");

function uzFormat(options: Options): Format {
  const utc = options.timeZone === "UTC";
  const full = options.dateStyle === "full";
  const weekday = full ? "long" : options.weekday;
  const numeric = options.dateStyle === "short" || options.month === "2-digit" || options.month === "numeric";
  const month = options.dateStyle || options.month;
  const long = full || options.dateStyle === "long" || options.month === "long";
  const year = options.dateStyle || options.year;
  const day = options.dateStyle || options.day;
  const time = options.timeStyle || options.hour;
  return {
    format(value) {
      const date = typeof value === "number" ? new Date(value) : value;
      if (!Number.isFinite(date.getTime())) return "—";
      const y = utc ? date.getUTCFullYear() : date.getFullYear();
      const m = utc ? date.getUTCMonth() : date.getMonth();
      const d = utc ? date.getUTCDate() : date.getDate();
      const w = ((utc ? date.getUTCDay() : date.getDay()) + 6) % 7;
      const parts: string[] = [];
      if (weekday) parts.push(weekday === "long" ? fullDays[w] : weekday === "narrow" ? fullDays[w][0] : uzWeekdays[w]);
      if (numeric) {
        parts.push([day && two(d), two(m + 1), year && y].filter(Boolean).join("."));
      } else if (month) {
        const name = long ? uzMonths[m] : uzMonths[m].slice(0, 3);
        if (!day) parts.push(year ? name + " " + y : name);
        else {
          const text = d + "-" + name.toLowerCase();
          parts.push(!year ? text : long ? y + "-yil " + text : text + ", " + y);
        }
      } else if (day) parts.push(options.day === "2-digit" ? two(d) : String(d));
      else if (year) parts.push(String(y));
      if (time) {
        const h = utc ? date.getUTCHours() : date.getHours();
        const min = utc ? date.getUTCMinutes() : date.getMinutes();
        parts.push(two(h) + ":" + two(min));
      }
      return parts.join(", ");
    },
  };
}

function nativeFormat(locale: string, options: Options): Format {
  const formatter = new Intl.DateTimeFormat(locale, options);
  return {
    format: value => Number.isFinite(Number(value)) ? formatter.format(value) : "—",
  };
}

// Only formatting rules are shared. No dates, personal data or rendered text
// are retained between requests. Named time zones use the platform formatter.
export function displayDate(locale: string, options: Options = { dateStyle: "medium" }): Format {
  const key = locale + "|" + JSON.stringify(options);
  const previous = formatters.get(key);
  if (previous) return previous;
  const formatter: Format = /^uz(?:-|$)/i.test(locale) && (!options.timeZone || options.timeZone === "UTC")
    ? uzFormat(options) : nativeFormat(locale, options);
  if (formatters.size >= 64) formatters.clear();
  formatters.set(key, formatter);
  return formatter;
}
