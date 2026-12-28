import { brokenLengthText, type LengthConstraint } from './length.js';

/**
 * What was wrong with a text refused as a JSON Pointer. A text is judged in three layers, and
 * the refusal given is the first in text order of the lowest layer that refuses: the fragment's
 * own grammar (`CHARACTER`, `PERCENT`), read in the fragment form alone; then the encoding
 * (`ENCODING`); then the pointer (`START`, `ESCAPE`).
 *
 * - `CHARACTER`: in the fragment form, a character RFC 3986's `fragment` does not admit:
 *   anything but a letter or a digit of ASCII, one of `-._~!$&'()*+,;=:@/?`, and a `%` that
 *   begins a percent-encoded octet. A `#`, a space and every character beyond ASCII are refused
 *   as this. The index is that character.
 * - `PERCENT`: in the fragment form, a `%` not followed by two hexadecimal digits, of either
 *   case, the end of the text included. The index is the `%`.
 * - `ENCODING`: the text is not a sequence of Unicode code points. In a string, a surrogate that
 *   is not half of a pair; in octets, and in the octets a fragment's characters and
 *   percent-encodings stand for, a sequence that is not well-formed UTF-8, an overlong form, an
 *   encoded surrogate, a code point past U+10FFFF and a sequence cut short among them. The index
 *   is the surrogate, or the first octet of the sequence that is not well-formed: in the
 *   fragment form, the character that octet is written in, a `%` where it is percent-encoded.
 * - `START`: the pointer is not empty and its first character is not `/`. The index is 0.
 * - `ESCAPE`: a `~` not followed by `0` or `1`, the end of the text included. The index is the
 *   `~`: in the fragment form, the `%` of a `~` written `%7E`.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type JsonPointerSyntaxReason = 'CHARACTER' | 'PERCENT' | 'ENCODING' | 'START' | 'ESCAPE';

/**
 * The option of a format that refused a text for its length, whether or not it is a pointer:
 * `MIN_LENGTH` where the text is shorter than `minLength`, and `MAX_LENGTH` where it is longer than
 * `maxLength`.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type JsonPointerConstraint = LengthConstraint;

/** Why and where a text is not a JSON Pointer in the form read, as data, inside the library. */
export interface JsonPointerSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: JsonPointerSyntaxReason;
  /**
   * The index, from 0, of what the {@link reason} names, in the unit of the text given: UTF-16
   * units of a string and octets of a `Uint8Array`. Every reason names an index.
   */
  readonly index: number;
}

/**
 * Thrown by a format's read refusal of no caller's, `JSON_POINTER_READ_REFUSAL`, where the text
 * is not a JSON Pointer in the form read, and by its write refusal, where a text given to
 * `writeString` is not. {@link reason} and {@link index} say what was wrong and where, and are the same in every
 * port of this library. The message is for reading and may change. It states the reason and the
 * index and holds nothing of the text, as no field does, so that it is safe to log whatever the
 * text: a caller that shows the text quotes it itself, with ltr8-unicode-units' `quote`.
 */
export class JsonPointerSyntaxError extends SyntaxError {
  override readonly name = 'JsonPointerSyntaxError';

  /** Why the text was refused. */
  readonly reason: JsonPointerSyntaxReason;

  /**
   * The index, from 0, of what the {@link reason} names, in the unit of the text given: UTF-16
   * units of a string, which is what `String.prototype.charCodeAt` takes, and octets of a
   * `Uint8Array`. In a string it is never inside a surrogate pair, so the number of code points
   * before it is exact. Every reason names an index.
   */
  readonly index: number;

  constructor(reason: JsonPointerSyntaxReason, index: number) {
    super(message(reason, index));
    this.reason = reason;
    this.index = index;
  }
}

