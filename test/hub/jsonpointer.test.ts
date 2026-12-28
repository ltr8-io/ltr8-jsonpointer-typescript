import { describe, expect, it } from 'vitest';

import {
  type JsonPointer,
  JsonPointerConstraintError,
  jsonPointerFormat,
  type JsonPointerFormat,
  type JsonPointerFormatOptions,
  type JsonPointerReadRefusal,
  type JsonPointerWriteRefusal,
  JsonPointerSyntaxError,
  type JsonPointerSyntaxReason,
  JsonPointerTextError,
} from '../../src/index.js';
import * as PACKAGE from '../../src/index.js';
import {
  ASKED_EXPORTS,
  CallerRefusal,
  COUNTS,
  jsonpointerAdapter,
  LIBRARY,
  READ,
  WRITE,
} from './jsonpointer.js';
import {
  codePointLength,
  describeHubSuite,
  describeReaderProofs,
  type Hub,
  hubCases,
  type HubCase,
  judgeCase,
  octetCodePoints,
  openHub,
  type Options,
  plantedAdapter,
  withMember,
} from './suite.js';

/**
 * ltr8-jsonpointer's stated cases, judged by the shared reader through this port's adapter; the
 * reader's proofs over them; and the answers of this library planted wrong, each failing a case.
 */

describeHubSuite(jsonpointerAdapter());
describeHubSuite({ ...jsonpointerAdapter(), counts: { ...COUNTS, run: COUNTS.run - 1 } }, true);
describeHubSuite(
  {
    ...jsonpointerAdapter(),
    counts: { ...COUNTS, asked: { ...COUNTS.asked, jsonPointerChild: 1076 } },
  },
  true,
);
describeReaderProofs(jsonpointerAdapter());

const SUITE = hubCases('ltr8-jsonpointer');
const OPENED = 'directory' in SUITE ? openHub(jsonpointerAdapter(), SUITE.directory) : undefined;
const HUB: Hub | undefined = OPENED === undefined || 'faults' in OPENED ? undefined : OPENED;
const ALL: readonly HubCase[] = HUB?.suite.files.flatMap((file) => file.cases) ?? [];

/** The first case of the suite that `fits`, which the reader passes as the library answers. */
function first(fits: (c: HubCase) => boolean): HubCase {
  const found = ALL.find(fits);
  if (found === undefined || HUB === undefined) throw new Error('the suite holds no such case');
  expect(judgeCase(HUB, found), found.id).toEqual([]);
  return found;
}

type Member = (...args: unknown[]) => unknown;

/** What the reader finds in `c` where `member` of its formats answers as `planted`. */
function planted(
  c: HubCase,
  member: string,
  plant: (original: Member, caller: boolean) => Member,
): readonly string[] {
  if (HUB === undefined) return [];
  const adapter = plantedAdapter(HUB.adapter, c.format, (made, caller) =>
    withMember(made, member, (original) => plant(original, caller)),
  );
  return judgeCase({ ...HUB, adapter }, c);
}

/**
 * A member of a format with the library's refusals that throws what `thrown` makes of the library's
 * refusal where the library refuses, and answers as it does elsewhere; of a format with the
 * reader's, the library's own.
 */
function refusing(
  thrown: (error: unknown) => unknown,
): (original: Member, caller?: boolean) => Member {
  return (original, caller = false) =>
    (...args) => {
      if (caller) return original(...args);
      try {
        return original(...args);
      } catch (error) {
        throw thrown(error);
      }
    };
}

/** The library's syntax refusal `error`, its index moved by `by` and its reason `reason`. */
function moved(error: unknown, by: number, reason?: JsonPointerSyntaxReason): unknown {
  if (!(error instanceof JsonPointerSyntaxError)) return error;
  return new JsonPointerSyntaxError(reason ?? error.reason, error.index + by);
}

/** The library's refusal `error`, without its own property `name`, as an error that holds none. */
function without(name: string): (error: unknown) => unknown {
  return (error) => {
    if (typeof error === 'object' && error !== null) {
      Object.defineProperty(error, name, { value: undefined });
    }
    return error;
  };
}

