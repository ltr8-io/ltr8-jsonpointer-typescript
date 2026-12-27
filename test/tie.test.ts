import { describe, expect, it } from 'vitest';
import {
  jsonPointerFormat,
  type JsonPointer,
  type JsonPointerFormat,
  type JsonPointerReadRefusal,
} from '../src/index.js';

/**
 * A caller that binds a field's type to one read and one write of a configured format, as a
 * schema-backed serializer does, through the public surface alone. TypeScript erases a type when
 * the program runs, so the binding is by name: a format's functions are bound to it already, and
 * a caller takes them as function values.
 */

/** The facets a schema states of a pointer: the form and the bounds on the text's length. */
interface PointerType {
  readonly form?: 'text' | 'fragment';
  readonly minLength?: number;
  readonly maxLength?: number;
}

/** A caller's diagnostic, which its refusal makes so that the caller words its own message. */
class Diagnostic extends Error {}

const DIAGNOSE: JsonPointerReadRefusal = {
  syntax: (_text, from, _to, _format, reason, index) =>
    new Diagnostic(`not a JSON Pointer: ${reason} at ${String(index - from)}`),
  length: (_text, _from, _to, _format, constraint, count, bound) =>
    new Diagnostic(`the pointer is ${String(count)} long, past ${constraint} ${String(bound)}`),
};

function configure(facets: PointerType): JsonPointerFormat {
  return jsonPointerFormat({
    ...(facets.form === undefined ? {} : { form: facets.form === 'text' ? 'TEXT' : 'FRAGMENT' }),
    ...(facets.minLength === undefined ? {} : { minLength: facets.minLength }),
    ...(facets.maxLength === undefined ? {} : { maxLength: facets.maxLength }),
    readRefusal: DIAGNOSE,
  });
}

/** One read, the same read of a range, and one write of a field's type. */
interface Tie<T> {
  readonly read: (text: string) => T;
  readonly ranged: (text: string, from: number, to: number) => T;
  readonly write: (value: T) => string;
}

/** A caller's own type of a pointer: its tokens, reversed. */
class Path {
  constructor(readonly reversed: readonly string[]) {}
}

const PATH = {
  start: (): Path => new Path([]),
  token: (path: Path, token: string): Path => new Path([token, ...path.reversed]),
};

function tiePointer(format: JsonPointerFormat): Tie<JsonPointer> {
  return { read: format.read, ranged: format.read, write: format.write };
}

function tieString(format: JsonPointerFormat): Tie<string> {
  return { read: format.readString, ranged: format.readString, write: format.writeString };
}

function tiePath(format: JsonPointerFormat): Tie<Path> {
  return {
    read: (text) => format.readValue(text, PATH),
    ranged: (text, from, to) => format.readValue(text, PATH, from, to),
    write: (path) => format.writeParts([...path.reversed].reverse()),
  };
}

describe('a caller that binds a field to a format', () => {
  const formats = [
    configure({}),
    configure({ form: 'fragment', maxLength: 64 }),
    configure({ form: 'text', minLength: 1 }),
  ];

  it('reads and writes the pointer, the text and a type of its own', () => {
    for (const format of formats) {
      const text = format.options.form === 'TEXT' ? '/a~1b/c' : '/a~1b/%63';
      const pointer = tiePointer(format);
      const read = pointer.read(text);
      expect(pointer.ranged(`[${text}]`, 1, 1 + text.length)).toBe(read);
      expect(format.read(pointer.write(read))).toBe(read);
      const string = tieString(format);
      expect(string.write(string.read(text))).toBe(text);
      const path = tiePath(format);
      const mine = path.read(text);
      expect(mine).toBeInstanceOf(Path);
      expect(mine.reversed).toStrictEqual(['c', 'a/b']);
      expect(path.ranged(`[${text}]`, 1, 1 + text.length)).toStrictEqual(mine);
      expect(path.read(path.write(mine))).toStrictEqual(mine);
    }
  });

  it('words its own refusal of a range, counted from the range', () => {
    const tie = tiePointer(configure({}));
    expect(() => tie.ranged('[/a~]', 1, 4)).toThrow(
      new Diagnostic('not a JSON Pointer: ESCAPE at 2'),
    );
    expect(() => tiePath(configure({ maxLength: 2 })).read('/abc')).toThrow(
      new Diagnostic('the pointer is 4 long, past MAX_LENGTH 2'),
    );
  });
});
