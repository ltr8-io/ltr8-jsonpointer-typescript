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
import { CallerRefusal, COUNTS, jsonpointerAdapter, LIBRARY, READ, WRITE } from './jsonpointer.js';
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
  it('fails a read refused for another reason, at another index, or of another kind', () => {
    const c = first((o) => o.format === 'pointer' && o.refused?.reason === 'ESCAPE');
    expect(
      planted(
        c,
        'read',
        refusing((e) => moved(e, 0)),
      ),
    ).toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing((e) => moved(e, 0, 'START')),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing((e) => moved(e, 1)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing(() => new JsonPointerConstraintError('MAX_LENGTH', 1024, 2000)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing(() => new RangeError('planted')),
      ),
    ).not.toEqual([]);
    const fragment = first((o) => o.format === 'fragment' && o.refused?.reason === 'PERCENT');
    expect(
      planted(
        fragment,
        'readValue',
        refusing((e) => moved(e, 0, 'CHARACTER')),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        fragment,
        'readString',
        refusing((e) => moved(e, -1)),
      ),
    ).not.toEqual([]);
    const text = first((o) => o.format === 'pointer' && o.refused?.reason === 'START');
    expect(
      planted(
        text,
        'writeString',
        refusing((e) => moved(e, 1)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        text,
        'writeString',
        refusing((e) => moved(e, 0, 'ESCAPE')),
      ),
    ).not.toEqual([]);
  });

  it('fails a refusal for a length of another count or bound, and a caller refusal of another', () => {
    const c = first((o) => o.format === 'pointer' && o.input !== undefined && ofLength(o));
    const count = c.refused?.count ?? 0;
    const set = c.options?.max_length;
    const bound = typeof set === 'number' ? set : 1024;
    const error = (b: number, n: number | undefined) => () =>
      new JsonPointerConstraintError('MAX_LENGTH', b, n);
    expect(planted(c, 'read', refusing(error(bound, count)))).toEqual([]);
    expect(planted(c, 'read', refusing(error(bound, count + 1)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(bound, undefined)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(bound + 1, count)))).not.toEqual([]);
    expect(planted(c, 'writeString', refusing(error(bound - 1, count)))).not.toEqual([]);
    expect(planted(c, 'writeString', refusing(error(bound, count + 1)))).not.toEqual([]);
    const value = first((o) => o.format === 'fragment' && o.value !== undefined && ofLength(o));
    const n = value.refused?.count ?? 0;
    expect(planted(value, 'writeParts', refusing(error(8192, n + 1)))).not.toEqual([]);
    expect(planted(value, 'write', refusing(error(8192, n - 1)))).not.toEqual([]);
    const handed = (original: Member, caller: boolean): Member =>
      caller
        ? refusing(
            () =>
              new CallerRefusal({
                kind: 'constraint',
                name: 'MAX_LENGTH',
                count: n + 1,
                caller: true,
              }),
          )(original)
        : original;
    expect(planted(value, 'writeParts', handed)).not.toEqual([]);
    expect(planted(value, 'writeParts', refusing(error(8193, n)))).not.toEqual([]);
    const least = first(
      (o) =>
        o.value !== undefined && o.refused?.constraint === 'min_length' && o.format === 'pointer',
    );
    expect(
      planted(
        least,
        'write',
        refusing(() => new JsonPointerConstraintError('MAX_LENGTH', 1024, least.refused?.count)),
      ),
    ).not.toEqual([]);
  });

  it("fails a caller refusal handed another bound, count or index than the library's", () => {
    const read = first((o) => o.format === 'pointer' && o.input !== undefined && ofLength(o));
    const write = first((o) => o.format === 'fragment' && o.value !== undefined && ofLength(o));
    const text = first((o) => o.format === 'pointer' && o.refused?.reason === 'ESCAPE');
    const lone = first((o) => o.format === 'pointer' && loneSurrogate(o));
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
    for (const c of [read, write, text, lone]) expect(handedTo(c, plus(0))).toEqual([]);
    expect(handedTo(read, plus(1))).not.toEqual([]);
    expect(handedTo(write, plus(1))).not.toEqual([]);
    expect(handedTo(text, plus(1))).not.toEqual([]);
    expect(handedTo(read, counted(1))).not.toEqual([]);
    expect(handedTo(write, counted(1))).not.toEqual([]);
    expect(handedTo(lone, unwritable)).not.toEqual([]);
  });

  it('fails a write of a lone surrogate written, refused for a length, or refused as a text', () => {
    const c = first((o) => o.format === 'pointer' && loneSurrogate(o));
    expect(planted(c, 'writeParts', () => () => '/a')).not.toEqual([]);
    expect(
      planted(
        c,
        'writeParts',
        refusing(() => new JsonPointerConstraintError('MAX_LENGTH', 1024, 2000)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'writeParts',
        refusing(() => new RangeError('planted')),
      ),
    ).not.toEqual([]);
    expect(planted(c, 'isWritableParts', () => () => true)).not.toEqual([]);
    const fragment = first((o) => o.format === 'fragment' && loneSurrogate(o));
    expect(
      planted(
        fragment,
        'writeParts',
        refusing(() => new JsonPointerSyntaxError('ENCODING', 0)),
      ),
    ).not.toEqual([]);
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
    expect(planted(c, 'read', () => () => other)).not.toEqual([]);
    expect(planted(c, 'tryRead', () => () => undefined)).not.toEqual([]);
    expect(planted(c, 'isValid', () => () => false)).not.toEqual([]);
    expect(planted(c, 'readValue', () => () => ['planted'])).not.toEqual([]);
    expect(planted(c, 'tryReadValue', () => () => ['planted'])).not.toEqual([]);
    expect(planted(c, 'readString', () => () => other)).not.toEqual([]);
    expect(planted(c, 'tryReadString', () => () => other)).not.toEqual([]);
    expect(planted(c, 'write', () => () => other)).not.toEqual([]);
    expect(planted(c, 'writeParts', () => () => other)).not.toEqual([]);
    expect(planted(c, 'isWritable', () => () => false)).not.toEqual([]);
    expect(planted(c, 'isWritableParts', () => () => false)).not.toEqual([]);
    expect(planted(c, 'writeString', () => (text) => `${String(text)}/`)).not.toEqual([]);
    expect(planted(c, 'isWritableString', () => () => false)).not.toEqual([]);
    // A fragment read from a spelling of more encodings than the one written.
    const fragment = first((o) => accepted('fragment')(o) && o.input !== o.written);
    expect(planted(fragment, 'write', () => () => fragment.input)).not.toEqual([]);
    expect(planted(fragment, 'writeParts', () => () => fragment.input)).not.toEqual([]);
    expect(planted(fragment, 'readValue', () => () => [])).not.toEqual([]);
    const refused = first((o) => o.format === 'pointer' && o.refused?.reason === 'START');
    expect(planted(refused, 'isValid', () => () => true)).not.toEqual([]);
    expect(planted(refused, 'tryRead', () => () => '')).not.toEqual([]);
    expect(planted(refused, 'isWritableString', () => () => true)).not.toEqual([]);
  });

  it('fails each answer of a token against an array', () => {
    const index = first(
      (o) => o.format === 'array-index' && JSON.stringify(o.accepted).includes('"value"'),
    );
    const after = first((o) => o.format === 'array-index' && o.input === '-');
    expect(planted(index, 'isJsonPointerArrayIndex', () => () => false)).not.toEqual([]);
    expect(planted(index, 'jsonPointerArrayIndex', () => () => undefined)).not.toEqual([]);
    expect(
      planted(index, 'jsonPointerArrayIndex', (original) => (...args) => {
        const held = original(...args);
        return typeof held === 'number' ? held + 1 : held;
      }),
    ).not.toEqual([]);
    expect(planted(after, 'jsonPointerArrayIndex', () => () => 0)).not.toEqual([]);
    expect(planted(after, 'isJsonPointerAfterLast', () => () => false)).not.toEqual([]);
    expect(planted(index, 'isJsonPointerAfterLast', () => () => true)).not.toEqual([]);
  });

  it('fails each question of a pointer itself answered wrongly', () => {
    const pointer = first(accepted('pointer'));
    const fragment = first((o) => accepted('fragment')(o) && o.input !== o.written);
    const empty = first(
      (o) => o.format === 'pointer' && Array.isArray(o.accepted) && o.accepted.length === 0,
    );
    const wrong = '/planted' as JsonPointer;
    // A text that the tokens planted beside it read back: the pointer made alone is wrong.
    const mark = '\u200B';
    const marked = {
      fromTokens: (tokens: readonly string[]) =>
        `${LIBRARY.fromTokens(tokens)}${mark}` as JsonPointer,
      tokens: (made: JsonPointer) => LIBRARY.tokens(made.replace(mark, '') as JsonPointer),
    };
    for (const c of [pointer, fragment]) {
      expect(asked(c, {})).toEqual([]);
      expect(asked(c, marked)).not.toEqual([]);
      expect(asked(c, { tokens: () => ['planted'] })).not.toEqual([]);
      expect(asked(c, { parent: () => wrong })).not.toEqual([]);
      expect(asked(c, { parent: () => undefined })).not.toEqual([]);
      expect(asked(c, { child: () => wrong })).not.toEqual([]);
      expect(asked(c, { empty: wrong })).not.toEqual([]);
      expect(
        asked(c, {
          fromTokens: (tokens) => (tokens.length === 0 ? wrong : LIBRARY.fromTokens(tokens)),
        }),
      ).not.toEqual([]);
    }
    expect(asked(empty, { parent: () => '' as JsonPointer })).not.toEqual([]);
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
    expect(asked(escaped, { read: respelt })).not.toEqual([]);
    expect(asked(fragment, { fragment: () => 'planted' })).not.toEqual([]);
    expect(asked(fragment, { fragment: () => fragment.input ?? '' })).not.toEqual([]);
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
    expect(planted(c, 'read', counted)).not.toEqual([]);
    expect(planted(c, 'readString', counted)).not.toEqual([]);
  });
});