/** The library's refusal `error`, holding `figure` as its property `name`, as one may not. */
function holding(name: string, figure: number): (error: unknown) => unknown {
  return (error) => {
    if (typeof error === 'object' && error !== null) {
      Object.defineProperty(error, name, { value: figure });
    }
    return error;
  };
}

/**
 * That the reader found a difference in `found`, and that every one names `comparison`, the one
 * comparison a plant is made to prove.
 */
function differ(found: readonly string[], comparison: string): void {
  expect(found).not.toEqual([]);
  for (const difference of found) expect(difference).toContain(comparison);
}

/** `make`'s answer, made at the first call and kept. */
function once<T>(make: () => T): () => T {
  let held: { readonly value: T } | undefined;
  return () => {
    held ??= { value: make() };
    return held.value;
  };
}

/** The refusals the library hands the reader's caller refusals, in place of the reader's own. */
interface Handed {
  readonly read: JsonPointerReadRefusal;
  readonly write: JsonPointerWriteRefusal;
}

/**
 * What the reader finds in `c` where its formats with the reader's caller refusals are made with
 * `handed`, which pass the caller's refusals another figure than the library hands them.
 */
function handedTo(c: HubCase, handed: Handed): readonly string[] {
  if (HUB === undefined) return [];
  const fa = HUB.adapter.formats[c.format];
  if (fa === undefined) return ['no such format'];
  const make = (options: Options | undefined, caller: boolean): object => {
    const made = fa.make(options, false) as JsonPointerFormat;
    return caller
      ? jsonPointerFormat({ ...made.options, readRefusal: handed.read, writeRefusal: handed.write })
      : made;
  };
  const adapter = {
    ...HUB.adapter,
    formats: { ...HUB.adapter.formats, [c.format]: { ...fa, make } },
  };
  return judgeCase({ ...HUB, adapter }, c);
}

/** What the reader finds in `c` where the questions of a pointer ask `fn` in place of the library. */
function asked(c: HubCase, fn: Partial<typeof LIBRARY>): readonly string[] {
  if (HUB === undefined) return [];
  return judgeCase({ ...HUB, adapter: jsonpointerAdapter({ ...LIBRARY, ...fn }) }, c);
}

const accepted = (format: string) => (c: HubCase) =>
  c.format === format &&
  c.input !== undefined &&
  c.refused === undefined &&
  Array.isArray(c.accepted) &&
  c.accepted.length > 1;
const ofLength = (c: HubCase) =>
  c.refused?.constraint === 'max_length' && c.refused.count !== undefined;
const loneSurrogate = (c: HubCase) =>
  c.value !== undefined && c.refused?.reason === 'LONE_SURROGATE';

