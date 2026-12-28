import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  FRAGMENT_JSON_POINTER_FORMAT,
  JSON_POINTER_READ_REFUSAL,
  JSON_POINTER_WRITE_REFUSAL,
  JsonPointerConstraintError,
  jsonPointerFormat,
  jsonPointerFragment,
  jsonPointerFromTokens,
  JsonPointerSyntaxError,
  JsonPointerTextError,
  jsonPointerTokens,
  STANDARD_JSON_POINTER_FORMAT,
  type JsonPointer,
  type JsonPointerFormat,
  type JsonPointerReadRefusal,
  type JsonPointerValue,
  type JsonPointerWriteRefusal,
} from '../src/index.js';
import { generator, refusalOf, utf8 } from './support.js';

/**
 * The format: each read and write of each form, of a string and of octets, whole and as a range;
 * what a caller's refusal is handed; the write rule; and the checks of its options.
 */

const TEXT = STANDARD_JSON_POINTER_FORMAT;
const FRAGMENT = FRAGMENT_JSON_POINTER_FORMAT;

const TOKENS: JsonPointerValue<readonly string[]> = {
  start: () => [],
  token: (tokens, token) => [...tokens, token],
};

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('nothing was thrown');
}

/** A caller's error, which carries what its refusal was handed. */
class Handed extends Error {
  constructor(readonly args: readonly unknown[]) {
    super('refused');
  }
}

/** A read refusal that answers a {@link Handed} of what each method is handed. */
const HANDING_READ: JsonPointerReadRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
};

const HANDING_WRITE: JsonPointerWriteRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
  unwritable: (...args) => new Handed(['unwritable', ...args]),
};

/** A refusal that fails the test where it is called. */
const NEVER_READ: JsonPointerReadRefusal = {
  syntax: () => {
    throw new Error('the read refusal was called');
  },
  length: () => {
    throw new Error('the read refusal was called');
  },
};

describe('the format of no option', () => {
  it('is of each form, its options those in force', () => {
    expect(TEXT.options).toStrictEqual({ form: 'TEXT', minLength: 0, maxLength: 1024 });
    expect(FRAGMENT.options).toStrictEqual({ form: 'FRAGMENT', minLength: 0, maxLength: 8192 });
    expect(jsonPointerFormat().options).toStrictEqual(TEXT.options);
    expect(jsonPointerFormat({}).options).toStrictEqual(TEXT.options);
  });

  it('is frozen, as its options are, and reads as one made again from them', () => {
    for (const format of [TEXT, FRAGMENT, jsonPointerFormat({ minLength: 2, maxLength: 9 })]) {
      expect(Object.isFrozen(format)).toBe(true);
      expect(Object.isFrozen(format.options)).toBe(true);
      const again = jsonPointerFormat({ ...format.options });
      expect(again.options).toStrictEqual(format.options);
      for (const text of ['', '/a', '/abcdefghij', '/%61', 'x', '/~']) {
        expect(again.tryRead(text)).toBe(format.tryRead(text));
        expect(again.isWritableString(text)).toBe(format.isWritableString(text));
      }
    }
  });

  it('has its functions taken from it and called apart', () => {
    const { read, tryRead, readString, isValid, write, writeParts, writeString } = FRAGMENT;
    expect(read('/a%2Fb')).toBe('/a/b');
    expect(tryRead('#')).toBeUndefined();
    expect(readString('/a%2Fb')).toBe('/a%2Fb');
    expect(isValid('/%7e0')).toBe(true);
    expect(write(TEXT.read('/a b'))).toBe('/a%20b');
    expect(writeParts(['a b'])).toBe('/a%20b');
    expect(writeString('/a%20b')).toBe('/a%20b');
  });
});

