import { parseQuickEntry, type Unit } from "@homefarer/shared";

export interface WantedItem {
  text: string;
  quantity: number | null;
  unit: Unit | null;
}

export interface Extracted {
  items: WantedItem[];
  /** The person said they need nothing this week. */
  nothingNeeded: boolean;
}

const NOTHING = /^\s*(nothing|nope|no+|none|all good|i'?m good|we'?re good|i'?m fine|nothing (?:for me|from me|this week))\b[\s.!]*$/i;
/** Sentences, then the things listed in each. "or" stays together: "ham or salami" is one choice. */
const SENTENCES = /(?<=[.!?])\s+|\n+/;
const SPLIT = /,|;|&|\+|\band\b|\balso\b|\bplus\b/i;
const LEADING = [
  /^(?:hi|hey|hello|ok|okay|so|um|uh|oh|ah|yes|yeah|please|and|also|just|too|oh yeah|oh and|btw|by the way)\b[\s,!.]*/i,
  /^(?:can|could|would|will) (?:we|you|someone|somebody|anyone|u) (?:please\s+)?(?:get|buy|grab|pick up|add|order)\s+/i,
  // What's left of "could you also grab tea" after splitting on "also".
  /^(?:can|could|would|will) (?:we|you|someone|somebody|anyone|u)(?:\s+please)?$/i,
  /^(?:i|we)(?:'re|'m|'d|\s+are|\s+am|\s+would)?\s+/i,
  /^(?:really\s+|also\s+|still\s+)?(?:need|want|would like|like|'d like|could use|ran out of|run out of|running low on|low on|out of|getting low on|have no|got no)\s+/i,
  /^(?:to get|to buy|get|buy|grab|pick up|add)\s+/i,
  /^(?:some|more|a few|a couple of|another|any|a bit of|a little)\s+/i,
];
const TRAILING = /[\s,.!?]*(?:please|pls|thanks|thank you|thx|for me|for school|this week|too|as well|if possible|if you can)?[\s,.!?]*$/i;
/** "Maybe ham or salami": choices for the thing just mentioned. */
const CHOICES = /^(?:maybe|perhaps|probably|preferably|ideally|like|e\.?\s?g\.?|for example|something like|either|ideally|such as)\b[\s,:]*(.+)$/i;
/** "Ham or salami maybe": choices said the other way round. */
const TRAILING_CHOICES = /^(.+?)[\s,]+(?:maybe|perhaps|probably|preferably|ideally|either way)$/i;
/** The only questions read as asking for something: "can we get cereal?", "could you also grab tea?". */
const REQUEST_QUESTION = /^(?:(?:oh|and|also|so|hey|please)[\s,]+)*(?:can|could|would|will) (?:we|you|someone|somebody|anyone|u)(?:\s+(?:please|also|maybe))*\s+(?:get|buy|grab|pick up|add|order)\b/i;
const QUESTION_START = /^(?:who|what|when|where|why|how|is|are|do|does|did|will|would|should|shall|has|have|anyone|anybody|any news)\b/i;
/**
 * Words that show a part is a sentence, not a thing to buy: "don't you care
 * how much", "I think so", "that's it". Without AI, these are never added.
 */
const SENTENCE_WORDS = new Set(
  ("i i'm im i've i'll me my you you're your yours we we're our us they them their he she him her it it's its " +
    "is are was were be been am do does did don't dont doesn't didn't can't cant won't isn't aren't not " +
    "care think know mean guess wonder hope sure how why what when where who which should would could will shall " +
    "that that's this these those there here have has had much many anything something everything nothing yet").split(" "),
);
const MAX_WORDS = 4;

function looksLikeItem(part: string): boolean {
  const words = part.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, " ").split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= MAX_WORDS && part.length <= 40 && !words.some((w) => SENTENCE_WORDS.has(w)) && !QUESTION_START.test(part);
}

function clean(part: string): string {
  for (let changed = true; changed; ) {
    changed = false;
    for (const re of LEADING) {
      const next = part.replace(re, "").trim();
      if (next !== part) {
        part = next;
        changed = true;
      }
    }
  }
  return part.replace(TRAILING, "").trim();
}

/**
 * Reads plain messages into items, without AI: "oat milk, 2 lemons", "we're out
 * of cereal, and I need 2 lemons please" or "some cold cuts. Ham or salami maybe?".
 * It is careful on purpose: anything that reads like a sentence or a question
 * (other than "can we get ...?") is left out rather than put on the list.
 */
export function extractWithRules(message: string): Extracted {
  if (NOTHING.test(message)) return { items: [], nothingNeeded: true };
  const items: WantedItem[] = [];
  for (const sentence of message.split(SENTENCES)) {
    const s = sentence.trim();
    if (!s) continue;
    const isQuestion = s.endsWith("?");
    const body = s.replace(/[?]+$/, "").trim();
    const choiceOnly = CHOICES.test(clean(body) || body) || TRAILING_CHOICES.test(clean(body) || body);
    if (isQuestion && !REQUEST_QUESTION.test(body) && !choiceOnly) continue;
    for (const raw of body.split(SPLIT)) {
      let part = raw.replace(/\?/g, "").trim();
      if (!part) continue;
      const cleaned = clean(part) || part;
      const choice = CHOICES.exec(cleaned) ?? TRAILING_CHOICES.exec(cleaned);
      if (choice) {
        const options = clean(choice[1]!);
        if (!options || !looksLikeItem(options.replace(/\bor\b/gi, " "))) continue;
        const last = items.at(-1);
        // Choices for the thing just mentioned become a note on it: "cold cuts (ham or salami)".
        if (last && !last.text.includes("(")) last.text = `${last.text} (${options})`;
        else if (!last) items.push(parseQuickEntry(options));
        continue;
      }
      part = clean(part);
      if (!part || !looksLikeItem(part)) continue;
      items.push(parseQuickEntry(part));
    }
  }
  return { items, nothingNeeded: false };
}
