import { codePointLength, decodeUtf8, loneSurrogateIndex } from '@ltr8/unicode-units';
import {
  JsonPointerConstraintError,
  JsonPointerSyntaxError,
  JsonPointerTextError,
  type JsonPointerConstraint,
  type JsonPointerSyntaxReason,
  type JsonPointerSyntaxRefusal,
  type JsonPointerTextReason,
} from './errors.js';
import { brokenLength, settledLengths } from './length.js';
import {
  escapedToken,
  fragmentLength,
  jsonPointerFragment,
  jsonPointerTokens,
  minted,
  type JsonPointer,
} from './pointer.js';
import { isUint8Array, octetsOf } from './octets.js';
import { fragmentOctets, scanFragment, scanOctets, scanText } from './scan.js';

/**
 * The form a format reads and writes a pointer in: `TEXT`, the pointer's own text of RFC 6901
 * section 3, or `FRAGMENT`, its URI fragment identifier of section 6, without the `#`. One value,
 * a sequence of reference tokens, written in two ways.
 *
 * A minor version may add a form; a caller that matches every form keeps a default case.
 */
export type JsonPointerForm = 'TEXT' | 'FRAGMENT';

/**
 * The options a format is made of. Each is optional, and one left out is the standard's reading or
 * the library's default.
 *
 * - `form`: the form read and written, `TEXT` where it is not given.
 * - `minLength`: the least length of a text read or written, an integer of 0 or more; 0 where it
 *   is not given.
 * - `maxLength`: the greatest, an integer of 0 or more: of the text form at most 8,192 and 1,024
 *   where it is not given; of a fragment at most 65,536 and 8,192 where it is not given. They are
 *   the library's own bounds and no standard's. The empty text is a pointer, so 0 admits it alone.
 * - `readRefusal`, `writeRefusal`: what a refused read and a refused write throw, the library's
 *   own errors where they are not given.
 *
 * A length counts the code points of the text as it is written, its escapes and percent-encodings
 * as they stand: `~0` counts two and `%C3%A9` six. A character beyond U+FFFF counts one, and so
 * does a lone surrogate. Octets are counted as the code points of their UTF-8, each maximal
 * subpart that is not UTF-8 counting one.
 */
export interface JsonPointerFormatOptions {
  readonly form?: JsonPointerForm;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly readRefusal?: JsonPointerReadRefusal;
  readonly writeRefusal?: JsonPointerWriteRefusal;
}

/**
 * The options a format holds, each as it holds: the form, the least length, 0 where none was
 * given, and the greatest, its default where none was given. A format made again from them, with
 * the same refusals, reads and writes as the first. It holds no refusal.
 */
export interface ResolvedJsonPointerFormatOptions {
  readonly form: JsonPointerForm;
  readonly minLength: number;
  readonly maxLength: number;
}

/**
 * What a read folds a pointer's tokens into, given at the read in place of a pointer made:
 * `start` is called once a read, for the value before the first token, and `token` once for each
 * reference token in order, given the value of those before it and the token decoded, its `~0`
 * and `~1` read and in a fragment its percent-encodings too. What the last call answers is the
 * read's answer, or `start`'s where the pointer is empty. Neither is called for a text refused,
 * and neither before the whole text is judged.
 *
 * A start of the caller's at the read, such as the document a pointer is evaluated in, is a
 * closure: `{ start: () => document, token }`.
 */
export interface JsonPointerValue<T> {
  start(): T;
  token(value: T, token: string): T;
}

/**
 * What a read of a {@link JsonPointerFormat} throws in place of the pointer of a text it refuses:
 * the format is made with one, and throws what it answers. Each method is handed the very text the
 * read was given, the same string or the same `Uint8Array`, and the range read, `from` to `to` in
 * the text's own unit; then the format that refused, whose options it may read back; then why. It
 * answers the error to throw. It is called only where a read that throws refuses: never by a
 * `tryRead…` or `isValid`. No method has a default.
 */
export interface JsonPointerReadRefusal {
  /**
   * The error for `from` to `to` of `text`, which is not a pointer in the format's form, for
   * `reason` at `index`: an index into `text`, not into the range, counting UTF-16 units of a
   * string and octets of a `Uint8Array`.
   */
  syntax(
    text: string | Uint8Array,
    from: number,
    to: number,
    format: JsonPointerFormat,
    reason: JsonPointerSyntaxReason,
    index: number,
  ): Error;

