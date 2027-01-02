// A hand of cards held as a fan: every card lies on the same circle, turned by the angle at which it stands on it.
// → { x, giu, gradi } for the card i of n: x from the middle, giu how far below the middle card it is, gradi clockwise.
// passo: the distance between two cards; apertura: degrees between two cards; massima: the most the whole fan opens
export function ventaglio(i, n, passo, apertura, massima = 26) {
  const a = Math.min(apertura, massima / Math.max(1, n - 1)), g = Math.PI / 180, R = passo / (a * g), gradi = (i - (n - 1) / 2) * a;
  return { x: R * Math.sin(gradi * g), giu: R * (1 - Math.cos(gradi * g)), gradi };
}