describe.skipIf(HUB === undefined)('the reader of ltr8-jsonpointer, given a wrong answer', () => {
  // Each plant below is held to the one comparison it names: every difference the reader states
  // of it names that comparison, so that with the comparison turned off the test fails.
  // The cases the plants are made in, found once the suite is read.
  const some = once(() => {
    const ascii = (o: HubCase) => o.input !== undefined && /^[\x20-\x7e]*$/u.test(o.input);
    const escape = first(
      (o) =>
        o.format === 'pointer' &&
        ascii(o) &&
        o.refused?.reason === 'ESCAPE' &&
        (o.refused.index ?? 0) + 1 < (o.input?.length ?? 0),
    );
    const start = first((o) => o.format === 'pointer' && ascii(o) && o.refused?.reason === 'START');
    const length = first((o) => o.format === 'pointer' && o.input !== undefined && ofLength(o));
    const count = length.refused?.count ?? 0;
    const set = length.options?.max_length;
    const bound = typeof set === 'number' ? set : 1024;
    const value = first((o) => o.format === 'fragment' && o.value !== undefined && ofLength(o));
    const valueCount = value.refused?.count ?? 0;
    const valueSet = value.options?.max_length;
    const valueBound = typeof valueSet === 'number' ? valueSet : 8192;
    const lone = first((o) => o.format === 'pointer' && loneSurrogate(o));
    return { escape, start, length, count, bound, value, valueCount, valueBound, lone };
  });
  const constraint = (b: number, n: number | undefined) => () =>
    new JsonPointerConstraintError('MAX_LENGTH', b, n);

  it('fails a refusal of another reason, or of another kind', () => {
    const { escape, start, value, lone } = some();
    differ(
      planted(
        escape,
        'read',
        refusing((e) => moved(e, 0, 'START')),
      ),
      'another kind or name',
    );
    differ(planted(escape, 'readValue', refusing(constraint(1024, 9))), 'another kind or name');
    differ(
      planted(
        start,
        'writeString',
        refusing((e) => moved(e, 0, 'ESCAPE')),
      ),
      'another kind',
    );
    differ(planted(lone, 'writeParts', refusing(constraint(1024, 9))), 'another kind or name');
    differ(
      planted(
        value,
        'writeParts',
        refusing(() => new JsonPointerTextError('LONE_SURROGATE')),
      ),
      'another kind or name',
    );
    differ(
      planted(
        escape,
        'readString',
        refusing(() => new RangeError('planted')),
      ),
      'threw',
    );
  });

  it('fails a refusal at another index, or of no index', () => {
    const { escape, start } = some();
    expect(
      planted(
        escape,
        'read',
        refusing((e) => moved(e, 0)),
      ),
    ).toEqual([]);
    differ(
      planted(
        escape,
        'read',
        refusing((e) => moved(e, 1)),
      ),
      'the index',
    );
    differ(
      planted(
        start,
        'writeString',
        refusing((e) => moved(e, 1)),
      ),
      'the index',
    );
    differ(planted(escape, 'readString', refusing(without('index'))), 'no index');
    // An index where none is due: every reason of this hub names one, and the engine compares no
    // index of a constraint, so no case of the suite can show one wrong.
  });

  it('fails a refusal for a length of another count, of none, or of one where none is due', () => {
    const { escape, length, count, bound, value, valueCount, valueBound, lone } = some();
    expect(planted(length, 'read', refusing(constraint(bound, count)))).toEqual([]);
    differ(planted(length, 'read', refusing(constraint(bound, count + 1))), 'the count');
    differ(planted(length, 'read', refusing(constraint(bound, undefined))), 'the count');
    differ(planted(length, 'writeString', refusing(constraint(bound, count + 1))), 'the count');
    differ(
      planted(value, 'writeParts', refusing(constraint(valueBound, valueCount + 1))),
      'the count',
    );
    differ(planted(value, 'write', refusing(constraint(valueBound, valueCount - 1))), 'the count');
    differ(
      planted(escape, 'read', refusing(holding('count', 3))),
      'a count, where the refusal holds none',
    );
    differ(
      planted(lone, 'writeParts', refusing(holding('count', 3))),
      'a count, where the refusal holds none',
    );
  });

  it('fails a refusal for a length of another bound', () => {
    const { length, count, bound, value, valueCount, valueBound } = some();
    differ(planted(length, 'read', refusing(constraint(bound + 1, count))), 'the bound');
    differ(planted(length, 'writeString', refusing(constraint(bound - 1, count))), 'the bound');
    differ(
      planted(value, 'writeParts', refusing(constraint(valueBound + 1, valueCount))),
      'the bound',
    );
  });

  it('fails a refusal of the caller of other figures than the library hands it', () => {
    const { value, valueCount } = some();
    const caller = (original: Member, asCaller: boolean): Member =>
      asCaller
        ? refusing(
            () =>
              new CallerRefusal({
                kind: 'constraint',
                name: 'MAX_LENGTH',
                count: valueCount + 1,
                caller: true,
              }),
          )(original)
        : original;
    differ(planted(value, 'writeParts', caller), 'the count');
  });

  it("fails a caller refusal handed another bound, count or index than the library's", () => {
    const { escape, start, length, value, lone } = some();
    const plus = (by: number): Handed => ({
      read: {
        syntax: (t, f, to, format, reason, index) =>
          READ.syntax(t, f, to, format, reason, index + by),
        length: (t, f, to, format, constraint, count, bound) =>
          READ.length(t, f, to, format, constraint, count, bound + by),
      },
      write: {
        syntax: (t, format, reason, index) => WRITE.syntax(t, format, reason, index + by),
        length: (format, constraint, count, bound) =>
          WRITE.length(format, constraint, count, bound + by),
        unwritable: (format, reason) => WRITE.unwritable(format, reason),
      },
    });
    const counted = (by: number): Handed => ({
      read: {
        ...READ,
        length: (t, f, to, format, constraint, count, bound) =>
          READ.length(t, f, to, format, constraint, count + by, bound),
      },
      write: {
        ...WRITE,
        length: (format, constraint, count, bound) =>
          WRITE.length(format, constraint, count + by, bound),
      },
    });
    const unwritable: Handed = {
      read: READ,
      write: { ...WRITE, unwritable: (format) => WRITE.length(format, 'MAX_LENGTH', 0, 0) },
    };
    for (const c of [length, value, escape, start, lone]) expect(handedTo(c, plus(0))).toEqual([]);
    // Each handed to the read's refusal alone, and then to the write's alone.
    const reads = (h: Handed): Handed => ({ read: h.read, write: WRITE });
    const writes = (h: Handed): Handed => ({ read: READ, write: h.write });
    differ(handedTo(length, reads(plus(1))), 'the bound');
    differ(handedTo(length, writes(plus(1))), 'the bound');
    differ(handedTo(value, writes(plus(1))), 'the bound');
    differ(handedTo(escape, reads(plus(1))), 'the index');
    differ(handedTo(start, writes(plus(1))), 'the index');
    differ(handedTo(length, reads(counted(1))), 'the count');
    differ(handedTo(length, writes(counted(1))), 'the count');
    differ(handedTo(value, writes(counted(1))), 'the count');
    differ(handedTo(lone, unwritable), 'another kind or name');
  });

  it('fails a write of a lone surrogate written, refused for a length, or refused as a text', () => {
    const c = first((o) => o.format === 'pointer' && loneSurrogate(o));
    differ(
      planted(c, 'writeParts', () => () => '/a'),
      '.writeParts',
    );
    differ(
      planted(
        c,
        'writeParts',
        refusing(() => new JsonPointerConstraintError('MAX_LENGTH', 1024, 2000)),
      ),
      '.writeParts',
    );
    differ(
      planted(
        c,
        'writeParts',
        refusing(() => new RangeError('planted')),
      ),
      '.writeParts',
    );
    differ(
      planted(c, 'isWritableParts', () => () => true),
      '.isWritableParts',
    );
    const fragment = first((o) => o.format === 'fragment' && loneSurrogate(o));
    differ(
      planted(
        fragment,
        'writeParts',
        refusing(() => new JsonPointerSyntaxError('ENCODING', 0)),
      ),
      '.writeParts',
    );
    expect(
      planted(
        fragment,
        'writeParts',
        refusing(() => new JsonPointerTextError('LONE_SURROGATE')),
      ),
    ).toEqual([]);
  });

  it('fails a value read, a text written and a check, each of one entry point alone', () => {
    const c = first(accepted('pointer'));
    const other = '/planted' as JsonPointer;
    const read = planted(c, 'read', () => () => other);
    expect(read.some((d) => d.includes('.read('))).toBe(true);
    differ(
      planted(c, 'tryRead', () => () => undefined),
      '.tryRead',
    );
    differ(
      planted(c, 'isValid', () => () => false),
      '.isValid',
    );
    differ(
      planted(c, 'readValue', () => () => ['planted']),
      '.readValue',
    );
    differ(
      planted(c, 'tryReadValue', () => () => ['planted']),
      '.tryReadValue',
    );
    differ(
      planted(c, 'readString', () => () => other),
      '.readString',
    );
    differ(
      planted(c, 'tryReadString', () => () => other),
      '.tryReadString',
    );
    differ(
      planted(c, 'write', () => () => other),
      '.write',
    );
    differ(
      planted(c, 'writeParts', () => () => other),
      '.writeParts',
    );
    differ(
      planted(c, 'isWritable', () => () => false),
      '.isWritable',
    );
    differ(
      planted(c, 'isWritableParts', () => () => false),
      '.isWritableParts',
    );
    differ(
      planted(c, 'writeString', () => (text) => `${String(text)}/`),
      '.writeString',
    );
    differ(
      planted(c, 'isWritableString', () => () => false),
      '.isWritableString',
    );
    // A fragment read from a spelling of more encodings than the one written.
    const fragment = first((o) => accepted('fragment')(o) && o.input !== o.written);
    differ(
      planted(fragment, 'write', () => () => fragment.input),
      '.write',
    );
    differ(
      planted(fragment, 'writeParts', () => () => fragment.input),
      '.writeParts',
    );
    differ(
      planted(fragment, 'readValue', () => () => []),
      '.readValue',
    );
    const refused = first((o) => o.format === 'pointer' && o.refused?.reason === 'START');
    differ(
      planted(refused, 'isValid', () => () => true),
      '.isValid',
    );
    differ(
      planted(refused, 'tryRead', () => () => ''),
      '.tryRead',
    );
    differ(
      planted(refused, 'isWritableString', () => () => true),
      '.isWritableString',
    );
  });

  it('fails each answer of a token against an array', () => {
    const index = first(
      (o) => o.format === 'array-index' && JSON.stringify(o.accepted).includes('"value"'),
    );
    const after = first((o) => o.format === 'array-index' && o.input === '-');
    differ(
      planted(index, 'isJsonPointerArrayIndex', () => () => false),
      '.isJsonPointerArrayIndex',
    );
    differ(
      planted(index, 'jsonPointerArrayIndex', () => () => undefined),
      '.jsonPointerArrayIndex',
    );
    differ(
      planted(index, 'jsonPointerArrayIndex', (original) => (...args) => {
        const held = original(...args);
        return typeof held === 'number' ? held + 1 : held;
      }),
      '.jsonPointerArrayIndex',
    );
    differ(
      planted(after, 'jsonPointerArrayIndex', () => () => 0),
      '.jsonPointerArrayIndex',
    );
    differ(
      planted(after, 'isJsonPointerAfterLast', () => () => false),
      '.isJsonPointerAfterLast',
    );
    differ(
      planted(index, 'isJsonPointerAfterLast', () => () => true),
      '.isJsonPointerAfterLast',
    );
  });

  it('fails each question of a pointer itself answered wrongly', () => {
    const pointer = first(accepted('pointer'));
    const fragment = first((o) => accepted('fragment')(o) && o.input !== o.written);
    const empty = first(
      (o) => o.format === 'pointer' && Array.isArray(o.accepted) && o.accepted.length === 0,
    );
    const wrong = '/planted' as JsonPointer;
    // A text, of tokens, that the tokens planted beside it read back: the pointer made alone is
    // wrong.
    const mark = '\u200B';
    const marked = {
      fromTokens: (tokens: readonly string[]) =>
        tokens.length === 0
          ? LIBRARY.fromTokens(tokens)
          : (`${LIBRARY.fromTokens(tokens)}${mark}` as JsonPointer),
      tokens: (made: JsonPointer) => LIBRARY.tokens(made.replace(mark, '') as JsonPointer),
    };
    for (const c of [pointer, fragment]) {
      expect(asked(c, {})).toEqual([]);
      differ(asked(c, marked), 'the pointer made is');
      differ(asked(c, { tokens: () => ['planted'] }), 'jsonPointerTokens of the pointer made');
      differ(asked(c, { parent: () => wrong }), 'jsonPointerParent');
      differ(asked(c, { parent: () => undefined }), 'jsonPointerParent');
      differ(asked(c, { child: () => wrong }), 'jsonPointerChild');
      differ(asked(c, { empty: wrong }), 'the pointer of no tokens');
      differ(
        asked(c, {
          fromTokens: (tokens) => (tokens.length === 0 ? wrong : LIBRARY.fromTokens(tokens)),
        }),
        'the pointer of no tokens',
      );
    }
    differ(asked(empty, { parent: () => '' as JsonPointer }), 'jsonPointerParent');
    // The pointer read respelt in its last token alone, whose parent and child are right.
    const respelt = (options: JsonPointerFormatOptions, text: string | Uint8Array) =>
      LIBRARY.read(options, text).replace(/~0([^/]*)$/u, '~00$1') as JsonPointer;
    const lastEscaped = (o: HubCase) => {
      const tokens = Array.isArray(o.accepted) ? o.accepted : [];
      return (
        tokens.length > 1 &&
        tokens.every(
          (t, i) => typeof t === 'string' && t.includes('~') === (i === tokens.length - 1),
        )
      );
    };
    const escaped = first((o) => accepted('pointer')(o) && lastEscaped(o));
    differ(asked(escaped, { read: respelt }), 'the pointer read is');
    differ(asked(fragment, { fragment: () => 'planted' }), 'jsonPointerFragment');
    differ(asked(fragment, { fragment: () => fragment.input ?? '' }), 'jsonPointerFragment');
  });

  it('fails a range read whose index counts code points before its range', () => {
    // The index of a refusal of a range, moved as though the characters before the range were
    // counted in code points: a character beyond U+FFFF before it is two units and four octets.
    const counted =
      (original: Member) =>
      (...args: unknown[]) => {
        try {
          return original(...args);
        } catch (error) {
          const text = args[0];
          const from = args[1];
          if (!(error instanceof JsonPointerSyntaxError) || typeof from !== 'number') throw error;
          const before =
            typeof text === 'string'
              ? codePointLength(text.slice(0, from))
              : octetCodePoints((text as Uint8Array).subarray(0, from));
          throw new JsonPointerSyntaxError(error.reason, error.index - (from - before));
        }
      };
    const c = first(
      (o) => o.format === 'pointer' && o.input !== undefined && o.refused?.reason === 'ESCAPE',
    );
    differ(planted(c, 'read', counted), 'index');
    differ(planted(c, 'readString', counted), 'index');
  });
});

