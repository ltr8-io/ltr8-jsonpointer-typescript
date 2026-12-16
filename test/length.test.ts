import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  isValidJsonPointer,
  isValidJsonPointerFragment,
  jsonPointerChild,
  JsonPointerConstraintError,
  jsonPointerFragment,
  jsonPointerFragmentParser,
  jsonPointerFragmentRefusal,
  jsonPointerFromTokens,
  jsonPointerParser,
  jsonPointerRefusal,
  JsonPointerSyntaxError,
  parseJsonPointer,
  parseJsonPointerFragment,
  tryParseJsonPointer,
  tryParseJsonPointerFragment,
  type JsonPointerParser,
} from '../src/index.js';
import { NOT_TEXTS, utf8 } from './support.js';

/**
 * A text's length is judged before the text is, in code points, by the plain reads of each form
 * at its default and by a parser at the lengths it was made with.
 */

type Reads = Omit<JsonPointerParser, 'options'>;

/** The plain reads of a pointer's text. */
const PLAIN: Reads = {
  parse: parseJsonPointer,
  tryParse: tryParseJsonPointer,
  isValid: isValidJsonPointer,
  refusal: jsonPointerRefusal,
};

/** Each form: the plain reads of it, what makes a parser of it, and its two bounds. */
const FORMS: readonly (readonly [
  name: string,
  plain: Reads,
  parser: typeof jsonPointerParser,
  usual: number,
  most: number,
])[] = [
  ['a pointer', PLAIN, jsonPointerParser, 1024, 8192],
  [
    'a fragment',
    {
      parse: parseJsonPointerFragment,
      tryParse: tryParseJsonPointerFragment,
      isValid: isValidJsonPointerFragment,
      refusal: jsonPointerFragmentRefusal,
    },
    jsonPointerFragmentParser,
    8192,
    65_536,
  ],
];

