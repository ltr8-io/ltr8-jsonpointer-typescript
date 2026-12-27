import { describe, expect, it } from 'vitest';
import {
  isJsonPointerParserError,
  JsonPointerConstraintError,
  jsonPointerFormat,
  type JsonPointerParserError,
  JsonPointerSyntaxError,
} from '../src/index.js';
import { utf8, FRAGMENT, POINTER, fragmentFormat, refusalOf } from './support.js';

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
      for (const parse of [POINTER.read, FRAGMENT.read]) {
        const error = thrown(() => parse(text));
        expect(error).toBeInstanceOf(JsonPointerSyntaxError);
        expect(error).toBeInstanceOf(SyntaxError);
        expect(isJsonPointerParserError(error)).toBe(true);
        expect(said(error as JsonPointerParserError)).toBe('START 0');
      }
      for (const parser of [jsonPointerFormat({ maxLength: 8 }), fragmentFormat()]) {
        expect(thrown(() => parser.read(text))).toBeInstanceOf(JsonPointerSyntaxError);
        expect(parser.tryRead(text)).toBeUndefined();
        expect(parser.isValid(text)).toBe(false);
        expect(refusalOf(parser, text)).toStrictEqual({ reason: 'START', index: 0 });
      }
      expect(POINTER.tryRead(text)).toBeUndefined();
      expect(FRAGMENT.tryRead(text)).toBeUndefined();
      expect(POINTER.isValid(text)).toBe(false);
      expect(FRAGMENT.isValid(text)).toBe(false);
      expect(refusalOf(POINTER, text)).toStrictEqual({ reason: 'START', index: 0 });
      expect(refusalOf(FRAGMENT, text)).toStrictEqual({ reason: 'START', index: 0 });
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
      for (const parser of [jsonPointerFormat(options), fragmentFormat(options)]) {
        for (const text of [pointer, utf8(pointer)]) {
          const error = thrown(() => parser.read(text));
          expect(error).toBeInstanceOf(JsonPointerConstraintError);
          expect(error).toBeInstanceOf(RangeError);
          expect(isJsonPointerParserError(error)).toBe(true);
          expect(error).toMatchObject(expected);
          expect(said(error as JsonPointerParserError)).toBe(`${constraint} ${String(bound)}`);
          expect(refusalOf(parser, text)).toStrictEqual(expected);
          expect(parser.tryRead(text)).toBeUndefined();
          expect(parser.isValid(text)).toBe(false);
        }
      }
    },
  );

  it('past the default carries the default as its bound, of a pointer and of a fragment', () => {
    for (const [parse, refusal, bound] of [
      [POINTER.read, (text: string | Uint8Array) => refusalOf(POINTER, text), 1024],
      [FRAGMENT.read, (text: string | Uint8Array) => refusalOf(FRAGMENT, text), 8192],
    ] as const) {
      const text = `/${'a'.repeat(bound)}`;
      const expected = { constraint: 'MAX_LENGTH', bound };
      expect(refusal(text)).toStrictEqual(expected);
      expect(thrown(() => parse(text))).toMatchObject(expected);
    }
    expect(POINTER.tryRead(`/${'a'.repeat(1024)}`)).toBeUndefined();
    expect(FRAGMENT.isValid(`/${'a'.repeat(8192)}`)).toBe(false);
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
      thrown(() => POINTER.read(42 as unknown as string)),
      thrown(() => jsonPointerFormat({ maxLength: -1 })),
      refusalOf(POINTER, 'a'),
      'JsonPointerSyntaxError',
      0,
      null,
      undefined,
    ];
    for (const other of others) expect(isJsonPointerParserError(other)).toBe(false);
  });
});