  /**
   * The error for `from` to `to` of `text`, whose length `constraint` refuses, judged before any of
   * it is read as a pointer. `count` is the range's length in code points, counted only for the
   * refusal, and `bound` the format's `maxLength` or `minLength` that `constraint` names.
   */
  length(
    text: string | Uint8Array,
    from: number,
    to: number,
    format: JsonPointerFormat,
    constraint: JsonPointerConstraint,
    count: number,
    bound: number,
  ): Error;
}

/**
 * What a write of a {@link JsonPointerFormat} throws in place of the text of a value it refuses:
 * the format is made with one, and throws what it answers. A write refuses where the format's read
 * would refuse the text it would write, or where no form spells the value. Each method is handed
 * the format that refused, then why, and answers the error to throw. It is called only where a
 * write refuses: never by an `isWritable…`. No method has a default.
 */
export interface JsonPointerWriteRefusal {
  /**
   * The error for `text`, given to {@link JsonPointerFormat.writeString}, which the format's read
   * refuses for `reason` at `index`, an index into `text`. It is the caller's own string. Only a
   * write of a text reaches it: the text of a pointer or of tokens is always a pointer's.
   */
  syntax(
    text: string,
    format: JsonPointerFormat,
    reason: JsonPointerSyntaxReason,
    index: number,
  ): Error;

  /**
   * The error for a write whose text's length in code points, in the format's form, `constraint`
   * refuses: of a pointer, of tokens, or of a text. It is handed no text, only `count`, the length
   * of the text the write would answer, and `bound`, the format's `maxLength` or `minLength` that
   * `constraint` names.
   */
  length(
    format: JsonPointerFormat,
    constraint: JsonPointerConstraint,
    count: number,
    bound: number,
  ): Error;

  /**
   * The error for a write of tokens that no form spells, for `reason`: a token that holds a lone
   * surrogate, which is no character and has no UTF-8. It is handed nothing of the tokens, and is
   * judged before the length, which such tokens do not have.
   */
  unwritable(format: JsonPointerFormat, reason: JsonPointerTextReason): Error;
}

/**
 * Reads a pointer and writes it, in one form and under one set of options: from
 * {@link jsonPointerFormat}. It is frozen, holds no state, and keeps nothing it read; each of its
 * functions may be taken from it and called apart, so that `const read = format.read` is the read
 * bound to the format.
 *
 * **A read** takes a `string`, or a `Uint8Array` of the text's UTF-8 in the text form and of the
 * fragment's ASCII in the fragment form, and reads `from` to `to` of it, all of it where they are
 * not given. Its length is judged first, as {@link JsonPointerFormatOptions} counts it, then the
 * text: a fragment for its own grammar, then its encoding, then as a pointer. A refusal's index is
 * into the text given, from its start and not from `from`: UTF-16 units of a string, octets of a
 * `Uint8Array`. The reads of a format agree: each reads a text exactly where the others do.
 *
 * **A write** answers the text, a `string`, which the caller appends where it will; a write that
 * refuses throws and answers nothing. What a format writes, its read gives back as the same
 * pointer, and what its read refuses it refuses to write, for the same reason and constraint. The
 * one exception is the length, in the fragment form alone: a pointer has one spelling in a form,
 * which in the fragment form may be longer or shorter than the text it was read from, so a pointer
 * read within `maxLength` from `/%61` may be written shorter than a `minLength` that `/%61` met.
 * {@link readString} and {@link writeString} go both ways under every option.
 *
 * @throws TypeError from any read, where `text` is neither a string nor a `Uint8Array`, but from a
 *   `tryRead…` and `isValid`, which answer none; from any write, where its argument is not of its
 *   type
 * @throws RangeError from any read, where `from` and `to` are not integers with
 *   `0 <= from <= to <= text.length`
 */
export interface JsonPointerFormat {
  /** The options the format holds. */
  readonly options: ResolvedJsonPointerFormatOptions;

  /**
   * The pointer `from` to `to` of `text` holds. In the text form it is the text read, decoded from
   * UTF-8 where it is octets; in the fragment form it is what the fragment's octets spell.
   *
   * @throws what the format's read refusal answers, by default a {@link JsonPointerSyntaxError}
   *   or a {@link JsonPointerConstraintError}
   */
  readonly read: (text: string | Uint8Array, from?: number, to?: number) => JsonPointer;

