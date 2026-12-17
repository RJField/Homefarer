import { parseQuickEntry, parseUnit, type Unit } from "@homefarer/shared";
import { z } from "zod";

import type { Ai } from "../ai/provider";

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
/** Questions that aren't asking for something to be bought. */
const OTHER_QUESTION = /^(?:who|what|when|where|why|how|is|are|do|does|did|will|would|should|shall|has|have|anyone|anybody|any news)\b/i;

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
 * Reads chatty messages into items, without AI:
 * "we're out of oat milk, and I need 2 lemons please" or
 * "Oh, and some cold cuts. Maybe ham or salami?".
 */
export function extractWithRules(message: string): Extracted {
  if (NOTHING.test(message)) return { items: [], nothingNeeded: true };
  const items: WantedItem[] = [];
  for (const sentence of message.split(SENTENCES)) {
    const s = sentence.trim();
    if (!s) continue;
    // "Can we get cereal?" asks for something; "When are we going shopping?" doesn't.
    if (s.endsWith("?") && OTHER_QUESTION.test(s) && !CHOICES.test(s)) continue;
    for (const raw of s.split(SPLIT)) {
      let part = raw.replace(/\?/g, "").trim();
      if (!part) continue;
      const choice = CHOICES.exec(clean(part) || part);
      if (choice) {
        const options = clean(choice[1]!);
        if (!options) continue;
        const last = items.at(-1);
        // Choices for the thing just mentioned become a note on it: "cold cuts (ham or salami)".
        if (last && !last.text.includes("(")) last.text = `${last.text} (${options})`;
        else if (!last) items.push(parseQuickEntry(options));
        continue;
      }
      part = clean(part);
      if (!part || OTHER_QUESTION.test(part) || part.length > 60 || part.split(" ").length > 6) continue;
      items.push(parseQuickEntry(part));
    }
  }
  return { items, nothingNeeded: false };
}

const aiSchema = z.object({
  items: z.array(z.object({ name: z.string(), quantity: z.number().nullable(), unit: z.string().nullable(), note: z.string().nullable().optional() })),
  nothingNeeded: z.boolean(),
});

const SYSTEM = `You help a family put together its weekly grocery list.

You get one message that a family member wrote in the weekly check-in chat. List the things they want bought.
People write casually: fillers ("oh, and"), polite questions ("can we get 2 IPAs please?"), and one thing spread over several sentences. Read it the way a person would.
- name: the plain item, as a shopper would write it ("oat milk", "lemons", "AA batteries"). No brand unless they name one.
- note: choices or details that help the shopper, or null. "Some cold cuts. Maybe ham or salami?" is one item: name "cold cuts", note "ham or salami".
- quantity and unit: only when they give an amount. unit is one of g, kg, oz, lb, ml, l, tsp, tbsp, cup, floz, piece, or null.
- A request phrased as a question is still a request. Leave out what isn't something to buy, such as other questions, chat, or plans.
- nothingNeeded is true only when they say they need nothing this week.
Return JSON in the given schema.`;

/** The same, with AI. Only the message text is sent: no names. */
export async function extractWithAi(ai: Ai, message: string): Promise<Extracted> {
  const answer = await ai.structured({ system: SYSTEM, text: `<message>\n${message}\n</message>`, schema: aiSchema });
  return {
    nothingNeeded: answer.nothingNeeded && answer.items.length === 0,
    items: answer.items
      .map((i) => ({
        text: (i.note?.trim() ? `${i.name.trim()} (${i.note.trim()})` : i.name.trim()).slice(0, 100),
        quantity: i.quantity !== null && Number.isFinite(i.quantity) && i.quantity > 0 ? i.quantity : null,
        unit: i.unit ? parseUnit(i.unit) : null,
      }))
      .filter((i) => i.text)
      .map((i) => ({ ...i, unit: i.quantity !== null ? (i.unit ?? "piece") : null }))
      .slice(0, 50),
  };
}
