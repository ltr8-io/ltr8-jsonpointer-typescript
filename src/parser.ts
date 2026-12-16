import { decodeUtf8 } from '@ltr8/unicode-units';
import {
  JsonPointerConstraintError,
  JsonPointerSyntaxError,
  type JsonPointerConstraintRefusal,
  type JsonPointerRefusal,
  type JsonPointerSyntaxRefusal,
} from './errors.js';
import { brokenLength, settledLengths, type Lengths } from './length.js';
import { minted, type JsonPointer } from './pointer.js';
import { fragmentOctets, scanFragment, scanOctets, scanText } from './scan.js';

/**
 * The lengths a parser admits a text of, each a count of the code points of the text as it is
 * written, its escapes and percent-encodings as they stand: `~0` counts two and `%C3%A9` six. A
 * character beyond U+FFFF counts one, and so does a lone surrogate. Octets are counted as the code
 * points of their UTF-8, each maximal subpart that is not UTF-8 counting one.
 *
 * - `minLength`: the least length admitted, an integer of 0 or more.
 * - `maxLength`: the greatest, an integer of 0 or more: of a pointer's text at most 8,192, and
 *   1,024 where it is not given; of a fragment at most 65,536, and 8,192 where it is not given.
 *   They are the library's own bounds and no standard's. The empty text is a pointer, so 0 admits
 *   it alone.
 */
export interface JsonPointerParserOptions {
  readonly minLength?: number;
  readonly maxLength?: number;
}

/**
 * Reads a pointer from a text of the lengths it was made with: from a pointer's own text, as
 * {@link parseJsonPointer} and the functions beside it do, where {@link jsonPointerParser} made it,
 * and from a URI fragment identifier, as {@link parseJsonPointerFragment} does, where
 * {@link jsonPointerFragmentParser} did.
 *
 * A text of another length is refused before any of it is read as a pointer, `minLength` judged
 * first: for the constraint `MIN_LENGTH` or `MAX_LENGTH`, and never as a syntax error.
 *
 * It is frozen, holds no state, and its functions may be called apart from it.
 */
export interface JsonPointerParser {
  /**
   * The lengths as decided: each as it was given, and `maxLength` at its default where it was not.
   */
  readonly options: Readonly<JsonPointerParserOptions & { maxLength: number }>;

  /**
   * The pointer `text` holds.
   *
   * @throws JsonPointerConstraintError if the text is of a length the options refuse
   * @throws JsonPointerSyntaxError if the text is not a pointer in the form read
   * @throws TypeError if `text` is neither a string nor a `Uint8Array`
   */
  readonly parse: (text: string | Uint8Array) => JsonPointer;

  /**
   * The pointer `text` holds, or `undefined` where {@link parse} would throw. It throws nothing.
   */
  readonly tryParse: (text: string | Uint8Array) => JsonPointer | undefined;

  /** Whether {@link parse} would return a pointer. It throws nothing. */
  readonly isValid: (text: string | Uint8Array) => boolean;

  /**
   * Why {@link parse} would refuse `text`, as frozen data and without an error made, or `undefined`
   * where it would return a pointer: the constraint and the bound of the
   * `JsonPointerConstraintError`, or the reason and the index of the `JsonPointerSyntaxError`.
   *
   * @throws TypeError if `text` is neither a string nor a `Uint8Array`
   */
  readonly refusal: (text: string | Uint8Array) => JsonPointerRefusal | undefined;
}

/** A form a pointer is written in: its bounds, and how a text of it is judged and then read. */
interface Form {
  readonly usual: number;
  readonly most: number;
  readonly scan: (text: string | Uint8Array) => JsonPointerSyntaxRefusal | undefined;
  readonly pointer: (text: string | Uint8Array) => JsonPointer;
}

const TEXT: Form = { usual: 1024, most: 8192, scan: scanPointer, pointer: pointerOfText };

const FRAGMENT: Form = {
  usual: 8192,
  most: 65536,
  scan: scanFragment,
  pointer: pointerOfFragment,
};

