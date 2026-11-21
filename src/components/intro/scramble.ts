/** The lockup's word. */
export const WORDMARK = "GURKARAN";

// Glyphs of a similar width in the wide display face, so the scramble
// flickers without jumping (no I, J, M, W).
const POOL = "ABCDEFGHKLNOPRSTUVXYZ0123456789#%&*+/=<>";

/**
 * The pre-baked scramble for one letter of the wordmark: 6–8 random glyphs,
 * then the letter itself. CSS steps through the stack (`steps()`), so the
 * scramble needs no JavaScript. Deterministic (a fixed-seed LCG per index),
 * so the server and the client render the same stack. No glyph repeats the
 * one before it, and none is the final letter.
 */
export function glyphStack(letter: string, index: number): string[] {
  const length = 6 + (index % 3);
  let seed = (Math.imul(index + 1, 2654435761) ^ 0x5bd1e995) >>> 0;
  const out: string[] = [];
  let previous = letter;
  while (out.length < length) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const glyph = POOL[(seed >>> 8) % POOL.length];
    if (glyph === previous || glyph === letter) continue;
    out.push(glyph);
    previous = glyph;
  }
  out.push(letter);
  return out;
}
