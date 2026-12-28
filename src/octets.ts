/**
 * Octets as the host holds them. A view's `buffer`, `byteOffset` and `length` are read through
 * `%TypedArray%.prototype`'s own getters, which run none of the caller's code and never throw for
 * a view, and the octets are read by index through a plain view the library makes. So no
 * `subarray`, `Symbol.species`, own property or iterator of the caller's is used.
 */

const TYPED_ARRAY: object = Object.getPrototypeOf(Uint8Array.prototype) as object;

function intrinsic(name: string | symbol): (this: unknown) => unknown {
  const descriptor = Object.getOwnPropertyDescriptor(TYPED_ARRAY, name);
  const get: unknown = descriptor === undefined ? undefined : Reflect.get(descriptor, 'get');
  if (typeof get !== 'function') {
    throw new TypeError(`the host has no %TypedArray%.prototype.${String(name)}`);
  }
  return get as (this: unknown) => unknown;
}

const BUFFER = intrinsic('buffer');
const BYTE_OFFSET = intrinsic('byteOffset');
const LENGTH = intrinsic('length');
const TO_STRING_TAG = intrinsic(Symbol.toStringTag);
const PLAIN = Uint8Array;
const NONE = new PLAIN(0);

/**
 * Whether a value is a `Uint8Array` of this realm. The host's brand, the getter of
 * `%TypedArray%.prototype[Symbol.toStringTag]`, answers `'Uint8Array'` of a `Uint8Array` alone, a
 * subclass and a `Buffer` among them, and `undefined` of anything else, a `DataView` or another
 * typed array given `Uint8Array.prototype` among them; it runs none of the caller's code and
 * throws for nothing. `instanceof` after it refuses a `Uint8Array` of another realm, as 1.0.0 did.
 */
export function isUint8Array(value: unknown): value is Uint8Array {
  return TO_STRING_TAG.call(value) === 'Uint8Array' && value instanceof PLAIN;
}

/**
 * A plain view of the octets a `Uint8Array` holds, the library's own: of length 0 for a view of
 * none, for a view over a detached buffer and for a view out of its buffer's bounds, whose
 * `length` the host answers 0.
 */
export function octetsOf(view: Uint8Array): Uint8Array {
  const length = LENGTH.call(view) as number;
  if (length === 0) {
    return NONE;
  }
  return new PLAIN(BUFFER.call(view) as ArrayBuffer, BYTE_OFFSET.call(view) as number, length);
}