  /** The pointer {@link read} would answer, or `undefined` where it would refuse. */
  readonly tryRead: (
    text: string | Uint8Array,
    from?: number,
    to?: number,
  ) => JsonPointer | undefined;

  /**
   * What `value` folds the tokens of the pointer of `from` to `to` of `text` into: {@link read}'s
   * pointer, made into the caller's own value with no pointer made.
   *
   * @throws what the format's read refusal answers, as {@link read} does
   * @throws TypeError where `value` is not a {@link JsonPointerValue}, or the read's answer is
   *   `null` or `undefined`
   */
  readonly readValue: <T>(
    text: string | Uint8Array,
    value: JsonPointerValue<T>,
    from?: number,
    to?: number,
  ) => T;

  /**
   * What {@link readValue} would answer, or `undefined` where the format would refuse the text.
   *
   * @throws TypeError as {@link readValue} does, but for a text
   */
  readonly tryReadValue: <T>(
    text: string | Uint8Array,
    value: JsonPointerValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;

  /**
   * `from` to `to` of `text` as it was given, judged as {@link read} judges it: a fragment as the
   * fragment, its percent-encodings as they stand. Octets are answered as the text they are, UTF-8
   * in the text form and ASCII in the fragment form.
   *
   * @throws what the format's read refusal answers, as {@link read} does
   */
  readonly readString: (text: string | Uint8Array, from?: number, to?: number) => string;

  /** What {@link readString} would answer, or `undefined` where it would refuse. */
  readonly tryReadString: (
    text: string | Uint8Array,
    from?: number,
    to?: number,
  ) => string | undefined;

  /** Whether {@link read} would answer a pointer. It calls no refusal and makes no error. */
  readonly isValid: (text: string | Uint8Array, from?: number, to?: number) => boolean;

  /**
   * The text of `pointer` in the format's form: the pointer itself in the text form, its fragment
   * in the fragment form, as {@link jsonPointerFragment} writes it.
   *
   * @throws what the format's write refusal answers for `length`, by default a
   *   {@link JsonPointerConstraintError}, where the text is longer than `maxLength` or shorter than
   *   `minLength`
   * @throws TypeError where `pointer` is not a pointer's text
   */
  readonly write: (pointer: JsonPointer) => string;

  /**
   * The text of the pointer of `tokens`, each a reference token decoded, in the format's form: the
   * write of a caller's own value, the inverse of {@link readValue}.
   *
   * @throws what the format's write refusal answers: `unwritable`, by default a
   *   {@link JsonPointerTextError}, where a token holds a lone surrogate; `length` as
   *   {@link write}
   * @throws TypeError where `tokens` is not an array of strings
   */
  readonly writeParts: (tokens: readonly string[]) => string;

  /**
   * `text` itself, where {@link readString} reads it.
   *
   * @throws what the format's write refusal answers: `length` as {@link write}, and `syntax`, by
   *   default a {@link JsonPointerSyntaxError}, where the text is no pointer in the form
   * @throws TypeError where `text` is not a string
   */
  readonly writeString: (text: string) => string;

  /**
   * Whether {@link write} would answer a text: `false` for what is no pointer, where `write` throws
   * `TypeError`. It never throws for the value it is given, but what the caller's own code throws;
   * it calls no refusal and makes no error.
   */
  readonly isWritable: (pointer: JsonPointer) => boolean;

  /**
   * Whether {@link writeParts} would answer a text: `false` for what is no array of strings. It
   * never throws for the value it is given, but what the caller's own code throws; it calls no
   * refusal and makes no error.
   */
  readonly isWritableParts: (tokens: readonly string[]) => boolean;

  /**
   * Whether {@link writeString} would answer a text, which is where {@link isValid} answers true:
   * `false` for what is no string. It never throws for the value it is given, but what the
   * caller's own code throws; it calls no refusal and makes no error.
   */
  readonly isWritableString: (text: string) => boolean;
}

/** The bounds of a form, in code points. */
const BOUNDS: Readonly<Record<JsonPointerForm, { readonly usual: number; readonly most: number }>> =
  {
    TEXT: { usual: 1024, most: 8192 },
    FRAGMENT: { usual: 8192, most: 65_536 },
  };

/**
 * What a read of a {@link JsonPointerFormat} throws where it is made with no read refusal: a
 * {@link JsonPointerSyntaxError} of the reason and the index, or a
 * {@link JsonPointerConstraintError} of the constraint and the bound, and nothing of the text. A
 * caller that refuses some kinds its own way spreads it: `{ ...JSON_POINTER_READ_REFUSAL, syntax }`.
 */
export const JSON_POINTER_READ_REFUSAL: JsonPointerReadRefusal = Object.freeze({
  syntax: (
    _text: string | Uint8Array,
    _from: number,
    _to: number,
    _format: JsonPointerFormat,
    reason: JsonPointerSyntaxReason,
    index: number,
  ) => new JsonPointerSyntaxError(reason, index),
  length: (
    _text: string | Uint8Array,
    _from: number,
    _to: number,
    _format: JsonPointerFormat,
    constraint: JsonPointerConstraint,
    count: number,
    bound: number,
  ) => new JsonPointerConstraintError(constraint, bound, count),
});

/**
 * What a write of a {@link JsonPointerFormat} throws where it is made with no write refusal: a
 * {@link JsonPointerSyntaxError}, a {@link JsonPointerConstraintError} or a
 * {@link JsonPointerTextError}, holding nothing of what it is handed.
 */
export const JSON_POINTER_WRITE_REFUSAL: JsonPointerWriteRefusal = Object.freeze({
  syntax: (
    _text: string,
    _format: JsonPointerFormat,
    reason: JsonPointerSyntaxReason,
    index: number,
  ) => new JsonPointerSyntaxError(reason, index),
  length: (
    _format: JsonPointerFormat,
    constraint: JsonPointerConstraint,
    count: number,
    bound: number,
  ) => new JsonPointerConstraintError(constraint, bound, count),
  unwritable: (_format: JsonPointerFormat, reason: JsonPointerTextReason) =>
    new JsonPointerTextError(reason),
});

/** A length refused, as the judging finds it before the text is read. */
interface LengthBroken {
  readonly constraint: JsonPointerConstraint;
}

/**
 * A format of the options given.
 *
 * @throws RangeError where `form` is not one, a length is no integer of 0 to the form's greatest
 *   (8,192 of the text form, 65,536 of a fragment), or `minLength` is above `maxLength`, given or by
 *   default
 * @throws TypeError where `options` is no object, an option is given and is not of its type, or a
 *   refusal lacks a method
 */
export function jsonPointerFormat(options: JsonPointerFormatOptions = {}): JsonPointerFormat {
  const given: unknown = options;
  if (typeof given !== 'object' || given === null) {
    throw new TypeError('options must be an object');
  }
  const form = settledForm(options.form);
  const fragment = form === 'FRAGMENT';
  const { usual, most } = BOUNDS[form];
  const lengths = settledLengths(options, usual, most);
  const minLength = lengths.minLength ?? 0;
  const maxLength = lengths.maxLength;
  const readRefusal = settledRefusal(options.readRefusal, 'readRefusal', ['syntax', 'length']);
  const writeRefusal = settledRefusal(options.writeRefusal, 'writeRefusal', [
    'syntax',
    'length',
    'unwritable',
  ]);
  const resolved: ResolvedJsonPointerFormatOptions = Object.freeze({ form, minLength, maxLength });

  const judge = (
    text: string | Uint8Array,
    from: number,
    to: number,
  ): JsonPointerSyntaxRefusal | LengthBroken | undefined => {
    const part = from === 0 && to === text.length ? text : slice(text, from, to);
    const constraint = brokenLength(part, resolved);
    if (constraint !== undefined) {
      return { constraint };
    }
    const refusal = fragment
      ? scanFragment(part)
      : typeof part === 'string'
        ? scanText(part)
        : scanOctets(part);
    return refusal === undefined || from === 0
      ? refusal
      : { reason: refusal.reason, index: refusal.index + from };
  };

  const pointerOf = (text: string | Uint8Array, from: number, to: number): JsonPointer => {
    const part = slice(text, from, to);
    if (!fragment) {
      return minted(typeof part === 'string' ? part : decodeUtf8(part));
    }
    // A fragment with no `%` is its own octets, each a character of ASCII, and so the text.
    if (typeof part === 'string' && !part.includes('%')) {
      return minted(part);
    }
    return minted(decodeUtf8(fragmentOctets(part)));
  };

  const stringOf = (text: string | Uint8Array, from: number, to: number): string => {
    const part = slice(text, from, to);
    if (typeof part === 'string') {
      return part;
    }
    return fragment ? asciiOf(part) : decodeUtf8(part);
  };

  const refused = (
    given: string | Uint8Array,
    text: string | Uint8Array,
    from: number,
    to: number,
    refusal: JsonPointerSyntaxRefusal | LengthBroken,
  ): Error => {
    if ('constraint' in refusal) {
      const minimum = refusal.constraint === 'MIN_LENGTH';
      return readRefusal.length(
        given,
        from,
        to,
        format,
        refusal.constraint,
        codePointLength(text, from, to),
        minimum ? minLength : maxLength,
      );
    }
    return readRefusal.syntax(given, from, to, format, refusal.reason, refusal.index);
  };

  /**
   * The judged text of a read that throws, as the library holds it, and its range; or the refusal
   * thrown, which is handed the caller's own text.
   */
  const judged = (
    given: string | Uint8Array,
    from: number | undefined,
    to: number | undefined,
  ): readonly [string | Uint8Array, number, number] => {
    const text = held(checkedText(given));
    const [start, end] = rangeOf(text, from, to);
    const refusal = judge(text, start, end);
    if (refusal !== undefined) {
      throw refused(given, text, start, end, refusal);
    }
    return [text, start, end];
  };

  /**
   * The judged text of a quiet read, as the library holds it, and its range; or `undefined` where
   * the text is refused or is none.
   */
  const quiet = (
    given: string | Uint8Array,
    from: number | undefined,
    to: number | undefined,
  ): readonly [string | Uint8Array, number, number] | undefined => {
    if (!isText(given)) {
      return undefined;
    }
    const text = held(given);
    const [start, end] = rangeOf(text, from, to);
    return judge(text, start, end) === undefined ? [text, start, end] : undefined;
  };

  const fold = <T>(pointer: JsonPointer, value: ValueFunctions<T>): T => {
    let result = value.start();
    if (pointer.length > 0) {
      for (const token of jsonPointerTokens(pointer)) {
        result = value.token(result, token);
      }
    }
    return answered(result);
  };

  /** The length a text of the form would have, or its broken bound. */
  const brokenWritten = (length: number): JsonPointerConstraint | undefined =>
    length < minLength ? 'MIN_LENGTH' : length > maxLength ? 'MAX_LENGTH' : undefined;

  const spelt = (pointer: JsonPointer): string =>
    fragment ? jsonPointerFragment(pointer) : pointer;

  const spelledLength = (pointer: JsonPointer): number =>
    fragment ? fragmentLength(pointer) : codePointLength(pointer);

  /**
   * The pointer of a snapshot of tokens, or `undefined` where a token holds a lone surrogate. The
   * snapshot is the library's own array, so it is read here and nowhere else.
   */
  const pointerOfTokens = (tokens: readonly string[]): JsonPointer | undefined => {
    let text = '';
    for (const token of tokens) {
      if (loneSurrogateIndex(token) >= 0) {
        return undefined;
      }
      text += `/${escapedToken(token)}`;
    }
    return minted(text);
  };

  const writeOf = (pointer: JsonPointer): string => {
    const length = spelledLength(pointer);
    const broken = brokenWritten(length);
    if (broken !== undefined) {
      throw writeRefusal.length(
        format,
        broken,
        length,
        broken === 'MIN_LENGTH' ? minLength : maxLength,
      );
    }
    return spelt(pointer);
  };

  const format: JsonPointerFormat = Object.freeze({
    options: resolved,
    read: (given: string | Uint8Array, from?: number, to?: number) => {
      const [text, start, end] = judged(given, from, to);
      return pointerOf(text, start, end);
    },
    tryRead: (given: string | Uint8Array, from?: number, to?: number) => {
      const judgedText = quiet(given, from, to);
      return judgedText === undefined ? undefined : pointerOf(...judgedText);
    },
    readValue: <T>(
      given: string | Uint8Array,
      value: JsonPointerValue<T>,
      from?: number,
      to?: number,
    ): T => {
      const functions = valueFunctions(value);
      const [text, start, end] = judged(given, from, to);
      return fold(pointerOf(text, start, end), functions);
    },
    tryReadValue: <T>(
      given: string | Uint8Array,
      value: JsonPointerValue<T>,
      from?: number,
      to?: number,
    ): T | undefined => {
      const functions = valueFunctions(value);
      const judgedText = quiet(given, from, to);
      return judgedText === undefined ? undefined : fold(pointerOf(...judgedText), functions);
    },
    readString: (given: string | Uint8Array, from?: number, to?: number) => {
      const [text, start, end] = judged(given, from, to);
      return stringOf(text, start, end);
    },
    tryReadString: (given: string | Uint8Array, from?: number, to?: number) => {
      const judgedText = quiet(given, from, to);
      return judgedText === undefined ? undefined : stringOf(...judgedText);
    },
    isValid: (text: string | Uint8Array, from?: number, to?: number) =>
      quiet(text, from, to) !== undefined,
    write: (pointer: JsonPointer) => writeOf(checkedPointer(pointer)),
    writeParts: (tokens: readonly string[]) => {
      const pointer = pointerOfTokens(checkedTokens(tokens));
      if (pointer === undefined) {
        throw writeRefusal.unwritable(format, 'LONE_SURROGATE');
      }
      return writeOf(pointer);
    },
    writeString: (text: string) => {
      if (typeof text !== 'string') {
        throw new TypeError('text must be a string');
      }
      const refusal = judge(text, 0, text.length);
      if (refusal === undefined) {
        return text;
      }
      if ('constraint' in refusal) {
        const minimum = refusal.constraint === 'MIN_LENGTH';
        throw writeRefusal.length(
          format,
          refusal.constraint,
          codePointLength(text),
          minimum ? minLength : maxLength,
        );
      }
      throw writeRefusal.syntax(text, format, refusal.reason, refusal.index);
    },
    isWritable: (pointer: JsonPointer) =>
      isPointer(pointer) && brokenWritten(spelledLength(pointer)) === undefined,
    isWritableParts: (tokens: readonly string[]) => {
      const snapshot = tokensOf(tokens);
      if (snapshot === undefined) {
        return false;
      }
      const pointer = pointerOfTokens(snapshot);
      return pointer !== undefined && brokenWritten(spelledLength(pointer)) === undefined;
    },
    isWritableString: (text: string) =>
      typeof text === 'string' && judge(text, 0, text.length) === undefined,
  });
  return format;
}

/** The format of the text form and of no other option: a pointer of at most 1,024 code points. */
export const STANDARD_JSON_POINTER_FORMAT: JsonPointerFormat = jsonPointerFormat();

/** The format of the fragment form and of no other option: of at most 8,192 code points. */
export const FRAGMENT_JSON_POINTER_FORMAT: JsonPointerFormat = jsonPointerFormat({
  form: 'FRAGMENT',
});

function settledForm(form: unknown): JsonPointerForm {
  if (form === undefined) {
    return 'TEXT';
  }
  if (typeof form !== 'string') {
    throw new TypeError('form must be a string');
  }
  if (form !== 'TEXT' && form !== 'FRAGMENT') {
    throw new RangeError('form is neither TEXT nor FRAGMENT');
  }
  return form;
}

/**
 * A refusal as the format keeps it: each method read once from the caller's object, where the
 * format is made, checked to be a function, and held in a frozen record that calls it with the
 * caller's object as `this`. A getter of a method, or a method changed after, changes nothing.
 */
function settledRefusal<R>(refusal: R | undefined, name: string, methods: readonly string[]): R {
  const fallback = name === 'readRefusal' ? JSON_POINTER_READ_REFUSAL : JSON_POINTER_WRITE_REFUSAL;
  // Only `undefined` is an absent refusal: `null` is no object, and is refused below.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const given: unknown = refusal === undefined ? fallback : refusal;
  if (typeof given !== 'object' || given === null) {
    throw new TypeError(`${name} must be an object`);
  }
  const record: Record<string, (...args: readonly unknown[]) => unknown> = {};
  for (const method of methods) {
    const fn: unknown = Reflect.get(given, method);
    if (typeof fn !== 'function') {
      throw new TypeError(`${name}.${method} must be a function`);
    }
    record[method] = (...args: readonly unknown[]): unknown =>
      Reflect.apply(fn as (...args: readonly unknown[]) => unknown, given, args);
  }
  return Object.freeze(record) as R;
}

/**
 * Whether a value given as a text is one: a caller outside the type checker may give anything. An
 * object that only inherits from `Uint8Array`, a `DataView` or another typed array among them, is
 * an instance of it and no `Uint8Array`, and is no text.
 */
function isText(text: unknown): text is string | Uint8Array {
  return typeof text === 'string' || isUint8Array(text);
}

function checkedText(text: unknown): string | Uint8Array {
  if (!isText(text)) {
    throw new TypeError('text must be a string or a Uint8Array');
  }
  return text;
}

/** The range `from` to `to` of `text`, the whole of it where they are not given. */
function rangeOf(
  text: string | Uint8Array,
  from: number | undefined,
  to: number | undefined,
): readonly [number, number] {
  // Only `undefined` is an absent bound: `null` is no integer, and is refused below, where `??`
  // would read it as absent.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const start = from === undefined ? 0 : from;
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const end = to === undefined ? text.length : to;
  if (!(Number.isInteger(start) && Number.isInteger(end) && 0 <= start && start <= end)) {
    throw new RangeError('from and to must be integers with 0 <= from <= to');
  }
  if (end > text.length) {
    throw new RangeError('to must be at most the length of the text');
  }
  // Adding 0 makes an index written -0 the zero every other is.
  return [start + 0, end + 0];
}

function slice(text: string | Uint8Array, from: number, to: number): string | Uint8Array {
  if (from === 0 && to === text.length) {
    return text;
  }
  return typeof text === 'string' ? text.slice(from, to) : text.subarray(from, to);
}

/** The text of octets judged to be a fragment's, each of ASCII and so a character. */
function asciiOf(octets: Uint8Array): string {
  let text = '';
  // A chunk at a time: a spread of every octet as an argument overflows the stack of a long text.
  for (let i = 0; i < octets.length; i += 4096) {
    text += String.fromCharCode(...octets.subarray(i, i + 4096));
  }
  return text;
}

/** A value's two functions, each read once a read and called with the value as `this`. */
interface ValueFunctions<T> {
  readonly start: () => T;
  readonly token: (value: T, token: string) => T;
}

function valueFunctions<T>(value: JsonPointerValue<T>): ValueFunctions<T> {
  const given: unknown = value;
  if (typeof given !== 'object' || given === null) {
    throw new TypeError('value must be an object of the functions start and token');
  }
  const start: unknown = Reflect.get(given, 'start');
  const token: unknown = Reflect.get(given, 'token');
  if (typeof start !== 'function' || typeof token !== 'function') {
    throw new TypeError('value must be an object of the functions start and token');
  }
  return {
    start: () => Reflect.apply(start as () => T, given, []),
    token: (result: T, part: string) =>
      Reflect.apply(token as (value: T, token: string) => T, given, [result, part]),
  };
}

/** A text as the library reads it: a string itself, and octets as a plain view of its own. */
function held(text: string | Uint8Array): string | Uint8Array {
  return typeof text === 'string' ? text : octetsOf(text);
}

function answered<T>(value: T): T {
  if (value === null || value === undefined) {
    throw new TypeError('the value function answered no value');
  }
  return value;
}

/**
 * A snapshot of a value given as tokens, or `undefined` where it is no array of strings: its
 * `length` read once and each element once, by index, so that a hole is `undefined` and no
 * iterator of the caller's is called. A check and a write judge and spell the snapshot alone.
 */
function tokensOf(tokens: unknown): readonly string[] | undefined {
  if (!Array.isArray(tokens)) {
    return undefined;
  }
  const given = tokens as readonly unknown[];
  const length = given.length;
  const snapshot: string[] = [];
  for (let i = 0; i < length; i++) {
    const token = given[i];
    if (typeof token !== 'string') {
      return undefined;
    }
    snapshot.push(token);
  }
  return snapshot;
}

/** Whether a value given as a pointer is a pointer's text, which a check answers of anything. */
function isPointer(pointer: unknown): pointer is JsonPointer {
  return typeof pointer === 'string' && scanText(pointer) === undefined;
}

function checkedTokens(tokens: unknown): readonly string[] {
  if (!Array.isArray(tokens)) {
    throw new TypeError('tokens must be an array of strings');
  }
  const snapshot = tokensOf(tokens);
  if (snapshot === undefined) {
    throw new TypeError('a token must be a string');
  }
  return snapshot;
}

/** A pointer given to a write: a string that is a pointer's text, as only a read makes one. */
function checkedPointer(pointer: unknown): JsonPointer {
  if (typeof pointer !== 'string' || scanText(pointer) !== undefined) {
    throw new TypeError('pointer must be a JSON Pointer');
  }
  return pointer as JsonPointer;
}