describe('the reads', () => {
  it('answer the pointer, the text as given and the fold, of each form', () => {
    expect(TEXT.read('/a~1b/~0')).toBe('/a~1b/~0');
    expect(TEXT.readString('/a~1b/~0')).toBe('/a~1b/~0');
    expect(TEXT.readValue('/a~1b/~0', TOKENS)).toStrictEqual(['a/b', '~']);
    expect(FRAGMENT.read('/%C3%A9/%7E0')).toBe('/\u00e9/~0');
    expect(FRAGMENT.readString('/%c3%a9/%7E0')).toBe('/%c3%a9/%7E0');
    expect(FRAGMENT.readValue('/%C3%A9/%7E0', TOKENS)).toStrictEqual(['\u00e9', '~']);
    expect(FRAGMENT.readValue('', TOKENS)).toStrictEqual([]);
  });

  it('read octets: UTF-8 in the text form, ASCII in the fragment form', () => {
    expect(TEXT.read(utf8('/\u00e9'))).toBe('/\u00e9');
    expect(TEXT.readString(utf8('/\u{1f600}'))).toBe('/\u{1f600}');
    expect(FRAGMENT.read(utf8('/%C3%A9'))).toBe('/\u00e9');
    expect(FRAGMENT.readString(utf8('/%C3%A9'))).toBe('/%C3%A9');
    expect(refusalOf(TEXT, Uint8Array.of(0x2f, 0xc3))).toStrictEqual({
      reason: 'ENCODING',
      index: 1,
    });
    expect(refusalOf(FRAGMENT, utf8('/\u00e9'))).toStrictEqual({ reason: 'CHARACTER', index: 1 });
  });

  it('read a range, each index into the whole text', () => {
    const text = 'xx/a~1b/c~yy';
    expect(TEXT.read(text, 2, 9)).toBe('/a~1b/c');
    expect(TEXT.readString(text, 2, 9)).toBe('/a~1b/c');
    expect(TEXT.readValue(text, TOKENS, 2, 9)).toStrictEqual(['a/b', 'c']);
    expect(TEXT.isValid(text, 2, 9)).toBe(true);
    expect(TEXT.read(text, 2, 2)).toBe('');
    expect(refusalOf(TEXT, text, 2, 10)).toStrictEqual({ reason: 'ESCAPE', index: 9 });
    expect(refusalOf(TEXT, text, 3, 9)).toStrictEqual({ reason: 'START', index: 3 });
    const octets = utf8('\u00e9/\u00e9~2');
    expect(TEXT.read(octets, 2, 5)).toBe('/\u00e9');
    expect(refusalOf(TEXT, octets, 2, 7)).toStrictEqual({ reason: 'ESCAPE', index: 5 });
    expect(refusalOf(TEXT, octets, 3, 5)).toStrictEqual({ reason: 'START', index: 3 });
    expect(refusalOf(TEXT, octets, 4, 6)).toStrictEqual({ reason: 'ENCODING', index: 4 });
    expect(FRAGMENT.read('##/%41##', 2, 6)).toBe('/A');
    expect(refusalOf(FRAGMENT, '##/%4##', 2, 5)).toStrictEqual({ reason: 'PERCENT', index: 3 });
  });

  it('hold a range to its own length', () => {
    const format = jsonPointerFormat({ minLength: 2, maxLength: 3 });
    const text = '/a/bc/d';
    expect(format.read(text, 0, 2)).toBe('/a');
    expect(format.read(text, 2, 5)).toBe('/bc');
    expect(refusalOf(format, text, 0, 1)).toStrictEqual({ constraint: 'MIN_LENGTH', bound: 2 });
    expect(refusalOf(format, text, 0, 5)).toStrictEqual({ constraint: 'MAX_LENGTH', bound: 3 });
  });

  it('throw RangeError for a range that is not one of the text, quiet or not', () => {
    for (const [from, to] of [
      [-1, 2],
      [2, 1],
      [0, 3],
      [0.5, 1],
      [0, Number.NaN],
    ] as const) {
      for (const text of ['/a', utf8('/a')]) {
        expect(() => TEXT.read(text, from, to)).toThrow(RangeError);
        expect(() => TEXT.tryRead(text, from, to)).toThrow(RangeError);
        expect(() => TEXT.isValid(text, from, to)).toThrow(RangeError);
        expect(() => TEXT.readString(text, from, to)).toThrow(RangeError);
        expect(() => TEXT.readValue(text, TOKENS, from, to)).toThrow(RangeError);
      }
    }
    expect(TEXT.read('/a/b', 2)).toBe('/b');
  });

  it('agree on every text, quiet or not', () => {
    const next = generator(7);
    const alphabet = [
      '/',
      '~',
      '0',
      '1',
      '2',
      'a',
      '%',
      '4',
      '1',
      'E',
      '#',
      ' ',
      '\u00e9',
      '\u{1f600}',
      '\ud800',
      '\udc00',
    ];
    let accepted = 0;
    for (let n = 0; n < 8000; n++) {
      const text = Array.from({ length: next(9) }, () => alphabet[next(alphabet.length)]).join('');
      for (const format of [TEXT, FRAGMENT, jsonPointerFormat({ maxLength: 4 })]) {
        const refusal = refusalOf(format, text);
        const pointer = format.tryRead(text);
        expect(format.isValid(text)).toBe(refusal === undefined);
        expect(format.isWritableString(text)).toBe(refusal === undefined);
        expect(format.tryReadString(text)).toBe(refusal === undefined ? text : undefined);
        if (refusal === undefined) {
          accepted++;
          expect(pointer).toBe(format.read(text));
          expect(format.readString(text)).toBe(text);
          expect(format.readValue(text, TOKENS)).toStrictEqual(
            jsonPointerTokens(format.read(text)),
          );
        } else {
          expect(pointer).toBeUndefined();
          expect(format.tryReadValue(text, TOKENS)).toBeUndefined();
          expect(refusalOf(format, `!${text}`, 1)).toStrictEqual(
            'index' in refusal ? { ...refusal, index: refusal.index + 1 } : refusal,
          );
        }
      }
    }
    expect(accepted).toBeGreaterThan(2000);
  });

  it('answer what a quiet read of a value that is no text answers: nothing', () => {
    for (const value of [undefined, null, 5, {}, ['/a']]) {
      const text = value as string;
      expect(TEXT.tryRead(text)).toBeUndefined();
      expect(TEXT.tryReadString(text)).toBeUndefined();
      expect(TEXT.tryReadValue(text, TOKENS)).toBeUndefined();
      expect(TEXT.isValid(text)).toBe(false);
      expect(() => TEXT.read(text)).toThrow(TypeError);
      expect(() => TEXT.readString(text)).toThrow(TypeError);
      expect(() => TEXT.readValue(text, TOKENS)).toThrow(TypeError);
    }
  });
});

