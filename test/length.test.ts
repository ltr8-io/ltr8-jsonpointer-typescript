import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
 * A text's length is judged before the text is, in UTF-8 bytes, by the plain reads of each form
 * at its default and by a parser at the lengths it was made with.
 */

type Reads = Omit<JsonPointerParser, 'options'>;

/** Each form: the plain reads of it, what makes a parser of it, and its two limits. */
const FORMS: readonly (readonly [
  name: string,
  plain: Reads,
  parser: typeof jsonPointerParser,
  usual: number,
  most: number,
])[] = [
  [
    'a pointer',
    {
      parse: parseJsonPointer,
      tryParse: tryParseJsonPointer,
      isValid: isValidJsonPointer,
      refusal: jsonPointerRefusal,
    },
    jsonPointerParser,
    1024,
    8192,
  ],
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

/** Holds each read to refusing `text` for `constraint`. */
function expectRefused(reads: Reads, text: string | Uint8Array, constraint: string): void {
  const answered = reads.refusal(text);
  expect(answered).toStrictEqual({ constraint });
  expect(Object.isFrozen(answered)).toBe(true);
  expect(reads.tryParse(text)).toBeUndefined();
  expect(reads.isValid(text)).toBe(false);
  const error = thrownBy(() => reads.parse(text));
  expect(error).toBeInstanceOf(JsonPointerConstraintError);
  expect(error).toBeInstanceOf(RangeError);
  expect(error).toMatchObject({ name: 'JsonPointerConstraintError', constraint });
  expect(error).not.toHaveProperty('index');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(FORMS)('the length of %s', (_, plain, parserOf, usual, most) => {
  it('is at most the default where no other is given', () => {
    for (const reads of [plain, parserOf(), parserOf({})]) {
      expect(reads.parse(ofLength(usual))).toBe(ofLength(usual));
      expect(reads.parse(utf8(ofLength(usual)))).toBe(ofLength(usual));
      for (const text of [ofLength(usual + 1), 'x'.repeat(usual + 1), ofLength(1 << 20)]) {
        expectRefused(reads, text, 'MAX_LENGTH');
        expectRefused(reads, utf8(text), 'MAX_LENGTH');
      }
      expect(thrownBy(() => reads.parse('x'.repeat(usual)))).toBeInstanceOf(JsonPointerSyntaxError);
    }
    expect(parserOf().options).toStrictEqual({ maxLength: usual });
  });

  it('is raised to the greatest a parser takes, and no further', () => {
    const parser = parserOf({ maxLength: most });
    expect(parser.parse(ofLength(most))).toBe(ofLength(most));
    expectRefused(parser, ofLength(most + 1), 'MAX_LENGTH');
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
      expectRefused(parser, text, 'MIN_LENGTH');
      expectRefused(parser, utf8(text), 'MIN_LENGTH');
    }
    expect(parser.parse('/ab')).toBe('/ab');
    expect(parser.parse('/abc')).toBe('/abc');
    expectRefused(parser, '/abcd', 'MAX_LENGTH');
    expect(parser.refusal('xxx')).toMatchObject({ index: 0 });
  });

  it('may be held to nothing but the empty text', () => {
    const parser = parserOf({ maxLength: 0 });
    expect(parser.parse('')).toBe('');
    expectRefused(parser, '/', 'MAX_LENGTH');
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

  it('is stated by the message, with no more of the text than any refusal quotes', () => {
    expect(thrownBy(() => plain.parse(ofLength(usual + 1)))).toMatchObject({
      message: `"/${'a'.repeat(39)}..." is longer than maxLength, ${String(usual)} UTF-8 bytes`,
    });
    expect(thrownBy(() => parserOf({ minLength: 5 }).parse('/a'))).toMatchObject({
      message: '"/a" is shorter than minLength, 5 UTF-8 bytes',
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
    expect(refusal('/ab')).toEqual({ constraint: 'MAX_LENGTH' });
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

describe('a length in UTF-8 bytes', () => {
  it('is that of the text as it is written, a lone surrogate counting three', () => {
    for (const [text, bytes] of [
      ['/\u007f', 2],
      ['/\u0080', 3],
      ['/߿', 3],
      ['/ࠀ', 4],
      ['/￿', 4],
      ['/\u{10000}', 5],
      ['/\u{10ffff}', 5],
      ['/\ud800', 4],
      ['/\udfff', 4],
      ['/\udc00\ud800', 7],
      // Of the limit itself, below, before its last character.
      ['/\u0080a', 4],
      ['/~0', 3],
      ['/%C3%A9', 7],
    ] as const) {
      const said = JSON.stringify(text);
      const at = jsonPointerParser({ minLength: bytes, maxLength: bytes }).refusal(text);
      expect(at ?? { reason: 'none' }, said).toHaveProperty('reason');
      expect(jsonPointerParser({ maxLength: bytes - 1 }).refusal(text), said).toEqual({
        constraint: 'MAX_LENGTH',
      });
      expect(jsonPointerParser({ minLength: bytes + 1 }).refusal(text), said).toEqual({
        constraint: 'MIN_LENGTH',
      });
    }
  });

  it('is the count of octets, where the text is octets', () => {
    const text = utf8('/€');
    expect(jsonPointerParser({ maxLength: 4 }).parse(text)).toBe('/€');
    expect(jsonPointerParser({ maxLength: 3 }).refusal(text)).toEqual({ constraint: 'MAX_LENGTH' });
  });

  it('is counted only where the units do not tell, and no further than the limit', () => {
    const point = vi.spyOn(String.prototype, 'codePointAt');
    const looks = (text: string): number => {
      point.mockClear();
      jsonPointerRefusal(text);
      return point.mock.calls.length;
    };
    expect(looks('€'.repeat(341))).toBe(0);
    expect(looks('€'.repeat(1025))).toBe(0);
    expect(looks('€'.repeat(1024))).toBe(342);
  });
});

describe('what is not read', () => {
  it('is not limited', () => {
    const token = 'a'.repeat(100_000);
    const pointer = jsonPointerFromTokens([token]);
    expect(pointer).toHaveLength(100_001);
    expect(jsonPointerChild(pointer, token)).toHaveLength(200_002);
    expect(jsonPointerFragment(pointer)).toHaveLength(100_001);
  });
});

describe('README.md', () => {
  it('states the limits the library holds', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const rows = [
      ...readme.matchAll(
        /^\| A (pointer|URI fragment) +\| ([\d,]+) +\| ([\d,]+) +\| UTF-8 bytes/gmu,
      ),
    ].map(([, form, ...limits]) => [form, ...limits.map((n) => Number(n.replace(',', '')))]);
    expect(rows).toEqual([
      ['pointer', 1024, 8192],
      ['URI fragment', 8192, 65_536],
    ]);
    expect(readme).toContain('is longer than maxLength, 1024 UTF-8 bytes');
  });
});