function parserOf(form: Form, given: JsonPointerParserOptions): JsonPointerParser {
  const options: Lengths = settledLengths(given, form.usual, form.most);
  const judge = (
    text: string | Uint8Array,
  ): JsonPointerSyntaxRefusal | (JsonPointerConstraintRefusal & { bound: number }) | undefined => {
    const constraint = brokenLength(text, options);
    if (constraint === undefined) {
      return form.scan(text);
    }
    const bound = constraint === 'MIN_LENGTH' ? (options.minLength ?? 0) : options.maxLength;
    return { constraint, bound };
  };
  return Object.freeze({
    options,
    parse: (text: string | Uint8Array) => {
      const refusal = judge(checked(text));
      if (refusal === undefined) {
        return form.pointer(text);
      }
      if ('constraint' in refusal) {
        throw new JsonPointerConstraintError(refusal.constraint, refusal.bound);
      }
      throw new JsonPointerSyntaxError(refusal.reason, refusal.index);
    },
    tryParse: (text: string | Uint8Array) =>
      isText(text) && judge(text) === undefined ? form.pointer(text) : undefined,
    isValid: (text: string | Uint8Array) => isText(text) && judge(text) === undefined,
    refusal: (text: string | Uint8Array) => {
      const refusal = judge(checked(text));
      return refusal === undefined ? undefined : Object.freeze(refusal);
    },
  });
}

/**
 * A parser of a pointer's text, of the lengths given.
 *
 * @throws RangeError if a length is no integer of 0 to 8,192, or `minLength` is above `maxLength`,
 *   given or by default
 * @throws TypeError if `options` is no object, or a length is given and is not a number
 */
export function jsonPointerParser(options: JsonPointerParserOptions = {}): JsonPointerParser {
  return parserOf(TEXT, options);
}

/**
 * A parser of a URI fragment identifier, of the lengths given.
 *
 * @throws RangeError if a length is no integer of 0 to 65,536, or `minLength` is above `maxLength`,
 *   given or by default
 * @throws TypeError if `options` is no object, or a length is given and is not a number
 */
export function jsonPointerFragmentParser(
  options: JsonPointerParserOptions = {},
): JsonPointerParser {
  return parserOf(FRAGMENT, options);
}

const TEXT_PARSER = jsonPointerParser();
const FRAGMENT_PARSER = jsonPointerFragmentParser();

/**
 * Reads a pointer from its text, RFC 6901 section 3's: empty, or each token after a `/`, a `~`
 * in a token written `~0` and a `/` written `~1`. Every other code point stands for itself, a
 * control character, a space, `%` and `#` among them.
 *
 * The text is a string, or its UTF-8 octets in a `Uint8Array`, which is read and not kept. What
 * is no text is refused as `ENCODING`: a lone surrogate in a string, and octets that are not
 * well-formed UTF-8. It is of at most 1,024 code points, as {@link JsonPointerParserOptions}
 * counts them; {@link jsonPointerParser} makes a parser of another bound.
 *
 * @returns the pointer, which is the text
 * @throws JsonPointerConstraintError if the text is longer, for `MAX_LENGTH`
 * @throws JsonPointerSyntaxError if the text is not a pointer's: `START`, `ESCAPE` or
 *   `ENCODING`, at the index of the first refused, which counts UTF-16 units of a string and
 *   octets of a `Uint8Array`
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 */
export function parseJsonPointer(text: string | Uint8Array): JsonPointer {
  return TEXT_PARSER.parse(text);
}

/**
 * The pointer `text` holds, or `undefined` where {@link parseJsonPointer} would refuse it. It
 * throws nothing: a value that is neither a string nor a `Uint8Array` is no pointer's text.
 */
export function tryParseJsonPointer(text: string | Uint8Array): JsonPointer | undefined {
  return TEXT_PARSER.tryParse(text);
}

/** Whether {@link parseJsonPointer} would return a pointer. It throws nothing. */
export function isValidJsonPointer(text: string | Uint8Array): boolean {
  return TEXT_PARSER.isValid(text);
}

/**
 * Why and where {@link parseJsonPointer} would refuse `text`, as data and without an error
 * made, or `undefined` where it would return a pointer. No pointer is made. The answer is
 * frozen, and is what the error of {@link parseJsonPointer} states: the constraint and the bound
 * of a `JsonPointerConstraintError`, or the reason and the index of a `JsonPointerSyntaxError`, the
 * index counting UTF-16 units of a string and octets of a `Uint8Array`.
 *
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 */
export function jsonPointerRefusal(text: string | Uint8Array): JsonPointerRefusal | undefined {
  return TEXT_PARSER.refusal(text);
}

