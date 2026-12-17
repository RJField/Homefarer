/**
 * Things someone asks a shopper for in the chat, as list items to offer:
 * "Can you grab oat milk? And we're out of bin bags" gives "oat milk" and
 * "bin bags". Only a guess, so the app shows them as buttons the shopper taps,
 * never adds them by itself. Questions that aren't asking for something
 * ("where are you?") give nothing.
 */

// Ways of asking, taken off the front of each part.
const ASKS = [
  /^(?:and\s+)?(?:also\s+)?(?:could|can|would|will)\s+you\s+(?:please\s+)?(?:also\s+)?(?:grab|get|pick\s+up|buy|bring|find)\s+(?:me\s+|us\s+)?(?:some\s+)?/i,
  /^(?:and\s+)?(?:also\s+)?(?:please\s+)?(?:grab|get|pick\s+up|buy|bring)\s+(?:me\s+|us\s+)?(?:some\s+)?/i,
  /^(?:and\s+)?(?:also\s+)?(?:we(?:'re|\s+are)|i(?:'m|\s+am))\s+(?:all\s+)?out\s+of\s+/i,
  /^(?:and\s+)?(?:also\s+)?(?:we|i)\s+(?:also\s+)?(?:need|want|could\s+use)\s+(?:some\s+|more\s+)?/i,
  /^(?:and\s+)?(?:also\s+)?(?:need|want)\s+(?:some\s+|more\s+)?/i,
  /^(?:and\s+)?(?:also\s+)?(?:some|more)\s+/i,
  /^(?:and|also|plus)\s+/i,
];

// What's left of a part that isn't an item.
const NOT_ITEMS = /^(?:thanks?|thank you|ta|cheers|ok(?:ay)?|yes|no|please|pls|lol|haha|great|cool|nice|sure|love you|x+|xo+)$/i;
const QUESTION_WORDS = /^(?:where|when|what|who|why|how|are|is|did|do|have|has)\b/i;

export function requestedItems(message: string): string[] {
  const parts = message
    // "oat milk, bread and eggs": each its own part.
    .split(/[\n,;.!?]+|\s+(?:and|&|plus)\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const found: string[] = [];
  for (const raw of parts) {
    if (QUESTION_WORDS.test(raw)) continue;
    let part = raw;
    let asked = false;
    for (const ask of ASKS) {
      const next = part.replace(ask, "");
      if (next !== part) {
        asked = true;
        part = next.trim();
      }
    }
    part = part
      .replace(/\s+(?:please|pls|too|as well|if you can|if they have (?:it|them|any)|for me|for us)$/i, "")
      .replace(/^(?:a|an|the)\s+/i, "")
      .trim();
    if (!part || NOT_ITEMS.test(part)) continue;
    // A long sentence with no way of asking is chat, not a list item.
    if (!asked && part.split(/\s+/).length > 4) continue;
    if (!found.some((f) => f.toLowerCase() === part.toLowerCase())) found.push(part);
  }
  return found.slice(0, 6);
}