describe('the value function', () => {
  it('is called once a token, in order, after the whole text is judged', () => {
    const calls: string[] = [];
    const value: JsonPointerValue<number> = {
      start: () => {
        calls.push('start');
        return 0;
      },
      token: (count, token) => {
        calls.push(token);
        return count + 1;
      },
    };
    expect(TEXT.readValue('/a/b~1c/', value)).toBe(3);
    expect(calls).toStrictEqual(['start', 'a', 'b/c', '']);
    calls.length = 0;
    expect(() => TEXT.readValue('/a/b~', value)).toThrow(JsonPointerSyntaxError);
    expect(TEXT.tryReadValue('/a/b~', value)).toBeUndefined();
    expect(calls).toStrictEqual([]);
  });

  it('takes a start of the caller as a closure', () => {
    const document = { a: { b: 7 } };
    const walk: JsonPointerValue<unknown> = {
      start: () => document,
      token: (node, token) => (node as Record<string, unknown>)[token],
    };
    expect(TEXT.readValue('/a/b', walk)).toBe(7);
    expect(TEXT.readValue('', walk)).toBe(document);
  });

  it('answering no value is the caller fault, raised as TypeError, and never a refusal', () => {
    const none: JsonPointerValue<null> = { start: () => null, token: () => null };
    expect(() => TEXT.readValue('/a', none)).toThrow(TypeError);
    const missing: JsonPointerValue<unknown> = { start: () => undefined, token: () => undefined };
    expect(() => TEXT.readValue('/a', missing)).toThrow(TypeError);
    expect(() => TEXT.tryReadValue('', missing)).toThrow(TypeError);
    expect(() => TEXT.readValue('', none)).toThrow(TypeError);
    expect(() => TEXT.tryReadValue('/a', none)).toThrow(TypeError);
    for (const value of [undefined, null, {}, { start: () => 1 }]) {
      expect(() => TEXT.readValue('/a', value as unknown as JsonPointerValue<number>)).toThrow(
        TypeError,
      );
    }
  });
});

describe('the writes', () => {
  it('write a pointer in each form', () => {
    const pointer = TEXT.read('/a b/\u00e9/~0/~1/\u{1f600}');
    expect(TEXT.write(pointer)).toBe(pointer);
    expect(FRAGMENT.write(pointer)).toBe(jsonPointerFragment(pointer));
    expect(FRAGMENT.write(pointer)).toBe('/a%20b/%C3%A9/~0/~1/%F0%9F%98%80');
    expect(TEXT.writeParts(['a/b', '~'])).toBe('/a~1b/~0');
    expect(FRAGMENT.writeParts(['a/b', ' '])).toBe('/a~1b/%20');
    expect(TEXT.writeParts([])).toBe('');
  });

  it('write a text as given, where it is read, in either form', () => {
    expect(FRAGMENT.writeString('/%7e0')).toBe('/%7e0');
    expect(TEXT.writeString('/%7e0')).toBe('/%7e0');
    expect(thrown(() => TEXT.writeString('a'))).toMatchObject({ reason: 'START', index: 0 });
    expect(thrown(() => FRAGMENT.writeString('/ '))).toMatchObject({
      reason: 'CHARACTER',
      index: 1,
    });
  });

  it('refuse a token that holds a lone surrogate, as unwritable and before the length', () => {
    for (const token of ['\ud800', 'a\udc00', '\udc00\ud800']) {
      for (const format of [TEXT, FRAGMENT, jsonPointerFormat({ maxLength: 0 })]) {
        const error = thrown(() => format.writeParts([token]));
        expect(error).toBeInstanceOf(JsonPointerTextError);
        expect(error).toBeInstanceOf(RangeError);
        expect(error).toMatchObject({ name: 'JsonPointerTextError', reason: 'LONE_SURROGATE' });
        expect(format.isWritableParts(['a', token])).toBe(false);
      }
    }
  });

  it('are held to the bounds, the length that of the text in the form', () => {
    const format = jsonPointerFormat({ form: 'FRAGMENT', minLength: 3, maxLength: 6 });
    const pointer = TEXT.read('/\u00e9');
    expect(thrown(() => format.write(pointer))).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 6,
    });
    expect(format.isWritable(pointer)).toBe(false);
    expect(format.write(TEXT.read('/ab'))).toBe('/ab');
    expect(thrown(() => format.writeParts(['a']))).toMatchObject({
      constraint: 'MIN_LENGTH',
      bound: 3,
    });
    expect(format.isWritableParts(['a'])).toBe(false);
    expect(thrown(() => format.writeString('/%41%41'))).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 6,
    });
    expect(TEXT.isWritable(TEXT.read(`/${'a'.repeat(1023)}`))).toBe(true);
    expect(TEXT.isWritableParts(['a'.repeat(1024)])).toBe(false);
  });

  it('refuse by default the two values the hub refuses for max_length, and write them past it', () => {
    // choice-length-limit.pointer.written.1 and choice-length-limit.fragment.written.1, refused for
    // max_length by the defaults at version 3 of the case format, which the suite's reader asks too.
    for (const [format, length, most] of [
      [TEXT, 1024, 8192],
      [FRAGMENT, 8192, 65_536],
    ] as const) {
      const tokens = ['a'.repeat(length)];
      const text = `/${tokens[0] ?? ''}`;
      const pointer = jsonPointerFromTokens(tokens);
      for (const write of [() => format.writeParts(tokens), () => format.write(pointer)]) {
        const error = thrown(write);
        expect(error).toBeInstanceOf(JsonPointerConstraintError);
        expect(error).toMatchObject({ constraint: 'MAX_LENGTH', bound: length, count: length + 1 });
      }
      expect(format.isWritableParts(tokens)).toBe(false);
      expect(format.isWritable(pointer)).toBe(false);
      const wide = jsonPointerFormat({ form: format.options.form, maxLength: most });
      expect(wide.writeParts(tokens)).toBe(text);
      expect(wide.write(pointer)).toBe(text);
      // The text a pointer gives of itself is held to no length.
      expect(format === TEXT ? pointer : jsonPointerFragment(pointer)).toBe(text);
    }
  });

  it('throw TypeError from a write of what is no value, and answer false from a check', () => {
    // A string cast to the brand that is no pointer is the forged value of the right shape.
    for (const value of [undefined, null, 5, {}, ['/a'], 'a', '/~', '/\ud800']) {
      expect(() => TEXT.write(value as JsonPointer)).toThrow(TypeError);
      expect(TEXT.isWritable(value as JsonPointer)).toBe(false);
    }
    for (const tokens of [undefined, null, 5, {}, '/a', [1], [undefined], ['a', null]]) {
      expect(() => TEXT.writeParts(tokens as string[])).toThrow(TypeError);
      expect(TEXT.isWritableParts(tokens as string[])).toBe(false);
    }
    for (const text of [undefined, null, 5, {}, ['/a'], utf8('/a')]) {
      expect(() => TEXT.writeString(text as string)).toThrow(TypeError);
      expect(TEXT.isWritableString(text as string)).toBe(false);
    }
  });
});

