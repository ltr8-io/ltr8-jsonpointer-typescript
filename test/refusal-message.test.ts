import { describe, expect, it } from 'vitest';
import {
  JsonPointerConstraintError,
  jsonPointerFragmentParser,
  jsonPointerParser,
  JsonPointerSyntaxError,
  parseJsonPointer,
  parseJsonPointerFragment,
} from '../src/index.js';
import { ascii, utf8 } from './support.js';

/**
 * A refusal's message states the reason and the index, and a constraint's the option and its
 * limit, and nothing of the text, so that it can be logged whatever the text: the same text
 * refused for the same reason at the same index has the same message.
 */
function messageOf(read: () => unknown): string {
  try {
    read();
  } catch (e) {
    if (e instanceof JsonPointerSyntaxError || e instanceof JsonPointerConstraintError) {
      return e.message;
    }
    throw e;
  }
  return 'accepted';
}

describe('the message of a refusal', () => {
  const texts: readonly (readonly [string, string])[] = [
    ['a', 'not a JSON Pointer: the character at index 0 is not the slash a pointer begins with'],
    ['/a~\n', 'not a JSON Pointer: the tilde at index 2 begins no escape'],
    ['/\ud800', 'not a JSON Pointer: what is at index 1 is no Unicode character'],
    ['/~\n[INFO] forged', 'not a JSON Pointer: the tilde at index 1 begins no escape'],
    [
      '\u202e/a',
      'not a JSON Pointer: the character at index 0 is not the slash a pointer begins with',
    ],
    [`/${'a'.repeat(1000)}~`, 'not a JSON Pointer: the tilde at index 1001 begins no escape'],
  ];

  it.each(texts)('for the text %j states the reason and the index', (text, message) => {
    expect(messageOf(() => parseJsonPointer(text))).toBe(message);
  });

  const fragments: readonly (readonly [string, string])[] = [
    ['#/a', 'not a JSON Pointer: the character at index 0 is not one a URI fragment admits'],
    ['/a b', 'not a JSON Pointer: the character at index 2 is not one a URI fragment admits'],
    ['/\u00e9', 'not a JSON Pointer: the character at index 1 is not one a URI fragment admits'],
    [
      '/%4',
      'not a JSON Pointer: the percent sign at index 1 lacks two hexadecimal digits after it',
    ],
    ['/%C3', 'not a JSON Pointer: what is at index 1 is no Unicode character'],
    ['%41', 'not a JSON Pointer: the character at index 0 is not the slash a pointer begins with'],
    ['/%7E2', 'not a JSON Pointer: the tilde at index 1 begins no escape'],
  ];

  it.each(fragments)('for the fragment %j states the reason and the index', (text, message) => {
    expect(messageOf(() => parseJsonPointerFragment(text))).toBe(message);
  });

  it('of octets counts the index in octets', () => {
    expect(messageOf(() => parseJsonPointer(Uint8Array.of(0x2f, 0x61, 0xc3, 0x28)))).toBe(
      'not a JSON Pointer: what is at index 2 is no Unicode character',
    );
    expect(messageOf(() => parseJsonPointer(utf8('/\u00e9~')))).toBe(
      'not a JSON Pointer: the tilde at index 3 begins no escape',
    );
    expect(messageOf(() => parseJsonPointerFragment(Uint8Array.of(0x2f, 0xc3, 0xa9)))).toBe(
      'not a JSON Pointer: the character at index 1 is not one a URI fragment admits',
    );
    expect(messageOf(() => parseJsonPointerFragment(ascii('/a%')))).toBe(
      'not a JSON Pointer: the percent sign at index 2 lacks two hexadecimal digits after it',
    );
  });

  it('of a length states the option and its limit', () => {
    expect(messageOf(() => parseJsonPointer(`/${'a'.repeat(1024)}`))).toBe(
      'the text is longer than maxLength, 1024 code points',
    );
    expect(messageOf(() => parseJsonPointerFragment(`/${'a'.repeat(8192)}`))).toBe(
      'the text is longer than maxLength, 8192 code points',
    );
    expect(messageOf(() => jsonPointerParser({ minLength: 5 }).parse(utf8('/a')))).toBe(
      'the text is shorter than minLength, 5 code points',
    );
    expect(messageOf(() => jsonPointerFragmentParser({ maxLength: 2 }).parse('/ab'))).toBe(
      'the text is longer than maxLength, 2 code points',
    );
  });

  it('is built from the reason and the index, or the constraint and the limit, alone', () => {
    expect(new JsonPointerSyntaxError('ESCAPE', 7).message).toBe(
      'not a JSON Pointer: the tilde at index 7 begins no escape',
    );
    expect(new JsonPointerConstraintError('MIN_LENGTH', 3).message).toBe(
      'the text is shorter than minLength, 3 code points',
    );
    expect(new JsonPointerConstraintError('MAX_LENGTH').message).toBe(
      'the text is longer than maxLength',
    );
  });

  it('is of an error that is a SyntaxError, named for the library', () => {
    try {
      parseJsonPointer('/~');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(JsonPointerSyntaxError);
      expect(e).toBeInstanceOf(SyntaxError);
      expect((e as JsonPointerSyntaxError).name).toBe('JsonPointerSyntaxError');
      expect((e as JsonPointerSyntaxError).reason).toBe('ESCAPE');
      expect((e as JsonPointerSyntaxError).index).toBe(1);
    }
  });
});
