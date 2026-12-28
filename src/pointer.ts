import { loneSurrogateIndex } from '@ltr8/unicode-units';
import { isAdmitted, isHighSurrogate, isLowSurrogate } from './scan.js';

declare const brand: unique symbol;

/**
 * A JSON Pointer: a sequence of zero or more reference tokens, each a string of Unicode code
 * points, the empty string included. It is held as its text, RFC 6901 section 3's: a `/` before
 * each token, a `~` in a token written `~0` and a `/` written `~1`, as in `/a~1b/m~0n`, the
 * tokens `a/b` and `m~n`. The empty string is the pointer of no token, the whole document.
 *
 * A pointer has exactly one text, so the text is the value. It is a string, so it is immutable,
 * two are the same pointer exactly when they are `===`, it is a key of a `Map` and a member of
 * a `Set` as it stands, and it is written wherever text is. It holds no lone surrogate, so its
 * UTF-8 is well formed.
 *
 * Only a read of a format (`read`, `tryRead`), {@link jsonPointerFromTokens},
 * {@link jsonPointerChild} and {@link jsonPointerParent} make one, and the type says so: a string
 * that came from none of them is not assignable to it.
 */
export type JsonPointer = string & { readonly [brand]: true };

/** The one place a string becomes a `JsonPointer`: its callers have judged it a pointer's text. */
export function minted(text: string): JsonPointer {
  return text as JsonPointer;
}

/** The pointer of no token, whose text and fragment are empty: the whole document. */
export const EMPTY_JSON_POINTER: JsonPointer = minted('');

const DIGITS = '0123456789ABCDEF';

/**
 * The pointer of `tokens`, in order, each decoded: a token is written with its `~` as `~0` and
 * its `/` as `~1`, after a `/`. The tokens are read and not kept.
 *
 * @throws RangeError if a token holds a surrogate that is not half of a pair, and so is no
 *   string of code points
 * @throws TypeError if `tokens` is not an array, or a token is not a string
 */
export function jsonPointerFromTokens(tokens: readonly string[]): JsonPointer {
  if (!Array.isArray(tokens)) {
    throw new TypeError('tokens must be an array of strings');
  }
  let text = '';
  for (const token of tokens as readonly string[]) {
    text += `/${escaped(token)}`;
  }
  return minted(text);
}

/**
 * The reference tokens in order, decoded, with no escape: `~1` read as `/` and `~0` as `~`,
 * from the left, so that `~01` is the token `~1`. The array is new, and the caller may change
 * it.
 */
export function jsonPointerTokens(pointer: JsonPointer): string[] {
  if (pointer.length === 0) {
    return [];
  }
  const tokens = pointer.slice(1).split('/');
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? '';
    if (token.includes('~')) {
      // `~1` first: a `~0` read first would make the `~1` of `~01`, which is the token `~1`.
      tokens[i] = token.replaceAll('~1', '/').replaceAll('~0', '~');
    }
  }
  return tokens;
}

/** The pointer without its last token, or `undefined` for the pointer of no token. */
export function jsonPointerParent(pointer: JsonPointer): JsonPointer | undefined {
  return pointer.length === 0 ? undefined : minted(pointer.slice(0, pointer.lastIndexOf('/')));
}

/**
 * The pointer with `token`, decoded, after its last token.
 *
 * @throws RangeError if `token` holds a surrogate that is not half of a pair
 * @throws TypeError if `token` is not a string
 */
export function jsonPointerChild(pointer: JsonPointer, token: string): JsonPointer {
  return minted(`${pointer}/${escaped(token)}`);
}

/**
 * The pointer as a URI fragment identifier, RFC 6901 section 6, without a `#`: its text in
 * UTF-8, each octet RFC 3986's `fragment` admits written as itself, and every other as `%` and
 * two hexadecimal digits in upper case, as RFC 3986 section 2.1 recommends. A fragment has many
 * spellings; this is the one with the fewest percent-encodings, and every character of it is
 * ASCII.
 *
 * A pointer holds no lone surrogate. A string cast to `JsonPointer` that holds one has no UTF-8,
 * and is refused, as {@link jsonPointerFromTokens} refuses such a token.
 *
 * @throws RangeError if `pointer` holds a surrogate that is not half of a pair
 */
export function jsonPointerFragment(pointer: JsonPointer): string {
  let out = '';
  let run = 0;
  for (let i = 0; i < pointer.length; i++) {
    const unit = pointer.charCodeAt(i);
    if (isAdmitted(unit)) {
      continue;
    }
    out += pointer.slice(run, i);
    if (unit < 0x80) {
      out += percent(unit);
    } else if (unit < 0x800) {
      out += percent(0xc0 | (unit >> 6)) + percent(0x80 | (unit & 0x3f));
    } else if (isHighSurrogate(unit)) {
      if (!isLowSurrogate(pointer.charCodeAt(i + 1))) {
        throw loneSurrogate(i);
      }
      const codePoint = pointer.codePointAt(i) ?? 0;
      out +=
        percent(0xf0 | (codePoint >> 18)) +
        percent(0x80 | ((codePoint >> 12) & 0x3f)) +
        percent(0x80 | ((codePoint >> 6) & 0x3f)) +
        percent(0x80 | (codePoint & 0x3f));
      i++;
    } else if (isLowSurrogate(unit)) {
      throw loneSurrogate(i);
    } else {
      out +=
        percent(0xe0 | (unit >> 12)) +
        percent(0x80 | ((unit >> 6) & 0x3f)) +
        percent(0x80 | (unit & 0x3f));
    }
    run = i + 1;
  }
  return run === 0 ? pointer : out + pointer.slice(run);
}

/**
 * The length of {@link jsonPointerFragment}'s fragment of `pointer`, in code points, which are
 * each of ASCII: an admitted character one, and three for each octet of the UTF-8 of every other.
 */
export function fragmentLength(pointer: JsonPointer): number {
  let length = 0;
  for (let i = 0; i < pointer.length; i++) {
    const unit = pointer.charCodeAt(i);
    if (isAdmitted(unit)) {
      length += 1;
    } else if (unit < 0x80) {
      length += 3;
    } else if (unit < 0x800) {
      length += 6;
    } else if (isHighSurrogate(unit)) {
      length += 12;
      i++;
    } else {
      length += 9;
    }
  }
  return length;
}

function loneSurrogate(index: number): RangeError {
  return new RangeError(`the pointer holds a lone surrogate at index ${String(index)}`);
}

function percent(octet: number): string {
  return `%${DIGITS.charAt(octet >> 4)}${DIGITS.charAt(octet & 0xf)}`;
}

/** A token as a pointer's text writes it, refused where it is no string of code points. */
function escaped(token: string): string {
  if (typeof token !== 'string') {
    throw new TypeError('a token must be a string');
  }
  const lone = loneSurrogateIndex(token);
  if (lone >= 0) {
    throw new RangeError(`a token holds a lone surrogate at index ${String(lone)}`);
  }
  return escapedToken(token);
}

/** A token as a pointer's text writes it, a string its caller has judged. */
export function escapedToken(token: string): string {
  // `~` first: a `/` written first would have its `~1` written `~01`.
  return token.includes('~') || token.includes('/')
    ? token.replaceAll('~', '~0').replaceAll('/', '~1')
    : token;
}