describe('the write rule', () => {
  const next = generator(23);
  const pieces = ['a', '~', '/', ' ', '%', '#', '\u00e9', '\u20ac', '\u{1f600}', '', '0', '\u0000'];
  const tokens = (): string[] =>
    Array.from({ length: next(5) }, () =>
      Array.from({ length: next(4) }, () => pieces[next(pieces.length)]).join(''),
    );

  it('reads back what a format writes, as the same pointer', () => {
    for (let n = 0; n < 8000; n++) {
      const parts = tokens();
      const pointer = jsonPointerFromTokens(parts);
      for (const format of [
        TEXT,
        FRAGMENT,
        jsonPointerFormat({ form: 'FRAGMENT', maxLength: 12 }),
      ]) {
        const writable = format.isWritable(pointer);
        expect(format.isWritableParts(parts)).toBe(writable);
        if (!writable) {
          expect(thrown(() => format.write(pointer))).toBeInstanceOf(JsonPointerConstraintError);
          continue;
        }
        const written = format.write(pointer);
        expect(format.writeParts(parts)).toBe(written);
        expect(format.read(written)).toBe(pointer);
        expect(format.readValue(written, TOKENS)).toStrictEqual(parts);
        expect(format.writeString(written)).toBe(written);
      }
    }
  });

  it('writes, of a pointer read, all but where a bound on the length judged another spelling', () => {
    const format = jsonPointerFormat({ form: 'FRAGMENT', minLength: 5 });
    const pointer = format.read('/%61%62');
    expect(pointer).toBe('/ab');
    expect(format.isWritable(pointer)).toBe(false);
    expect(format.writeString('/%61%62')).toBe('/%61%62');
    const short = jsonPointerFormat({ form: 'FRAGMENT', maxLength: 3 });
    const wide = TEXT.read('/\u00e9');
    expect(short.isValid(FRAGMENT.write(wide))).toBe(false);
  });
});

describe('a refusal of the caller', () => {
  it('of a read is handed the very text, its range, the format and why', () => {
    const format = jsonPointerFormat({ maxLength: 6, readRefusal: HANDING_READ });
    const text = 'zz/a~2zz';
    const syntax = thrown(() => format.read(text, 2, 6)) as Handed;
    expect(syntax.args).toStrictEqual(['syntax', text, 2, 6, format, 'ESCAPE', 4]);
    expect(syntax.args[1]).toBe(text);
    const octets = utf8('/abcdefg');
    const length = thrown(() => format.readString(octets)) as Handed;
    expect(length.args).toStrictEqual(['length', octets, 0, 8, format, 'MAX_LENGTH', 8, 6]);
    expect(length.args[1]).toBe(octets);
    const wide = '/\u{1f600}\u{1f600}\u{1f600}\u{1f600}\u{1f600}\u{1f600}';
    expect((thrown(() => format.readValue(wide, TOKENS)) as Handed).args).toStrictEqual([
      'length',
      wide,
      0,
      13,
      format,
      'MAX_LENGTH',
      7,
      6,
    ]);
    const ranged = thrown(() => format.read(`[${wide}]`, 1, 14)) as Handed;
    expect(ranged.args).toStrictEqual(['length', `[${wide}]`, 1, 14, format, 'MAX_LENGTH', 7, 6]);
    const least = jsonPointerFormat({ minLength: 3, readRefusal: HANDING_READ });
    expect((thrown(() => least.read('/a')) as Handed).args).toStrictEqual([
      'length',
      '/a',
      0,
      2,
      least,
      'MIN_LENGTH',
      2,
      3,
    ]);
  });

  it('of a read is never called by a quiet read or a check', () => {
    const format = jsonPointerFormat({ maxLength: 2, readRefusal: NEVER_READ });
    for (const text of ['/abc', 'x', '/~']) {
      expect(format.tryRead(text)).toBeUndefined();
      expect(format.tryReadString(text)).toBeUndefined();
      expect(format.tryReadValue(text, TOKENS)).toBeUndefined();
      expect(format.isValid(text)).toBe(false);
      expect(format.isWritableString(text)).toBe(false);
    }
  });

  it('of a write is handed the caller text, or no text of a length, or nothing of a value', () => {
    const format = jsonPointerFormat({
      form: 'FRAGMENT',
      maxLength: 4,
      writeRefusal: HANDING_WRITE,
    });
    const text = '/a b';
    expect((thrown(() => format.writeString(text)) as Handed).args).toStrictEqual([
      'syntax',
      text,
      format,
      'CHARACTER',
      2,
    ]);
    expect((thrown(() => format.writeString('/%61%62')) as Handed).args).toStrictEqual([
      'length',
      format,
      'MAX_LENGTH',
      7,
      4,
    ]);
    expect((thrown(() => format.write(TEXT.read('/\u00e9'))) as Handed).args).toStrictEqual([
      'length',
      format,
      'MAX_LENGTH',
      7,
      4,
    ]);
    expect((thrown(() => format.writeParts(['abcd'])) as Handed).args).toStrictEqual([
      'length',
      format,
      'MAX_LENGTH',
      5,
      4,
    ]);
    expect((thrown(() => format.writeParts(['\ud800'])) as Handed).args).toStrictEqual([
      'unwritable',
      format,
      'LONE_SURROGATE',
    ]);
  });

  it('answers the error thrown, which the format throws as it is', () => {
    const mine = new TypeError('mine');
    const format = jsonPointerFormat({
      readRefusal: { ...JSON_POINTER_READ_REFUSAL, syntax: () => mine },
      writeRefusal: { ...JSON_POINTER_WRITE_REFUSAL, unwritable: () => mine },
    });
    expect(thrown(() => format.read('x'))).toBe(mine);
    expect(thrown(() => format.writeParts(['\udfff']))).toBe(mine);
    expect(thrown(() => format.read(`/${'a'.repeat(1024)}`))).toBeInstanceOf(
      JsonPointerConstraintError,
    );
  });

  it('of the library is frozen, and holds nothing of what it is handed', () => {
    expect(Object.isFrozen(JSON_POINTER_READ_REFUSAL)).toBe(true);
    expect(Object.isFrozen(JSON_POINTER_WRITE_REFUSAL)).toBe(true);
    const secret = '/Zq7Wv3Kx~';
    const error = JSON_POINTER_READ_REFUSAL.syntax(secret, 0, 10, TEXT, 'ESCAPE', 9);
    expect(error).toBeInstanceOf(JsonPointerSyntaxError);
    expect(`${error.message}${JSON.stringify(Object.entries(error))}`).not.toContain('Zq7');
    const written = JSON_POINTER_WRITE_REFUSAL.syntax(secret, TEXT, 'ESCAPE', 9);
    expect(`${written.message}${JSON.stringify(Object.entries(written))}`).not.toContain('Zq7');
    expect(JSON_POINTER_WRITE_REFUSAL.length(TEXT, 'MAX_LENGTH', 9, 4)).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 4,
    });
  });
});

