/** "35 min", "1 h 15 min", or null when no times are known. */
export function minutesLabel(r: { prepMinutes: number | null; cookMinutes: number | null }): string | null {
  const total = (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0);
  if (!total) return null;
  return total >= 60 ? `${Math.floor(total / 60)} h ${total % 60 ? `${total % 60} min` : ''}`.trim() : `${total} min`;
}
