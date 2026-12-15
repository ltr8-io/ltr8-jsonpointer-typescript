import { isLongerThanUtf8Bytes, isShorterThanUtf8Bytes } from '@ltr8/unicode-units';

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

/**
 * The option on a text's length that refuses one, in the order they are judged.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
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

/** The first length `text` is not of, or `undefined`. */
export function brokenLength(
  text: string | Uint8Array,
  { minLength, maxLength }: Lengths,
): LengthConstraint | undefined {
  // Octets are their own count.
  if (
    minLength !== undefined &&
    (typeof text === 'string' ? isShorterThanUtf8Bytes(text, minLength) : text.length < minLength)
  ) {
    return 'MIN_LENGTH';
  }
  return (
    typeof text === 'string' ? isLongerThanUtf8Bytes(text, maxLength) : text.length > maxLength
  )
    ? 'MAX_LENGTH'
    : undefined;
}

/** What a text refused for a length is, in words, after the text itself. */
export function brokenLengthText(constraint: LengthConstraint, limit: number | undefined): string {
  const said =
    constraint === 'MIN_LENGTH' ? 'is shorter than minLength' : 'is longer than maxLength';
  return limit === undefined ? said : `${said}, ${String(limit)} UTF-8 bytes`;
}