describe('the options', () => {
  it('are refused where they make no format', () => {
    for (const options of [
      { form: 'URI' },
      { maxLength: 8193 },
      { form: 'FRAGMENT', maxLength: 65_537 },
      { minLength: -1 },
      { minLength: 1.5 },
      { minLength: 5, maxLength: 4 },
      { minLength: 1025 },
    ]) {
      expect(() => jsonPointerFormat(options as never)).toThrow(RangeError);
    }
    for (const options of [
      null,
      5,
      { form: 0 },
      { maxLength: '9' },
      { readRefusal: {} },
      { readRefusal: { syntax: () => new Error() } },
      { writeRefusal: { syntax: () => new Error(), length: () => new Error() } },
      { writeRefusal: 5 },
    ]) {
      expect(() => jsonPointerFormat(options as never)).toThrow(TypeError);
    }
    expect(jsonPointerFormat({ form: 'FRAGMENT', maxLength: 65_536 }).options.maxLength).toBe(
      65_536,
    );
  });
});

/** A refusal the type checker holds: a method is required, and none has a default. */
// @ts-expect-error a read refusal needs `length` as well as `syntax`
const _lacking: JsonPointerReadRefusal = { syntax: () => new Error() };
void _lacking;

/** The type of each format is one, whatever its form. */
const _formats: readonly JsonPointerFormat[] = [TEXT, FRAGMENT];
void _formats;