/**
 * The package's exports the reader asks no question of, each with why: a new export is then a
 * fault here until the adapter asks it or it is set aside by name.
 */
const SET_ASIDE: Readonly<Record<string, string>> = {
  JSON_POINTER_READ_REFUSAL:
    "the library's read refusal, through which each format made without the reader's refusals " +
    "throws; format.test.ts holds it, 'of the library is frozen, and holds nothing of what it is " +
    "handed'",
  JSON_POINTER_WRITE_REFUSAL:
    "the library's write refusal, as JSON_POINTER_READ_REFUSAL, held by the same test",
  isJsonPointerParserError:
    "a type guard of a read's two errors, which judges no text; parser-error.test.ts holds it, " +
    "'isJsonPointerParserError'",
};

describe("the package's exports", () => {
  it('are those the adapter asks, and those set aside by name, both ways', () => {
    expect(Object.keys(PACKAGE).sort()).toEqual(
      [...Object.keys(ASKED_EXPORTS), ...Object.keys(SET_ASIDE)].sort(),
    );
    for (const [name, held] of Object.entries(ASKED_EXPORTS)) {
      expect(Reflect.get(PACKAGE, name), name).toBe(held);
    }
  });
});

describe("the port's declarations", () => {
  it('are none, as the hub states of the TypeScript', () => {
    expect(jsonpointerAdapter().declared ?? {}).toEqual({});
    expect(jsonpointerAdapter().differences ?? {}).toEqual({});
  });
});
