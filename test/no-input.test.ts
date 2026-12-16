import { describe, expect, it } from 'vitest';
import {
  JsonPointerConstraintError,
  jsonPointerFragmentParser,
  jsonPointerFragmentRefusal,
  jsonPointerParser,
  type JsonPointerRefusal,
  jsonPointerRefusal,
  JsonPointerSyntaxError,
  parseJsonPointer,
  parseJsonPointerFragment,
} from '../src/index.js';
import { ascii, generator, utf8 } from './support.js';

/**
 * A refusal holds nothing of the input: no character, no octet, no quotation, no field of the
 * text and no cause. What it says is its reason and its index, or its constraint and the bound
 * the caller gave, and a caller that would show the input has it.
 */

const SECRET = 'Zq7Wv3KxPm9';
const PIECES = Array.from({ length: SECRET.length - 2 }, (_, i) => SECRET.slice(i, i + 3));

/** The parse and the refusal of one form, as the bare functions or a parser give them. */
interface Reads {
  readonly parse: (text: string | Uint8Array) => unknown;
  readonly refusal: (text: string | Uint8Array) => JsonPointerRefusal | undefined;
}

const POINTER: Reads = { parse: parseJsonPointer, refusal: jsonPointerRefusal };
const FRAGMENT: Reads = { parse: parseJsonPointerFragment, refusal: jsonPointerFragmentRefusal };
const POINTER_PARSER = jsonPointerParser({ minLength: 1, maxLength: 4096 });
const FRAGMENT_PARSER = jsonPointerFragmentParser({ minLength: 1, maxLength: 16384 });

/** The secret written before and after what is refused. */
const around = (refused: string): string => `/${SECRET}${refused}${SECRET}`;

/** Octets of the secret around octets that are not UTF-8. */
const aroundOctets = (...refused: number[]): Uint8Array =>
  Uint8Array.from([...utf8(`/${SECRET}`), ...refused, ...utf8(SECRET)]);

/** Each refusal of each form, the reads that refuse it, the text, and what they answer. */
const CASES: readonly (readonly [
  name: string,
  reads: readonly Reads[],
  text: string | Uint8Array,
  expected: JsonPointerRefusal,
])[] = [
  ['START of a string', [POINTER, POINTER_PARSER], `${SECRET}/a`, { reason: 'START', index: 0 }],
  [
    'START of octets',
    [POINTER, POINTER_PARSER],
    utf8(`${SECRET}/a`),
    { reason: 'START', index: 0 },
  ],
  ['ESCAPE of a string', [POINTER, POINTER_PARSER], around('~'), { reason: 'ESCAPE', index: 12 }],
  [
    'ESCAPE of octets',
    [POINTER, POINTER_PARSER],
    utf8(around('~')),
    { reason: 'ESCAPE', index: 12 },
  ],
  [
    'ENCODING of a string',
    [POINTER, POINTER_PARSER],
    around('\ud800'),
    { reason: 'ENCODING', index: 12 },
  ],
  [
    'ENCODING of octets',
    [POINTER, POINTER_PARSER],
    aroundOctets(0xc3, 0x28),
    { reason: 'ENCODING', index: 12 },
  ],
  [
    'MAX_LENGTH of a string',
    [POINTER],
    `/${SECRET.repeat(100)}`,
    { constraint: 'MAX_LENGTH', bound: 1024 },
  ],
  [
    'MAX_LENGTH of octets',
    [POINTER],
    utf8(`/${SECRET.repeat(100)}`),
    { constraint: 'MAX_LENGTH', bound: 1024 },
  ],
  [
    'CHARACTER of a fragment',
    [FRAGMENT, FRAGMENT_PARSER],
    around(' '),
    { reason: 'CHARACTER', index: 12 },
  ],
  [
    'CHARACTER of a fragment in octets',
    [FRAGMENT, FRAGMENT_PARSER],
    aroundOctets(0xe2, 0x80, 0xae),
    { reason: 'CHARACTER', index: 12 },
  ],
  [
    'PERCENT of a fragment',
    [FRAGMENT, FRAGMENT_PARSER],
    around('%'),
    { reason: 'PERCENT', index: 12 },
  ],
  [
    'PERCENT of a fragment in octets',
    [FRAGMENT, FRAGMENT_PARSER],
    ascii(around('%')),
    { reason: 'PERCENT', index: 12 },
  ],
  [
    'ENCODING of a fragment',
    [FRAGMENT, FRAGMENT_PARSER],
    around('%FF'),
    { reason: 'ENCODING', index: 12 },
  ],
  [
    'ENCODING of a fragment in octets',
    [FRAGMENT, FRAGMENT_PARSER],
    ascii(around('%C3%28')),
    { reason: 'ENCODING', index: 12 },
  ],
  [
    'START of a fragment',
    [FRAGMENT, FRAGMENT_PARSER],
    `${SECRET}/a`,
    { reason: 'START', index: 0 },
  ],
  [
    'ESCAPE of a fragment in octets',
    [FRAGMENT, FRAGMENT_PARSER],
    ascii(around('%7E')),
    { reason: 'ESCAPE', index: 12 },
  ],
  [
    'MAX_LENGTH of a fragment',
    [FRAGMENT],
    `/${SECRET.repeat(800)}`,
    { constraint: 'MAX_LENGTH', bound: 8192 },
  ],
  [
    'MIN_LENGTH of a parser',
    [jsonPointerParser({ minLength: 100 }), jsonPointerFragmentParser({ minLength: 100 })],
    `/${SECRET}`,
    { constraint: 'MIN_LENGTH', bound: 100 },
  ],
  [
    'MIN_LENGTH of a parser, in octets',
    [jsonPointerParser({ minLength: 100 }), jsonPointerFragmentParser({ minLength: 100 })],
    utf8(`/${SECRET}`),
    { constraint: 'MIN_LENGTH', bound: 100 },
  ],
  [
    'MAX_LENGTH of a parser',
    [jsonPointerParser({ maxLength: 5 }), jsonPointerFragmentParser({ maxLength: 5 })],
    `/${SECRET}`,
    { constraint: 'MAX_LENGTH', bound: 5 },
  ],
  [
    'MAX_LENGTH of a parser, in octets',
    [jsonPointerParser({ maxLength: 5 }), jsonPointerFragmentParser({ maxLength: 5 })],
    utf8(`/${SECRET}`),
    { constraint: 'MAX_LENGTH', bound: 5 },
  ],
];

