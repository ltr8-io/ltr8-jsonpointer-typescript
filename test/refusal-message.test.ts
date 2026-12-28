import { describe, expect, it } from 'vitest';
import {
  JsonPointerConstraintError,
  jsonPointerFormat,
  JsonPointerSyntaxError,
} from '../src/index.js';
import { ascii, utf8, FRAGMENT, POINTER, fragmentFormat } from './support.js';

/**
 * A refusal's message states the reason and the index, and a constraint's the option and its
 * bound, and nothing of the text, so that it can be logged whatever the text: the same text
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
    expect(messageOf(() => POINTER.read(text))).toBe(message);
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
    expect(messageOf(() => FRAGMENT.read(text))).toBe(message);
  });

  it('of octets counts the index in octets', () => {
    expect(messageOf(() => POINTER.read(Uint8Array.of(0x2f, 0x61, 0xc3, 0x28)))).toBe(
      'not a JSON Pointer: what is at index 2 is no Unicode character',
    );
    expect(messageOf(() => POINTER.read(utf8('/\u00e9~')))).toBe(
      'not a JSON Pointer: the tilde at index 3 begins no escape',
    );
    expect(messageOf(() => FRAGMENT.read(Uint8Array.of(0x2f, 0xc3, 0xa9)))).toBe(
      'not a JSON Pointer: the character at index 1 is not one a URI fragment admits',
    );
    expect(messageOf(() => FRAGMENT.read(ascii('/a%')))).toBe(
      'not a JSON Pointer: the percent sign at index 2 lacks two hexadecimal digits after it',
    );
  });

  it('of a length states the option and its bound', () => {
    expect(messageOf(() => POINTER.read(`/${'a'.repeat(1024)}`))).toBe(
      'the text is longer than maxLength, 1024 code points',
    );
    expect(messageOf(() => FRAGMENT.read(`/${'a'.repeat(8192)}`))).toBe(
      'the text is longer than maxLength, 8192 code points',
    );
    expect(messageOf(() => jsonPointerFormat({ minLength: 5 }).read(utf8('/a')))).toBe(
      'the text is shorter than minLength, 5 code points',
    );
    expect(messageOf(() => fragmentFormat({ maxLength: 2 }).read('/ab'))).toBe(
      'the text is longer than maxLength, 2 code points',
    );
  });

  it('is built from the reason and the index, or the constraint and the bound, alone', () => {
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
      POINTER.read('/~');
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
