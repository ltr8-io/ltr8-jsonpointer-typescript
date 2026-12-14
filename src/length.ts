/** The lengths a parser is given, each of which may be left out. */
export interface LengthOptions {
  readonly minLength?: number;
  readonly maxLength?: number;
}

/** The lengths a parser admits a text of, as they are settled: a count of the text's UTF-8 bytes. */
export interface Lengths {
  readonly minLength?: number;
  readonly maxLength: number;
}

/** The option on a text's length that refuses one, in the order they are judged. */
export type LengthConstraint = 'MIN_LENGTH' | 'MAX_LENGTH';

/** A length given, or `undefined`: an integer of 0 to `most`. */
function settledLength(option: string, value: unknown, most: number): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'number') {
    throw new TypeError(`${option} must be a number`);
  }
  if (!(Number.isInteger(value) && value >= 0 && value <= most)) {
    throw new RangeError(`${option} must be an integer of 0 to ${String(most)}`);
  }
  // Adding 0 makes a length written -0 the zero every other is.
  return value + 0;
}

/**
 * The lengths of options, frozen, `maxLength` at `usual` where it is not given. Neither may be
 * above `most`.
 *
 * @throws TypeError if `options` is no object, or a length is given and is not a number
 * @throws RangeError if a length is out of its range, or they admit no text between them
 */
export function settledLengths(options: LengthOptions, usual: number, most: number): Lengths {
  const given: unknown = options;
  if (typeof given !== 'object' || given === null) {
    throw new TypeError('options must be an object');
  }
  const minLength = settledLength('minLength', options.minLength, most);
  const maxLength = settledLength('maxLength', options.maxLength, most) ?? usual;
  if (minLength === undefined) {
    return Object.freeze({ maxLength });
  }
  if (minLength > maxLength) {
    throw new RangeError(
      `minLength, ${String(minLength)}, is above maxLength, ${String(maxLength)}, and no text is of both`,
    );
  }
  return Object.freeze({ minLength, maxLength });
}

/**
 * The UTF-8 bytes of the text, counted no further than past `most`. A lone surrogate, which has no
 * UTF-8, counts three.
 */
function bytesOf(text: string, most: number): number {
  let bytes = 0;
  for (let i = 0; i < text.length && bytes <= most; i++) {
    const point = text.codePointAt(i) ?? 0;
    if (point > 0xffff) {
      bytes += 4;
      i++;
    } else {
      bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : 3;
    }
  }
  return bytes;
}

/**
 * Whether `text`, a string or its UTF-8, is of more than `most` bytes. A string of `n` units is of
 * `n` to `3n`, so only one between is counted.
 */
function isLonger(text: string | Uint8Array, most: number): boolean {
  return (
    text.length > most ||
    (typeof text === 'string' && text.length * 3 > most && bytesOf(text, most) > most)
  );
}

/** The first length `text` is not of, or `undefined`. */
export function brokenLength(
  text: string | Uint8Array,
  { minLength, maxLength }: Lengths,
): LengthConstraint | undefined {
  if (minLength !== undefined && !isLonger(text, minLength - 1)) {
    return 'MIN_LENGTH';
  }
  return isLonger(text, maxLength) ? 'MAX_LENGTH' : undefined;
}

/** What a text refused for a length is, in words, after the text itself. */
export function brokenLengthText(constraint: LengthConstraint, limit: number | undefined): string {
  const said =
    constraint === 'MIN_LENGTH' ? 'is shorter than minLength' : 'is longer than maxLength';
  return limit === undefined ? said : `${said}, ${String(limit)} UTF-8 bytes`;
}