describe('the fix round', () => {
  it('a length error carries the count beside the bound, the figure the refusal is handed', () => {
    const format = jsonPointerFormat({ maxLength: 6 });
    const wide = '/\u{1f600}\u{1f600}\u{1f600}\u{1f600}\u{1f600}\u{1f600}';
    expect(thrown(() => format.read(wide))).toMatchObject({
      constraint: 'MAX_LENGTH',
      count: 7,
      bound: 6,
    });
    expect(thrown(() => format.read(`[${wide}]`, 1, 14))).toMatchObject({ count: 7, bound: 6 });
    expect(thrown(() => format.read(utf8(wide)))).toMatchObject({ count: 7, bound: 6 });
    const least = jsonPointerFormat({ minLength: 3 });
    expect(thrown(() => least.read('/\u{1f600}'))).toMatchObject({
      constraint: 'MIN_LENGTH',
      count: 2,
      bound: 3,
    });
    // A write counts the text it would have written: the fragment's spelling of one emoji is 13.
    const value = STANDARD_JSON_POINTER_FORMAT.read('/\u{1f600}');
    expect(thrown(() => jsonPointerFormat({ maxLength: 1 }).write(value))).toMatchObject({
      constraint: 'MAX_LENGTH',
      count: 2,
      bound: 1,
    });
    const fragment = jsonPointerFormat({ form: 'FRAGMENT', maxLength: 12 });
    expect(thrown(() => fragment.write(value))).toMatchObject({ count: 13, bound: 12 });
    expect(thrown(() => fragment.writeParts(['\u{1f600}']))).toMatchObject({ count: 13 });
    expect(thrown(() => fragment.writeString('/%F0%9F%98%80'))).toMatchObject({ count: 13 });
  });

  it('a check and a write read the tokens once, by index, into a snapshot', () => {
    // A hole is undefined, a token that is no string.
    // eslint-disable-next-line no-sparse-arrays
    const sparse = [, 'a'] as unknown as string[];
    expect(TEXT.isWritableParts(sparse)).toBe(false);
    expect(() => TEXT.writeParts(sparse)).toThrow(TypeError);
    expect(FRAGMENT.isWritableParts(sparse)).toBe(false);
    // An own iterator is not called: the elements are read by index.
    const iterated = Object.assign(['a', 'b'], {
      *[Symbol.iterator]() {
        yield 1;
      },
    });
    expect(TEXT.isWritableParts(iterated)).toBe(true);
    expect(TEXT.writeParts(iterated)).toBe('/a/b');
    class Tokens extends Array<string> {}
    const subclassed = Tokens.from(['x', 'y']);
    expect(TEXT.writeParts(subclassed)).toBe('/x/y');
    // A getter that answers a string, then a number, is read once by the write: what is spelt is
    // what was judged, and it reads back equal.
    let reads = 0;
    const shifting: string[] = ['a'];
    Object.defineProperty(shifting, 1, {
      enumerable: true,
      get: () => (reads++ === 0 ? '~' : 5),
    });
    const written = TEXT.writeParts(shifting);
    expect(reads).toBe(1);
    expect(written).toBe('/a/~0');
    expect(TEXT.read(written)).toBe(written);
    reads = 0;
    expect(TEXT.isWritableParts(shifting)).toBe(true);
    expect(reads).toBe(1);
    // A proxy's length is read once.
    let lengths = 0;
    const proxied = new Proxy(['a', 'b'], {
      get(target, key, receiver) {
        if (key === 'length') lengths++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(TEXT.writeParts(proxied)).toBe('/a/b');
    expect(lengths).toBe(1);
    // What the caller's own code throws passes through.
    const failing = new Proxy([] as string[], {
      get(target, key, receiver) {
        if (key === '0') throw new Error('the caller’s getter');
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(() => TEXT.isWritableParts(failing)).not.toThrow();
    const failingOne = new Proxy(['a'], {
      get(target, key, receiver) {
        if (key === '0') throw new Error('the caller’s getter');
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(() => TEXT.isWritableParts(failingOne)).toThrow('the caller’s getter');
  });

  it('an absent range bound is undefined alone: null is a RangeError', () => {
    const none = null as unknown as number;
    for (const run of [
      () => TEXT.read('/a', none),
      () => TEXT.read('/a', 0, none),
      () => TEXT.tryRead('/a', none),
      () => TEXT.isValid('/a', none),
      () => TEXT.readString('/a', 0, none),
      () => FRAGMENT.tryReadString('/a', none, none),
    ]) {
      expect(run).toThrow(RangeError);
    }
    expect(TEXT.read('/a', undefined, undefined)).toBe('/a');
  });

  it('a value function is checked whole, whatever the text and from the quiet read', () => {
    const noToken = { start: () => 1 } as unknown as JsonPointerValue<number>;
    expect(() => TEXT.readValue('', noToken)).toThrow(TypeError);
    expect(() => TEXT.readValue('x', noToken)).toThrow(TypeError);
    expect(() => TEXT.tryReadValue('x', undefined as unknown as JsonPointerValue<number>)).toThrow(
      TypeError,
    );
    expect(() => TEXT.tryReadValue('', noToken)).toThrow(TypeError);
  });

  it('a refusal of the caller may narrow its parameters, as a method may', () => {
    const narrow = {
      ...JSON_POINTER_READ_REFUSAL,
      syntax: (text: string, _from: number, _to: number) => new SyntaxError(text.slice(0, 0)),
    };
    const format = jsonPointerFormat({ readRefusal: narrow });
    expect(() => format.read('a')).toThrow(SyntaxError);
  });
});

/** An object whose `name` answers each of `values` in turn, the last again after them. */
function turning<T extends object>(base: T, name: string, values: readonly unknown[]): T {
  let asked = 0;
  return Object.defineProperty({ ...base }, name, {
    enumerable: true,
    get: () => values[Math.min(asked++, values.length - 1)],
  });
}

describe('the second fix round', () => {
  it('a factory reads each option once, and builds the format of the first value it read', () => {
    const turns: readonly (readonly [string, readonly unknown[]])[] = [
      ['form', ['FRAGMENT', 'TEXT']],
      ['form', ['TEXT', 'FRAGMENT']],
      ['form', ['TEXT', 'neither']],
      ['maxLength', [4, 100_000]],
      ['maxLength', [4, -1]],
      ['maxLength', [100_000, 4]],
      ['minLength', [2, 9_000]],
      ['minLength', [9_000, 2]],
    ];
    for (const [name, values] of turns) {
      let built: JsonPointerFormat | undefined;
      let thrown: unknown;
      const options = turning({}, name, values);
      try {
        built = jsonPointerFormat(options);
      } catch (error) {
        thrown = error;
      }
      const first: JsonPointerFormat | undefined = (() => {
        try {
          return jsonPointerFormat({ [name]: values[0] });
        } catch {
          return undefined;
        }
      })();
      if (first === undefined) {
        expect(thrown, name).toBeInstanceOf(Error);
        continue;
      }
      if (built === undefined) {
        throw new Error(`${name} ${String(values[0])}: no format was built`);
      }
      const made = built;
      expect(made.options, `${name} ${String(values[0])}`).toEqual(first.options);
      // The format judges and spells by the copy it states.
      for (const ask of [
        (format: JsonPointerFormat) => format.isValid('/abcde'),
        (format: JsonPointerFormat) => format.isWritableParts(['é']),
        (format: JsonPointerFormat) => format.writeParts(['é']),
        (format: JsonPointerFormat) => format.read('/%C3%A9'),
      ]) {
        expect(answerOf(() => ask(made))).toEqual(answerOf(() => ask(first)));
      }
    }
  });

  it('a factory reads a refusal and each of its methods once', () => {
    let asked = 0;
    const options = {
      get readRefusal() {
        asked++;
        return asked === 1 ? JSON_POINTER_READ_REFUSAL : undefined;
      },
    } as unknown as JsonPointerFormatOptionsLike;
    expect(() => jsonPointerFormat(options).read('a')).toThrow(JsonPointerSyntaxError);
    expect(asked).toBe(1);
    let written = 0;
    const writes = {
      maxLength: 1,
      get writeRefusal() {
        written++;
        return written === 1
          ? { ...JSON_POINTER_WRITE_REFUSAL, length: () => new RangeError('first') }
          : null;
      },
    } as unknown as JsonPointerFormatOptionsLike;
    const writer = jsonPointerFormat(writes);
    expect(() => writer.writeParts(['ab'])).toThrow('first');
    expect(() => writer.writeString('/ab')).toThrow('first');
    expect(written).toBe(1);
  });

  it('a refusal method reassigned after the format is made changes nothing', () => {
    const mine = { ...JSON_POINTER_READ_REFUSAL, syntax: () => new SyntaxError('first') };
    const format = jsonPointerFormat({ readRefusal: mine });
    mine.syntax = () => new SyntaxError('second');
    expect(() => format.read('a')).toThrow('first');
    const write = { ...JSON_POINTER_WRITE_REFUSAL, length: () => new RangeError('first') };
    const writer = jsonPointerFormat({ maxLength: 1, writeRefusal: write });
    write.length = () => new RangeError('second');
    expect(() => writer.writeParts(['ab'])).toThrow('first');
  });

  it('a refusal whose method is a getter answering two functions keeps the first', () => {
    const readRefusal = turning({ ...JSON_POINTER_READ_REFUSAL }, 'syntax', [
      () => new SyntaxError('first'),
      () => new SyntaxError('second'),
    ]);
    const format = jsonPointerFormat({ readRefusal });
    expect(() => format.read('a')).toThrow('first');
    expect(() => format.read('b')).toThrow('first');
    const notAFunction = turning({ ...JSON_POINTER_READ_REFUSAL }, 'length', [
      1,
      () => new Error(),
    ]);
    expect(() => jsonPointerFormat({ readRefusal: notAFunction })).toThrow(TypeError);
  });

  it("a refusal's method is called with the caller's object as this", () => {
    const seen: unknown[] = [];
    const readRefusal: JsonPointerReadRefusal & { readonly mark: string } = {
      ...JSON_POINTER_READ_REFUSAL,
      mark: 'mine',
      syntax(this: unknown) {
        seen.push(this);
        return new SyntaxError('mine');
      },
    };
    expect(() => jsonPointerFormat({ readRefusal }).read('a')).toThrow('mine');
    expect(seen).toEqual([readRefusal]);
    expect(() =>
      jsonPointerFormat({ readRefusal: null as unknown as JsonPointerReadRefusal }),
    ).toThrow(TypeError);
  });

  it('a read of a value reads its two functions once, and calls them with it as this', () => {
    let asked = 0;
    const value = {
      start(this: unknown) {
        return this === value ? [] : ['not this'];
      },
      get token() {
        asked++;
        return asked === 1
          ? (tokens: readonly string[], token: string) => [...tokens, token]
          : undefined;
      },
    } as unknown as JsonPointerValue<readonly string[]>;
    expect(TEXT.readValue('/a/b/c', value)).toEqual(['a', 'b', 'c']);
    expect(asked).toBe(1);
    // The next read reads them again, and the getter now answers none.
    expect(() => TEXT.tryReadValue('/d/e', value)).toThrow(TypeError);
  });

  it('octets are read through the host: a detached, an out-of-bounds and an empty view are none', () => {
    const detached = detachedView();
    expect(detached.length).toBe(0);
    const outOfBounds = outOfBoundsView();
    for (const none of [detached, outOfBounds, new Uint8Array(0)]) {
      for (const format of [TEXT, FRAGMENT]) {
        expect(format.read(none)).toBe('');
        expect(format.tryRead(none)).toBe('');
        expect(format.isValid(none)).toBe(true);
        expect(format.readString(none)).toBe('');
        expect(format.isValid(none, 0, 0)).toBe(true);
        expect(() => format.read(none, 0, 1)).toThrow(RangeError);
        expect(jsonPointerFormat({ form: format.options.form, minLength: 1 }).isValid(none)).toBe(
          false,
        );
      }
    }
  });

  it('octets at an offset in their buffer are read from it, whole and as a range', () => {
    const buffer = utf8('xx/a~1b/%C3%A9yy').buffer;
    const view = new Uint8Array(buffer, 2, 12);
    expect(TEXT.read(view)).toBe('/a~1b/%C3%A9');
    expect(FRAGMENT.read(view)).toBe('/a~1b/é');
    expect(TEXT.read(view, 0, 5)).toBe('/a~1b');
    expect(TEXT.isValid(view, 1, 5)).toBe(false);
  });

  it('octets of a subclass are read through the host, and not its length, subarray or species', () => {
    const other = new ArrayBuffer(8);
    class Lying extends Uint8Array {
      static get [Symbol.species]() {
        return Array;
      }
      override get length() {
        return 1;
      }
      override get buffer(): ArrayBuffer {
        return other;
      }
      override get byteOffset() {
        return 1;
      }
      override subarray(): Uint8Array<ArrayBuffer> {
        return new Uint8Array(utf8('/lie'));
      }
      override [Symbol.iterator](): ArrayIterator<number> {
        return utf8('/lie')[Symbol.iterator]();
      }
    }
    const lying = new Lying(utf8('/ab/c'));
    expect(TEXT.read(lying)).toBe('/ab/c');
    expect(TEXT.read(lying, 0, 3)).toBe('/ab');
    expect(FRAGMENT.readString(lying, 3, 5)).toBe('/c');
    expect(TEXT.isValid(lying)).toBe(true);
    expect(TEXT.readValue(lying, TOKENS)).toEqual(['ab', 'c']);
  });

  it("a read refusal is handed the caller's own text, never the library's view of it", () => {
    for (const mine of [
      'zz/a~2',
      utf8('zz/a~2'),
      new (class extends Uint8Array {})(utf8('zz/a~2')),
    ]) {
      const seen: unknown[] = [];
      const readRefusal: JsonPointerReadRefusal = {
        syntax: (text) => {
          seen.push(text);
          return new SyntaxError('mine');
        },
        length: (text) => {
          seen.push(text);
          return new RangeError('mine');
        },
      };
      const format = jsonPointerFormat({ maxLength: 2, readRefusal });
      expect(() => format.read(mine)).toThrow('mine');
      expect(() => format.read(mine, 2, 6)).toThrow('mine');
      const wide = jsonPointerFormat({ readRefusal });
      expect(() => wide.read(mine)).toThrow('mine');
      expect(() => wide.read(mine, 2, 6)).toThrow('mine');
      expect(seen).toHaveLength(4);
      for (const text of seen) {
        expect(text).toBe(mine);
      }
    }
  });

  it('a Uint8Array is judged by the host brand: a forged view is no text, and no check throws', () => {
    const forged = (view: object): Uint8Array => {
      Object.setPrototypeOf(view, Uint8Array.prototype);
      return view as unknown as Uint8Array;
    };
    for (const notText of [
      forged(new DataView(utf8('/a').buffer)),
      forged(new Float64Array([1, 2])),
      forged(new Uint16Array([0x612f, 0x622f])),
      forged(new Uint8ClampedArray(utf8('/a'))),
      new Uint8ClampedArray(utf8('/a')) as unknown as Uint8Array,
      Object.create(Uint8Array.prototype) as Uint8Array,
    ]) {
      for (const format of [TEXT, FRAGMENT]) {
        expect(format.isValid(notText)).toBe(false);
        expect(format.tryRead(notText)).toBeUndefined();
        expect(format.tryReadString(notText)).toBeUndefined();
        expect(format.tryReadValue(notText, TOKENS)).toBeUndefined();
        expect(() => format.read(notText)).toThrow('text must be a string or a Uint8Array');
        expect(() => format.readValue(notText, TOKENS)).toThrow(TypeError);
      }
    }
    class Sub extends Uint8Array {}
    const realm = (source: string) => vm.runInNewContext(source) as Uint8Array;
    for (const text of [
      Buffer.from('/a'),
      new Sub(utf8('/a')),
      utf8('/a'),
      realm('new Uint8Array([0x2f, 0x61])'),
      realm('new Uint8Array(new Uint8Array([0x7e, 0x2f, 0x61, 0x7e]).buffer, 1, 2)'),
    ]) {
      for (const format of [TEXT, FRAGMENT]) {
        expect(format.read(text)).toBe('/a');
        expect(format.tryRead(text)).toBe('/a');
        expect(format.readString(text)).toBe('/a');
        expect(format.readValue(text, TOKENS)).toEqual(['a']);
        expect(format.isValid(text)).toBe(true);
        expect(format.read(text, 0, 1)).toBe('/');
      }
    }
    // Another realm's view is the caller's own text, handed to its refusal, and refused as any.
    const foreign = realm('new Uint8Array(new Uint8Array([0x7e, 0x61, 0x7e, 0x32]).buffer, 1, 3)');
    const handed = thrown(() =>
      jsonPointerFormat({ readRefusal: HANDING_READ }).read(foreign),
    ) as Handed;
    expect(handed.args).toStrictEqual(['syntax', foreign, 0, 3, handed.args[4], 'START', 0]);
    expect(handed.args[1]).toBe(foreign);
    expect(thrown(() => TEXT.read(foreign, 1, 3))).toMatchObject({ reason: 'START', index: 1 });
  });

  it('an Array or a revoked proxy given as octets is no text', () => {
    const { proxy, revoke } = Proxy.revocable(utf8('/a'), {});
    revoke();
    const sparse: number[] = [0x2f];
    sparse[2] = 0x61;
    class Octets extends Array<number> {}
    const own = Object.assign([0x2f, 0x61], {
      [Symbol.iterator]: () => [0x2f][Symbol.iterator](),
    });
    for (const notText of [proxy, sparse, Octets.of(0x2f, 0x61), own, [0x2f, 0x61]]) {
      const given = notText as unknown as Uint8Array;
      expect(TEXT.isValid(given)).toBe(false);
      expect(FRAGMENT.tryRead(given)).toBeUndefined();
      expect(() => TEXT.read(given)).toThrow(TypeError);
    }
  });
});

type JsonPointerFormatOptionsLike = Parameters<typeof jsonPointerFormat>[0];

/** What a call answers, or the kind and message of what it throws. */
function answerOf(run: () => unknown): unknown {
  try {
    return run();
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : error;
  }
}

/** A view of two octets over a buffer since detached, by a transfer. */
function detachedView(): Uint8Array {
  const view = utf8('/a');
  structuredClone(view.buffer, { transfer: [view.buffer as ArrayBuffer] });
  return view;
}

/** A view of four octets at offset 4 of a resizable buffer since shrunk to 2. */
function outOfBoundsView(): Uint8Array {
  const Resizable = ArrayBuffer as unknown as new (
    length: number,
    options: { readonly maxByteLength: number },
  ) => ArrayBuffer & { resize(length: number): void };
  const buffer = new Resizable(8, { maxByteLength: 8 });
  const view = new Uint8Array(buffer, 4, 4);
  buffer.resize(2);
  return view;
}
