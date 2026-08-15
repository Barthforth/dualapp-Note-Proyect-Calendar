// Fechas especiales / festividades (calibradas para México).
// Cada definición usa un día fijo (month/day) o una regla de "enésimo día de la
// semana del mes" (month/weekday/nth), para que la fecha se calcule bien en
// cualquier año (ej. "segundo domingo de mayo").
//
// weekday sigue la convención de Date.getDay(): 0=domingo ... 6=sábado
// nth positivo cuenta desde el inicio del mes (1=primero, 2=segundo, ...)
// nth negativo cuenta desde el final del mes (-1=último)

export const HOLIDAY_DEFS = [
  { name: 'Año Nuevo', icon: 'sparkles-outline', month: 1, day: 1 },
  { name: 'Día de Reyes', icon: 'star-outline', month: 1, day: 6 },
  { name: 'Día de la Candelaria', icon: 'restaurant-outline', month: 2, day: 2 },
  { name: 'Día de la Constitución', icon: 'document-text-outline', month: 2, weekday: 1, nth: 1 },
  { name: 'Día del Amor y la Amistad', icon: 'heart-outline', month: 2, day: 14 },
  { name: 'Día de la Bandera', icon: 'flag-outline', month: 2, day: 24 },
  { name: 'Día de la Mujer', icon: 'flower-outline', month: 3, day: 8 },
  { name: 'Natalicio de Benito Juárez', icon: 'school-outline', month: 3, weekday: 1, nth: 3 },
  { name: 'Día del Niño', icon: 'happy-outline', month: 4, day: 30 },
  { name: 'Día del Trabajo', icon: 'construct-outline', month: 5, day: 1 },
  { name: 'Batalla de Puebla', icon: 'shield-outline', month: 5, day: 5 },
  { name: 'Día de las Madres', icon: 'flower-outline', month: 5, day: 10 },
  { name: 'Día del Maestro', icon: 'school-outline', month: 5, day: 15 },
  { name: 'Día del Estudiante', icon: 'book-outline', month: 5, day: 23 },
  { name: 'Día de la Marina', icon: 'boat-outline', month: 6, day: 1 },
  { name: 'Día del Padre', icon: 'shirt-outline', month: 6, weekday: 0, nth: 3 },
  { name: 'Grito de Independencia', icon: 'megaphone-outline', month: 9, day: 15 },
  { name: 'Día de la Independencia', icon: 'flag-outline', month: 9, day: 16 },
  { name: 'Día de la Raza', icon: 'earth-outline', month: 10, day: 12 },
  { name: 'Halloween', icon: 'skull-outline', month: 10, day: 31 },
  { name: 'Día de Todos los Santos', icon: 'flame-outline', month: 11, day: 1 },
  { name: 'Día de Muertos', icon: 'flame-outline', month: 11, day: 2 },
  { name: 'Revolución Mexicana', icon: 'shield-outline', month: 11, weekday: 1, nth: 3 },
  { name: 'Virgen de Guadalupe', icon: 'rose-outline', month: 12, day: 12 },
  { name: 'Nochebuena', icon: 'gift-outline', month: 12, day: 24 },
  { name: 'Navidad', icon: 'gift-outline', month: 12, day: 25 },
  { name: 'Fin de Año', icon: 'sparkles-outline', month: 12, day: 31 },
];

function pad(n) {
  return String(n).padStart(2, '0');
}

function nthWeekdayOfMonth(year, month, weekday, nth) {
  if (nth > 0) {
    const first = new Date(year, month - 1, 1);
    const firstWeekday = first.getDay();
    const offset = (7 + weekday - firstWeekday) % 7;
    return 1 + offset + (nth - 1) * 7;
  }
  const lastDateOfMonth = new Date(year, month, 0).getDate();
  const last = new Date(year, month - 1, lastDateOfMonth);
  const lastWeekday = last.getDay();
  const offset = (7 + lastWeekday - weekday) % 7;
  return lastDateOfMonth - offset - (Math.abs(nth) - 1) * 7;
}

// Devuelve un mapa { 'YYYY-MM-DD': { name, icon } } con todas las fechas
// especiales resueltas para un año concreto.
export function getHolidaysForYear(year) {
  const map = {};
  HOLIDAY_DEFS.forEach((h) => {
    const day = h.day != null ? h.day : nthWeekdayOfMonth(year, h.month, h.weekday, h.nth);
    const iso = `${year}-${pad(h.month)}-${pad(day)}`;
    map[iso] = { name: h.name, icon: h.icon };
  });
  return map;
}
