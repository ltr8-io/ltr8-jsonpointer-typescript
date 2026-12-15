import { quote } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import { parseJsonPointer, parseJsonPointerFragment } from '../src/index.js';

/**
 * A refusal quotes the text by ltr8-unicode-units' quotation, the family's one rule: its first 40
 * code points, each control, separator, lone surrogate and invisible character escaped by a frozen
 * set, the Hangul fillers among them, and `"` and `\`.
 */
const MIXED = '\u0007\u0085\u200B\u{E0001}\u2028\u2029\uD800\u115F\u3164\uFFA0\uDC00é';

const QUOTED =
  '"\\u0007\\u0085\\u200B\\u{E0001}\\u2028\\u2029\\uD800\\u115F\\u3164\\uFFA0\\uDC00é"';

function messageOf(read: () => unknown): string {
  try {
    read();
  } catch (error) {
    if (error instanceof Error) return error.message;
  }
  throw new Error('the text was not refused');
}

describe('a refused text quoted', () => {
  it('is quoted by the units library, every invisible character escaped', () => {
    expect(quote(MIXED)).toBe(QUOTED);
    expect(messageOf(() => parseJsonPointer(MIXED))).toBe(
      `expected a Unicode character at index 7 in ${QUOTED}`,
    );
  });

  it('holds nothing of the text beyond the quotation', () => {
    const text = `\u0007${'a'.repeat(1000)}`;
    const message = messageOf(() => parseJsonPointer(text));
    expect(message).toBe(`expected '/' at index 0 in ${quote(text)}`);
    expect(message).toContain(`"\\u0007${'a'.repeat(39)}..."`);
    const long = `/${'a'.repeat(1 << 20)}`;
    expect(messageOf(() => parseJsonPointer(long))).toBe(
      `${quote(long)} is longer than maxLength, 1024 UTF-8 bytes`,
    );
  });

  it('quotes every refused text alike, a pair whole and its halves escaped', () => {
    for (const text of ['abc', '"\\\'', `${'a'.repeat(39)}\u{1F600}b`, 'x\uD800', '\u{1F600}']) {
      expect(messageOf(() => parseJsonPointer(text)).endsWith(` in ${quote(text)}`), text).toBe(
        true,
      );
    }
  });

  it('quotes octets as the text their UTF-8 encodes', () => {
    for (const octets of [
      Uint8Array.of(0x61, 0x85, 0xe9, 0xff),
      Uint8Array.of(0x2f, 0xc3, 0x28),
      new Uint8Array(1000).fill(0x78),
    ]) {
      expect(messageOf(() => parseJsonPointer(octets)).endsWith(` in ${quote(octets)}`)).toBe(true);
    }
    const fragment = Uint8Array.of(0x2f, 0xe2, 0x80, 0xae);
    expect(messageOf(() => parseJsonPointerFragment(fragment))).toBe(
      `expected a character of a URI fragment at index 1 in ${quote(fragment)}`,
    );
    expect(quote(fragment)).toBe('"/\\u202E"');
  });
});