/**
 * Thrown by a format's refusals of no caller's where an option refuses the text for its length: of
 * a text read, which may be a pointer's or not, since none of it was read; and of a text a write
 * would answer. {@link constraint} names the option, {@link count} the text's length and
 * {@link bound} the length it held the text to; the message states the option and the bound and
 * holds nothing of the text, as a {@link JsonPointerSyntaxError}'s does.
 */
export class JsonPointerConstraintError extends RangeError {
  override readonly name = 'JsonPointerConstraintError';

  /** The option that refused the text. */
  readonly constraint: JsonPointerConstraint;

  /**
   * The number of code points the text was held to: the `minLength` or `maxLength` the
   * {@link constraint} names. A read always states it; it is absent only from an error made
   * without one.
   */
  declare readonly bound?: number;

  /**
   * The length refused, in code points of the text in the format's form: of a read, the range's;
   * of a write, the text's the write would have answered. It is the `count` a caller's `length`
   * refusal is handed. A read and a write always state it; it is absent only from an error made
   * without one.
   */
  declare readonly count?: number;

  /** `bound` is the option's value, which the message states, and `count` the length refused. */
  constructor(constraint: JsonPointerConstraint, bound?: number, count?: number) {
    super(`the text ${brokenLengthText(constraint, bound)}`);
    this.constraint = constraint;
    if (bound !== undefined) {
      this.bound = bound;
    }
    if (count !== undefined) {
      this.count = count;
    }
  }
}

/**
 * Every error a format's read refusal of no caller's raises for its text: a {@link JsonPointerSyntaxError} where
 * the text is not a pointer in the form read, a {@link JsonPointerConstraintError} where an option
 * refuses its length. Each keeps its host superclass, `SyntaxError` and `RangeError`, and
 * {@link isJsonPointerParserError} tells either from any other value.
 *
 * A minor version may add a kind of refusal, as it may a reason, so a caller that narrows over the
 * kinds keeps a default arm.
 */
export type JsonPointerParserError = JsonPointerSyntaxError | JsonPointerConstraintError;

/**
 * Whether `error` is one of the {@link JsonPointerParserError} kinds: what catching every refusal
 * of a read and no other error asks. It is `instanceof` over the kinds, so it never throws.
 */
export function isJsonPointerParserError(error: unknown): error is JsonPointerParserError {
  return error instanceof JsonPointerSyntaxError || error instanceof JsonPointerConstraintError;
}

function message(reason: JsonPointerSyntaxReason, index: number): string {
  const at = `at index ${String(index)}`;
  switch (reason) {
    case 'CHARACTER':
      return `not a JSON Pointer: the character ${at} is not one a URI fragment admits`;
    case 'PERCENT':
      return `not a JSON Pointer: the percent sign ${at} lacks two hexadecimal digits after it`;
    case 'ENCODING':
      return `not a JSON Pointer: what is ${at} is no Unicode character`;
    case 'START':
      return `not a JSON Pointer: the character ${at} is not the slash a pointer begins with`;
    case 'ESCAPE':
      return `not a JSON Pointer: the tilde ${at} begins no escape`;
  }
}

/**
 * What a value has that no form spells, so that a format cannot write it:
 *
 * - `LONE_SURROGATE`: a token holds a surrogate that is not half of a pair, which is no character
 *   and has no UTF-8.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type JsonPointerTextReason = 'LONE_SURROGATE';

/**
 * Thrown by a format's write refusal of no caller's, `JSON_POINTER_WRITE_REFUSAL`, where a write of
 * tokens is given a value no form spells, and by nothing else. {@link reason} says what; the
 * message states it and holds nothing of the value.
 */
export class JsonPointerTextError extends RangeError {
  override readonly name = 'JsonPointerTextError';

  /** What the value has that no form spells. */
  readonly reason: JsonPointerTextReason;

  constructor(reason: JsonPointerTextReason) {
    super(
      'the value has no JSON Pointer text: a token holds a surrogate that is not half of a pair',
    );
    this.reason = reason;
  }
}
