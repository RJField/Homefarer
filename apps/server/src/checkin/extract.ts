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
const SPLIT = /\n|,|;|&|\+|\band\b|\balso\b|\bplus\b/i;
const LEADING = [
  /^(?:hi|hey|hello|ok|okay|so|um|oh|yes|yeah|please)\b[\s,!.]*/i,
  /^(?:can|could) (?:we|you|someone) (?:get|buy|grab|pick up)\s+/i,
  /^(?:i|we)(?:'re|'m|\s+are|\s+am)?\s+/i,
  /^(?:really\s+|also\s+|still\s+)?(?:need|want|would like|'d like|could use|ran out of|run out of|running low on|low on|out of|getting low on|have no|got no)\s+/i,
  /^(?:to get|to buy|get|buy|grab|pick up)\s+/i,
  /^(?:some|more|a few|another|any)\s+/i,
];
const TRAILING = /[\s,.!]*(?:please|pls|thanks|thank you|thx|for me|for school|this week)?[\s,.!]*$/i;

/** Reads "we're out of oat milk, and I need 2 lemons please" into items, without AI. */
export function extractWithRules(message: string): Extracted {
  if (NOTHING.test(message)) return { items: [], nothingNeeded: true };
  const items: WantedItem[] = [];
  for (const raw of message.split(SPLIT)) {
    let part = raw.trim();
    // "Can we get cereal?" is a request; other questions aren't items.
    if (/^(?:can|could)\b/i.test(part)) part = part.replace(/\?/g, "");
    if (!part || part.includes("?")) continue;
    for (let changed = true; changed; ) {
      changed = false;
      for (const re of LEADING) {
        const next = part.replace(re, "");
        if (next !== part) {
          part = next.trim();
          changed = true;
        }
      }
    }
    part = part.replace(TRAILING, "").trim();
    if (!part || part.length > 60 || part.split(" ").length > 6) continue;
    items.push(parseQuickEntry(part));
  }
  return { items, nothingNeeded: false };
}

const aiSchema = z.object({
  items: z.array(z.object({ name: z.string(), quantity: z.number().nullable(), unit: z.string().nullable() })),
  nothingNeeded: z.boolean(),
});

const SYSTEM = `You help a family put together its weekly grocery list.

You get one message that a family member wrote in the weekly check-in chat. List the things they want bought.
- name: the plain item, as a shopper would write it ("oat milk", "lemons", "AA batteries"). No brand unless they name one.
- quantity and unit: only when they give an amount. unit is one of g, kg, oz, lb, ml, l, tsp, tbsp, cup, floz, piece, or null.
- Leave out anything that isn't something to buy, such as questions, chat, or plans.
- nothingNeeded is true only when they say they need nothing this week.
Return JSON in the given schema.`;

/** The same, with AI. Only the message text is sent: no names. */
export async function extractWithAi(ai: Ai, message: string): Promise<Extracted> {
  const answer = await ai.structured({ system: SYSTEM, text: `<message>\n${message}\n</message>`, schema: aiSchema });
  return {
    nothingNeeded: answer.nothingNeeded && answer.items.length === 0,
    items: answer.items
      .map((i) => ({
        text: i.name.trim().slice(0, 100),
        quantity: i.quantity !== null && Number.isFinite(i.quantity) && i.quantity > 0 ? i.quantity : null,
        unit: i.unit ? parseUnit(i.unit) : null,
      }))
      .filter((i) => i.text)
      .map((i) => ({ ...i, unit: i.quantity !== null ? (i.unit ?? "piece") : null }))
      .slice(0, 50),
  };
}