/** A text of `length` characters of ASCII, a pointer and a fragment alike. */
function ofLength(length: number): string {
  return `/${'a'.repeat(length - 1)}`;
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** Holds each read to refusing `text` for `constraint`, with the `bound` it was held to. */
function expectRefused(
  reads: Reads,
  text: string | Uint8Array,
  constraint: string,
  bound: number,
): void {
  const answered = reads.refusal(text);
  expect(answered).toStrictEqual({ constraint, bound });
  expect(Object.isFrozen(answered)).toBe(true);
  expect(reads.tryParse(text)).toBeUndefined();
  expect(reads.isValid(text)).toBe(false);
  const error = thrownBy(() => reads.parse(text));
  expect(error).toBeInstanceOf(JsonPointerConstraintError);
  expect(error).toBeInstanceOf(RangeError);
  expect(error).toMatchObject({ name: 'JsonPointerConstraintError', constraint, bound });
  expect(error).not.toHaveProperty('index');
}

describe.each(FORMS)('the length of %s', (_, plain, parserOf, usual, most) => {
  it('is at most the default where no other is given', () => {
    for (const reads of [plain, parserOf(), parserOf({})]) {
      expect(reads.parse(ofLength(usual))).toBe(ofLength(usual));
      expect(reads.parse(utf8(ofLength(usual)))).toBe(ofLength(usual));
      for (const text of [ofLength(usual + 1), 'x'.repeat(usual + 1), ofLength(1 << 20)]) {
        expectRefused(reads, text, 'MAX_LENGTH', usual);
        expectRefused(reads, utf8(text), 'MAX_LENGTH', usual);
      }
      expect(thrownBy(() => reads.parse('x'.repeat(usual)))).toBeInstanceOf(JsonPointerSyntaxError);
    }
    expect(parserOf().options).toStrictEqual({ maxLength: usual });
  });

  it('is raised to the greatest a parser takes, and no further', () => {
    const parser = parserOf({ maxLength: most });
    expect(parser.parse(ofLength(most))).toBe(ofLength(most));
    expectRefused(parser, ofLength(most + 1), 'MAX_LENGTH', most);
    for (const option of ['maxLength', 'minLength']) {
      expect(thrownBy(() => parserOf({ [option]: most + 1 }))).toEqual(
        new RangeError(`${option} must be an integer of 0 to ${String(most)}`),
      );
    }
  });

  it('is at least the least given, judged first', () => {
    const parser = parserOf({ minLength: 3, maxLength: 4 });
    expect(parser.options).toStrictEqual({ minLength: 3, maxLength: 4 });
    for (const text of ['', '/a', 'x', '%']) {
      expectRefused(parser, text, 'MIN_LENGTH', 3);
      expectRefused(parser, utf8(text), 'MIN_LENGTH', 3);
    }
    expect(parser.parse('/ab')).toBe('/ab');
    expect(parser.parse('/abc')).toBe('/abc');
    expectRefused(parser, '/abcd', 'MAX_LENGTH', 4);
    expect(parser.refusal('xxx')).toMatchObject({ index: 0 });
  });

  it('may be held to nothing but the empty text', () => {
    const parser = parserOf({ maxLength: 0 });
    expect(parser.parse('')).toBe('');
    expectRefused(parser, '/', 'MAX_LENGTH', 0);
    expect(parserOf({ minLength: -0 }).options.minLength).toBe(0);
  });

  it('makes no parser where it is out of range, or admits no text', () => {
    for (const option of ['minLength', 'maxLength']) {
      for (const value of [-1, 0.5, NaN, Infinity, -Infinity]) {
        const error = thrownBy(() => parserOf({ [option]: value }));
        expect(error, String(value)).toBeInstanceOf(RangeError);
        expect(error, String(value)).not.toBeInstanceOf(JsonPointerConstraintError);
      }
      for (const value of ['5', 5n, null, true, {}]) {
        expect(thrownBy(() => parserOf({ [option]: value }))).toBeInstanceOf(TypeError);
      }
    }
    expect(thrownBy(() => parserOf({ minLength: usual + 1 }))).toEqual(
      new RangeError(
        `minLength, ${String(usual + 1)}, is above maxLength, ${String(usual)}, and no text is of both`,
      ),
    );
    expect(parserOf({ minLength: usual }).isValid(ofLength(usual))).toBe(true);
    for (const options of [null, 5, 'all']) {
      expect(() => parserOf(options as unknown as object)).toThrow(TypeError);
    }
  });

  it('is stated by the message, with nothing of the text', () => {
    expect(thrownBy(() => plain.parse(ofLength(usual + 1)))).toMatchObject({
      message: `the text is longer than maxLength, ${String(usual)} code points`,
    });
    expect(thrownBy(() => parserOf({ minLength: 5 }).parse('/a'))).toMatchObject({
      message: 'the text is shorter than minLength, 5 code points',
    });
  });

  it('is asked apart from the parser, which is frozen', () => {
    const parser = parserOf({ maxLength: 2 });
    expect(Object.isFrozen(parser)).toBe(true);
    expect(Object.isFrozen(parser.options)).toBe(true);
    const { parse, tryParse, isValid, refusal } = parser;
    expect(parse('/a')).toBe('/a');
    expect(tryParse('/ab')).toBeUndefined();
    expect(isValid('/a')).toBe(true);
    expect(refusal('/ab')).toEqual({ constraint: 'MAX_LENGTH', bound: 2 });
  });

  it('is of a text: what is none is answered as the plain reads answer it', () => {
    for (const value of NOT_TEXTS) {
      const text = value as string;
      for (const reads of [plain, parserOf()]) {
        expect(() => reads.parse(text)).toThrow(new TypeError(NOT_A_TEXT));
        expect(() => reads.refusal(text)).toThrow(new TypeError(NOT_A_TEXT));
        expect(reads.tryParse(text)).toBeUndefined();
        expect(reads.isValid(text)).toBe(false);
      }
    }
  });
});

const NOT_A_TEXT = 'text must be a string or a Uint8Array';

describe('a length in code points', () => {
  it('is that of the text as it is written, a pair and a lone surrogate each counting one', () => {
    for (const [text, codePoints] of [
      ['/\u007f', 2],
      ['/\u0080', 2],
      ['/\u07ff', 2],
      ['/\u0800', 2],
      ['/\uffff', 2],
      ['/\u{10000}', 2],
      ['/\u{10ffff}', 2],
      ['/\ud800', 2],
      ['/\udfff', 2],
      ['/\udc00\ud800', 3],
      // Of the bound itself, below, before its last character.
      ['/\u0080a', 3],
      ['/~0', 3],
      ['/%C3%A9', 7],
    ] as const) {
      const said = JSON.stringify(text);
      const at = jsonPointerParser({ minLength: codePoints, maxLength: codePoints }).refusal(text);
      expect(at ?? { reason: 'none' }, said).toHaveProperty('reason');
      expect(jsonPointerParser({ maxLength: codePoints - 1 }).refusal(text), said).toEqual({
        constraint: 'MAX_LENGTH',
        bound: codePoints - 1,
      });
      expect(jsonPointerParser({ minLength: codePoints + 1 }).refusal(text), said).toEqual({
        constraint: 'MIN_LENGTH',
        bound: codePoints + 1,
      });
    }
  });

  it('admits a text longer in UTF-8 bytes than the bound, and refuses one longer in code points', () => {
    const parser = jsonPointerParser({ maxLength: 4 });
    for (const text of ['/\u20ac\u20ac\u20ac', '/\u{1f600}\u{1f600}\u{1f600}']) {
      expect(parser.parse(text)).toBe(text);
      expect(parser.parse(utf8(text))).toBe(text);
    }
    for (const text of ['/\u20ac\u20ac\u20ac\u20ac', '/\u{1f600}\u{1f600}\u{1f600}\u{1f600}']) {
      expectRefused(parser, text, 'MAX_LENGTH', 4);
      expectRefused(parser, utf8(text), 'MAX_LENGTH', 4);
    }
    expectRefused(jsonPointerParser({ minLength: 3 }), '/\u{1f600}', 'MIN_LENGTH', 3);
    expectRefused(jsonPointerParser({ minLength: 3 }), utf8('/\u{1f600}'), 'MIN_LENGTH', 3);
  });

  it('is of the default as the figure, of characters of any width', () => {
    const most = `/${'\u20ac'.repeat(1023)}`;
    expect(parseJsonPointer(most)).toBe(most);
    expect(parseJsonPointer(utf8(most))).toBe(most);
    expectRefused(PLAIN, `${most}\u20ac`, 'MAX_LENGTH', 1024);
    expectRefused(PLAIN, utf8(`${most}\u20ac`), 'MAX_LENGTH', 1024);
  });

  it('is that of the text octets encode in UTF-8, a maximal subpart that is not UTF-8 counting one', () => {
    const text = utf8('/\u20ac');
    expect(jsonPointerParser({ maxLength: 2 }).parse(text)).toBe('/\u20ac');
    expect(jsonPointerParser({ maxLength: 1 }).refusal(text)).toEqual({
      constraint: 'MAX_LENGTH',
      bound: 1,
    });
    for (const [octets, codePoints] of [
      // An encoded surrogate is three subparts.
      [[0x2f, 0xed, 0xa0, 0x80], 4],
      // A sequence cut short is one.
      [[0x2f, 0xf0, 0x9f, 0x98], 2],
      [[0x2f, 0xf0, 0x9f, 0x98, 0x61], 3],
      [[0x2f, 0xff, 0xfe], 3],
    ] as const) {
      const said = JSON.stringify(octets);
      const bytes = Uint8Array.from(octets);
      expect(
        jsonPointerParser({ minLength: codePoints, maxLength: codePoints }).refusal(bytes),
        said,
      ).toEqual({
        reason: 'ENCODING',
        index: 1,
      });
      expect(jsonPointerParser({ maxLength: codePoints - 1 }).refusal(bytes), said).toEqual({
        constraint: 'MAX_LENGTH',
        bound: codePoints - 1,
      });
      expect(jsonPointerParser({ minLength: codePoints + 1 }).refusal(bytes), said).toEqual({
        constraint: 'MIN_LENGTH',
        bound: codePoints + 1,
      });
    }
  });

  it('is of a fragment as it is written, before its characters are judged', () => {
    for (const text of ['/\u20ac', utf8('/\u20ac')]) {
      expect(jsonPointerFragmentParser({ maxLength: 2 }).refusal(text)).toEqual({
        reason: 'CHARACTER',
        index: 1,
      });
      expect(jsonPointerFragmentParser({ maxLength: 1 }).refusal(text)).toEqual({
        constraint: 'MAX_LENGTH',
        bound: 1,
      });
    }
  });
});

describe('what is not read', () => {
  it('is not bounded', () => {
    const token = 'a'.repeat(100_000);
    const pointer = jsonPointerFromTokens([token]);
    expect(pointer).toHaveLength(100_001);
    expect(jsonPointerChild(pointer, token)).toHaveLength(200_002);
    expect(jsonPointerFragment(pointer)).toHaveLength(100_001);
  });
});

describe('README.md', () => {
  it('states the bounds the library holds', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const rows = [
      ...readme.matchAll(
        /^\| A (pointer|URI fragment) +\| ([\d,]+) +\| ([\d,]+) +\| Code points/gmu,
      ),
    ].map(([, form, ...bounds]) => [form, ...bounds.map((n) => Number(n.replace(',', '')))]);
    expect(rows).toEqual([
      ['pointer', 1024, 8192],
      ['URI fragment', 8192, 65_536],
    ]);
    expect(readme).toContain('is longer than maxLength, 1024 code points');
  });
});