function thrown(read: () => unknown): Error {
  try {
    read();
  } catch (caught) {
    if (caught instanceof Error) return caught;
  }
  throw new Error('nothing thrown');
}

/** Every string a value says of itself, its own fields' values and each cause's among them. */
function said(value: object): string[] {
  const out: string[] = [];
  let at: unknown = value;
  while (typeof at === 'object' && at !== null) {
    if (at instanceof Error) out.push(at.message, String(at.stack));
    out.push(...Object.values(at).map(String));
    at = 'cause' in at ? at.cause : undefined;
  }
  return out;
}

function holdsNoPiece(value: object): void {
  for (const words of said(value)) {
    for (const piece of PIECES) expect(words).not.toContain(piece);
  }
}

describe('a refusal of a secret text', () => {
  it.each(CASES)('for %s holds nothing of it', (_name, reads, text, expected) => {
    for (const { parse, refusal } of reads) {
      const answered = refusal(text);
      expect(answered).toEqual(expected);
      if (answered === undefined) continue;
      holdsNoPiece(answered);

      const error = thrown(() => parse(text));
      expect('cause' in error).toBe(false);
      holdsNoPiece(error);
      if ('constraint' in answered) {
        expect(Object.keys(answered).sort()).toEqual(['bound', 'constraint']);
        expect(error).toBeInstanceOf(JsonPointerConstraintError);
        expect(Object.keys(error).sort()).toEqual(['bound', 'constraint', 'name']);
      } else {
        expect(Object.keys(answered).sort()).toEqual(['index', 'reason']);
        expect(error).toBeInstanceOf(JsonPointerSyntaxError);
        expect(Object.keys(error).sort()).toEqual(['index', 'name', 'reason']);
        expect(error.message).toBe(
          new JsonPointerSyntaxError(answered.reason, answered.index).message,
        );
      }
    }
  });
});

describe('a refusal of any text', () => {
  /** Texts of the secret's characters with the characters a pointer and a fragment judge. */
  function texts(count: number, seed: number): string[] {
    const next = generator(seed);
    const alphabet = [...Array.from(`${SECRET}/~% #01F`), '\ud800', '\u00e9'];
    return Array.from({ length: count }, () =>
      Array.from({ length: 1 + next(16) }, () => alphabet[next(alphabet.length)] ?? '').join(''),
    );
  }

  it('says the same as the error made of its reason and index alone', () => {
    let refused = 0;
    for (const text of texts(5000, 31)) {
      const inputs: (string | Uint8Array)[] = [text];
      // A lone surrogate has no UTF-8, and the alphabet holds no half that pairs with it.
      if (!text.includes('\ud800')) inputs.push(utf8(text));
      for (const input of inputs) {
        for (const { parse, refusal } of [POINTER, FRAGMENT, POINTER_PARSER, FRAGMENT_PARSER]) {
          const answered = refusal(input);
          if (answered === undefined || 'constraint' in answered) continue;
          refused++;
          const error = thrown(() => parse(input));
          expect(error.message).toBe(
            new JsonPointerSyntaxError(answered.reason, answered.index).message,
          );
        }
      }
    }
    expect(refused).toBeGreaterThan(10_000);
  });
});
