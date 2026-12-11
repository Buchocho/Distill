/**
 * Matching receipt lines to OndeVai list items with Google Gemini.
 *
 * What it holds: one function that sends the receipt's lines and the chosen requests' items to
 * Gemini as text (no photo) and returns its raw answer: which line is which list item, and whether
 * it was sure.
 *
 * Why it matters: receipts abbreviate ("CAFE MOIDO DELTA 250G" is the list's "Café moído 250 g"),
 * which plain text comparison cannot handle. The model only pairs; it does not count units or apply
 * the brand rule. Those must be exact, so src/domain/matching.ts (parsePairings, planMatch) does
 * them and checks the answer. A text call is cheap and is not one of the 20 photo readings a day
 * (rule 10a, decided 10 Dec 2026). Server only (architecture rule 7); tests never call it.
 *
 * Business rules: SPEC.md rule 31 (matching; the model proposes, the helper confirms anything
 * unsure).
 */

import "server-only";
import { generateJson } from "./gemini";
import type { MatchLine, OndevaiRequest } from "@/domain/matching";

/** The answer format: a list of pairings. */
const MATCH_SCHEMA = {
  type: "OBJECT",
  properties: {
    pairings: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          line: { type: "STRING", description: "The receipt line's id" },
          request: { type: "STRING", description: "The request code" },
          item: { type: "INTEGER", description: "The list item's itemId" },
          sure: { type: "BOOLEAN", description: "False when another line or item could be meant" },
        },
        required: ["line", "request", "item", "sure"],
      },
    },
  },
  required: ["pairings"],
};

/** The instructions, with the lines and the lists written out as JSON. */
function instructions(lines: readonly MatchLine[], requests: readonly OndevaiRequest[]): string {
  const receipt = lines.map((l) => ({ id: l.id, name: l.name, brand: l.brand }));
  const lists = requests.map((r) => ({
    request: r.code,
    items: r.items.map((i) => ({ itemId: i.itemId, product: i.product, brand: i.brand })),
  }));
  return [
    "A helper bought groceries for their own household and for neighbours on one supermarket receipt.",
    "Below are the receipt's lines and the neighbours' shopping lists. Say which receipt lines are",
    "products from the lists.",
    "",
    "Rules:",
    "- Pair a line with a list item only when it is the same kind of product (ground coffee with ground",
    "  coffee, sliced cheese with sliced cheese). Receipt names are abbreviated and in capitals.",
    "- Ignore quantities and prices; they are counted elsewhere.",
    "- Pair a line even when its brand differs from the list's; the brand is checked elsewhere.",
    "- Leave out every line that is not on a list: it is the household's own shopping.",
    "- A line can be paired with one list item at most. Several lines can be paired with the same item.",
    "- Set sure to false when another line on the receipt could equally be that item (for example two",
    "  kinds of milk and the list says milk), or when you are not certain it is the same product.",
    "- Never invent a line id, request code or itemId: use only the ones given.",
    "",
    "Receipt lines:",
    JSON.stringify(receipt),
    "",
    "Shopping lists:",
    JSON.stringify(lists),
  ].join("\n");
}

/**
 * Asks Gemini which receipt lines are items on the chosen OndeVai lists (SPEC.md rule 31) and
 * returns its answer unchecked; parsePairings checks it. Throws when Gemini cannot answer within
 * 30 seconds, or GeminiBusyError when its quota is reached.
 */
export async function pairLinesWithLists(lines: readonly MatchLine[], requests: readonly OndevaiRequest[]): Promise<unknown> {
  return generateJson([{ text: instructions(lines, requests) }], MATCH_SCHEMA, 30_000);
}
