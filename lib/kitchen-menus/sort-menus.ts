import { eventDateString } from "../orders/event-date";

type DatedMenu = {
  id: number;
  name: string;
  date?: Date | string | null;
  deliveryTime?: string | null;
};

function calendarKey(year: number, month: number, day: number): number | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return year * 10000 + month * 100 + day;
}

export function kitchenMenuNameDate(name: string, currentYear: number): number | null {
  // The date prefix owns the sorting; the rest of the name is unrestricted.
  const match = name.match(/^\s*(\d{1,2})\s*-\s*(\d{1,2})(?:\s*-\s*(\d{4}|\d{2}))?(?=\s|$)/);
  if (!match) return null;
  const year = match[3] ? Number(match[3]) + (match[3].length === 2 ? 2000 : 0) : currentYear;
  return calendarKey(year, Number(match[2]), Number(match[1]));
}

function menuDateKey(menu: DatedMenu, currentYear: number): number | null {
  const fromName = kitchenMenuNameDate(menu.name, currentYear);
  if (fromName !== null) return fromName;
  if (!menu.date) return null;
  const date = new Date(menu.date);
  if (!Number.isFinite(date.getTime())) return null;
  return Number(eventDateString(date).replaceAll("-", ""));
}

function deliveryMinutes(time: string | null | undefined): number {
  if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return Infinity;
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function sortKitchenMenus<T extends DatedMenu>(menus: T[], currentYear = Number(eventDateString(new Date()).slice(0, 4))): T[] {
  const ranked = menus.map(menu => ({ menu, date: menuDateKey(menu, currentYear) }));
  ranked.sort((a, b) => {
    // Menus without a usable date remain available after the dated menus.
    const dayA = a.date ?? Infinity;
    const dayB = b.date ?? Infinity;
    if (dayA !== dayB) return dayA < dayB ? -1 : 1;
    const timeA = deliveryMinutes(a.menu.deliveryTime);
    const timeB = deliveryMinutes(b.menu.deliveryTime);
    if (timeA !== timeB) return timeA < timeB ? -1 : 1;
    return a.menu.name.localeCompare(b.menu.name, "en", { numeric: true, sensitivity: "base" }) || a.menu.id - b.menu.id;
  });
  return ranked.map(row => row.menu);
}
