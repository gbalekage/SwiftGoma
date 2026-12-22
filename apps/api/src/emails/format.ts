const TIME_ZONE = "Africa/Lubumbashi";

export function formatFrenchDate(value: string | Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}