/**
 * Reads a pointer from a URI fragment identifier, RFC 6901 section 6: RFC 3986's `fragment`,
 * without the `#` before it, which is what a URI parser hands back as the fragment. The
 * fragment is a URI's and not an IRI's: a character beyond ASCII is refused, as a `#` and a
 * space are, and is read percent-encoded.
 *
 * The octets the fragment stands for, each admitted character its own octet and each `%XX` the
 * octet it encodes, are the pointer's text in UTF-8. Percent-encoding is read in either case,
 * and any octet may be percent-encoded: `%2F` is a `/` and separates tokens, and `%7E30` is the
 * escape `~0`.
 *
 * The fragment is a string, or its ASCII octets in a `Uint8Array`, which is read and not kept. It
 * is of at most 8,192 code points; {@link jsonPointerFragmentParser} makes a parser of another
 * bound.
 *
 * @returns the pointer, whose text is what the fragment's octets spell
 * @throws JsonPointerConstraintError if the text is longer, for `MAX_LENGTH`
 * @throws JsonPointerSyntaxError if the text is not a fragment (`CHARACTER`, `PERCENT`), its
 *   octets are not UTF-8 (`ENCODING`) or they are not a pointer's text (`START`, `ESCAPE`), at
 *   the index of the first refused in the lowest of those layers, which counts UTF-16 units of
 *   a string and octets of a `Uint8Array`
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 */
export function parseJsonPointerFragment(text: string | Uint8Array): JsonPointer {
  return FRAGMENT_PARSER.parse(text);
}

/**
 * The pointer the fragment `text` holds, or `undefined` where
 * {@link parseJsonPointerFragment} would refuse it. It throws nothing: a value that is neither
 * a string nor a `Uint8Array` is no fragment.
 */
export function tryParseJsonPointerFragment(text: string | Uint8Array): JsonPointer | undefined {
  return FRAGMENT_PARSER.tryParse(text);
}

/** Whether {@link parseJsonPointerFragment} would return a pointer. It throws nothing. */
export function isValidJsonPointerFragment(text: string | Uint8Array): boolean {
  return FRAGMENT_PARSER.isValid(text);
}

/**
 * Why and where {@link parseJsonPointerFragment} would refuse `text`, as data and without an
 * error made, or `undefined` where it would return a pointer. No pointer is made. The answer is
 * frozen, and is what the error of {@link parseJsonPointerFragment} states, as
 * {@link jsonPointerRefusal}'s is.
 *
 * @throws TypeError if `text` is neither a string nor a `Uint8Array`
 */
export function jsonPointerFragmentRefusal(
  text: string | Uint8Array,
): JsonPointerRefusal | undefined {
  return FRAGMENT_PARSER.refusal(text);
}

/** Judges a pointer's text, a string or its UTF-8 octets. */
function scanPointer(text: string | Uint8Array): JsonPointerSyntaxRefusal | undefined {
  return typeof text === 'string' ? scanText(text) : scanOctets(text);
}

/** The pointer of a text judged to be one. */
function pointerOfText(text: string | Uint8Array): JsonPointer {
  return minted(typeof text === 'string' ? text : decodeUtf8(text));
}

/** The pointer of a fragment judged to be one. */
function pointerOfFragment(text: string | Uint8Array): JsonPointer {
  // A fragment with no `%` is its own octets, each a character of ASCII, and so the text.
  if (typeof text === 'string' && !text.includes('%')) {
    return minted(text);
  }
  return minted(decodeUtf8(fragmentOctets(text)));
}

/**
 * Whether a value given as a text is one: a caller outside the type checker may give anything. An
 * object that only inherits from `Uint8Array` is an instance of it and no view, and throws where
 * its length is asked.
 */
function isText(text: unknown): text is string | Uint8Array {
  return typeof text === 'string' || (ArrayBuffer.isView(text) && text instanceof Uint8Array);
}

function checked(text: string | Uint8Array): string | Uint8Array {
  if (!isText(text)) {
    throw new TypeError('text must be a string or a Uint8Array');
  }
  return text;
}
