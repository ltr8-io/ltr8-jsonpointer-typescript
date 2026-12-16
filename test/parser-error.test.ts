import { describe, expect, it } from 'vitest';
import {
  isJsonPointerParserError,
  isValidJsonPointer,
  isValidJsonPointerFragment,
  JsonPointerConstraintError,
  jsonPointerFragmentParser,
  jsonPointerFragmentRefusal,
  jsonPointerParser,
  type JsonPointerParserError,
  jsonPointerRefusal,
  JsonPointerSyntaxError,
  parseJsonPointer,
  parseJsonPointerFragment,
  tryParseJsonPointer,
  tryParseJsonPointerFragment,
} from '../src/index.js';
import { utf8 } from './support.js';

/**
 * Every refusal of a read is one of the kinds of `JsonPointerParserError`, each keeping its host
 * superclass, and `isJsonPointerParserError` tells them from every other value. Every constraint
 * is a length, and carries the `bound` it held the text to.
 */

function thrown(read: () => unknown): unknown {
  try {
    read();
  } catch (e) {
    return e;
  }
  throw new Error('nothing was thrown');
}

/** What a caller writes over the union: `instanceof` narrows it to each kind. */
function said(error: JsonPointerParserError): string {
  if (error instanceof JsonPointerSyntaxError) return `${error.reason} ${String(error.index)}`;
  return `${error.constraint} ${String(error.bound)}`;
}

describe('a syntax refusal', () => {
  it.each(['a', utf8('a')])(
    'is a JsonPointerSyntaxError, a SyntaxError, through every entry point: %j',
    (text) => {
      for (const parse of [parseJsonPointer, parseJsonPointerFragment]) {
        const error = thrown(() => parse(text));
        expect(error).toBeInstanceOf(JsonPointerSyntaxError);
        expect(error).toBeInstanceOf(SyntaxError);
        expect(isJsonPointerParserError(error)).toBe(true);
        expect(said(error as JsonPointerParserError)).toBe('START 0');
      }
      for (const parser of [jsonPointerParser({ maxLength: 8 }), jsonPointerFragmentParser()]) {
        expect(thrown(() => parser.parse(text))).toBeInstanceOf(JsonPointerSyntaxError);
        expect(parser.tryParse(text)).toBeUndefined();
        expect(parser.isValid(text)).toBe(false);
        expect(parser.refusal(text)).toStrictEqual({ reason: 'START', index: 0 });
      }
      expect(tryParseJsonPointer(text)).toBeUndefined();
      expect(tryParseJsonPointerFragment(text)).toBeUndefined();
      expect(isValidJsonPointer(text)).toBe(false);
      expect(isValidJsonPointerFragment(text)).toBe(false);
      expect(jsonPointerRefusal(text)).toStrictEqual({ reason: 'START', index: 0 });
      expect(jsonPointerFragmentRefusal(text)).toStrictEqual({ reason: 'START', index: 0 });
    },
  );
});

describe('a constraint refusal', () => {
  const CASES = [
    [{ minLength: 5 }, '/ab', 'MIN_LENGTH', 5],
    [{ maxLength: 2 }, '/ab', 'MAX_LENGTH', 2],
  ] as const;

  it.each(CASES)(
    'by %j is a JsonPointerConstraintError, a RangeError, with its bound, of a text and of octets',
    (options, pointer, constraint, bound) => {
      const expected = { constraint, bound };
      for (const parser of [jsonPointerParser(options), jsonPointerFragmentParser(options)]) {
        for (const text of [pointer, utf8(pointer)]) {
          const error = thrown(() => parser.parse(text));
          expect(error).toBeInstanceOf(JsonPointerConstraintError);
          expect(error).toBeInstanceOf(RangeError);
          expect(isJsonPointerParserError(error)).toBe(true);
          expect(error).toMatchObject(expected);
          expect(said(error as JsonPointerParserError)).toBe(`${constraint} ${String(bound)}`);
          expect(parser.refusal(text)).toStrictEqual(expected);
          expect(parser.tryParse(text)).toBeUndefined();
          expect(parser.isValid(text)).toBe(false);
        }
      }
    },
  );

  it('past the default carries the default as its bound, of a pointer and of a fragment', () => {
    for (const [parse, refusal, bound] of [
      [parseJsonPointer, jsonPointerRefusal, 1024],
      [parseJsonPointerFragment, jsonPointerFragmentRefusal, 8192],
    ] as const) {
      const text = `/${'a'.repeat(bound)}`;
      const expected = { constraint: 'MAX_LENGTH', bound };
      expect(refusal(text)).toStrictEqual(expected);
      expect(thrown(() => parse(text))).toMatchObject(expected);
    }
    expect(tryParseJsonPointer(`/${'a'.repeat(1024)}`)).toBeUndefined();
    expect(isValidJsonPointerFragment(`/${'a'.repeat(8192)}`)).toBe(false);
  });

  it('has no bound where it is made without one', () => {
    expect('bound' in new JsonPointerConstraintError('MAX_LENGTH')).toBe(false);
    expect(new JsonPointerConstraintError('MIN_LENGTH', 3).bound).toBe(3);
  });
});

describe('isJsonPointerParserError', () => {
  it('is false for every other value, and never throws', () => {
    const others: unknown[] = [
      new Error('x'),
      new RangeError('x'),
      new SyntaxError('x'),
      thrown(() => parseJsonPointer(42 as unknown as string)),
      thrown(() => jsonPointerParser({ maxLength: -1 })),
      jsonPointerRefusal('a'),
      'JsonPointerSyntaxError',
      0,
      null,
      undefined,
    ];
    for (const other of others) expect(isJsonPointerParserError(other)).toBe(false);
  });
});
