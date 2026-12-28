import {
  FRAGMENT_JSON_POINTER_FORMAT,
  JsonPointerConstraintError,
  jsonPointerFormat,
  JsonPointerSyntaxError,
  STANDARD_JSON_POINTER_FORMAT,
  type JsonPointerConstraint,
  type JsonPointerFormat,
  type JsonPointerFormatOptions,
  type JsonPointerSyntaxReason,
} from '../src/index.js';

/** The octets of the UTF-8 of a string that holds no lone surrogate. */
export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** The octets of a string of ASCII, one a character. */
export function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

/** A generator of whole numbers below a bound, the same sequence on every run and every host. */
export function generator(seed: number): (bound: number) => number {
  let state = seed >>> 0;
  return (bound) => {
    // xorshift32.
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state % bound;
  };
}

/** What a read did, as `REASON index`, or `accepted`. Anything else it threw is thrown. */
export function refusal(read: () => unknown): string {
  try {
    read();
  } catch (e) {
    if (e instanceof JsonPointerSyntaxError) {
      return `${e.reason} ${String(e.index)}`;
    }
    throw e;
  }
  return 'accepted';
}

/** Values no text is: a caller outside the type checker may give anything. */
export const NOT_TEXTS: readonly unknown[] = [
  undefined,
  null,
  12345,
  {},
  ['/a'],
  new Uint16Array(2),
  // An instance of it by its prototype, and no view.
  Object.create(Uint8Array.prototype),
];

/** The format of each form with no other option. */
export const POINTER = STANDARD_JSON_POINTER_FORMAT;
export const FRAGMENT = FRAGMENT_JSON_POINTER_FORMAT;

/** A format of the fragment form and of `options`, which are handed on as they are where they are none. */
export function fragmentFormat(
  options: Omit<JsonPointerFormatOptions, 'form'> = {},
): JsonPointerFormat {
  const given: unknown = options;
  return jsonPointerFormat(
    typeof given === 'object' && given !== null
      ? { ...options, form: 'FRAGMENT' }
      : (given as JsonPointerFormatOptions),
  );
}

/** Why a read refused a text, as the library's error states it. */
export type Refusal =
  | { readonly reason: JsonPointerSyntaxReason; readonly index: number }
  | { readonly constraint: JsonPointerConstraint; readonly bound?: number };

/**
 * Why `format`'s read refuses `text`, as the error it throws states it, or `undefined` where it
 * reads it. Anything else it throws is thrown.
 */
export function refusalOf(
  format: JsonPointerFormat,
  text: string | Uint8Array,
  from?: number,
  to?: number,
): Refusal | undefined {
  try {
    format.read(text, from, to);
  } catch (e) {
    if (e instanceof JsonPointerSyntaxError) {
      return { reason: e.reason, index: e.index };
    }
    if (e instanceof JsonPointerConstraintError) {
      return e.bound === undefined
        ? { constraint: e.constraint }
        : { constraint: e.constraint, bound: e.bound };
    }
    throw e;
  }
  return undefined;
}
