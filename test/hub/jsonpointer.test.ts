import { describe, expect, it } from 'vitest';

import {
  EMPTY_JSON_POINTER,
  FRAGMENT_JSON_POINTER_FORMAT,
  isJsonPointerAfterLast,
  isJsonPointerArrayIndex,
  type JsonPointer,
  jsonPointerArrayIndex,
  jsonPointerChild,
  JsonPointerConstraintError,
  jsonPointerFormat,
  type JsonPointerForm,
  type JsonPointerFormat,
  jsonPointerFragment,
  jsonPointerFromTokens,
  jsonPointerParent,
  JsonPointerSyntaxError,
  JsonPointerTextError,
  jsonPointerTokens,
  type JsonPointerValue,
  STANDARD_JSON_POINTER_FORMAT,
} from '../../src/index.js';
import {
  codePointIndex,
  type Counts,
  describeHubSuite,
  hubCases,
  type Format,
  hasLoneSurrogate,
  type HubCase,
  type Json,
  jsonDiffers,
  judgeOptions,
  judgeRead,
  judgeWrite,
  type Question,
  utf8Index,
  suiteLimits,
} from './suite.js';

/**
 * ltr8-jsonpointer's stated cases, each asked of every entry point of a format: of the text form
 * and of the fragment form, its read, its read of the text as given and its read folded over the
 * tokens, each with its quiet form, and its check; each of a string and of octets, whole and as a
 * range of a larger text; the write of the value read and of a case's tokens; each way of making a
 * pointer; and the three questions of a token against an array. A case that states options is
 * asked of a format made with them, and one that states none of the format of no option and of
 * one made with none.
 *
 * A case's `input` is read as a string and, where it holds no lone surrogate, as its UTF-8
 * octets too, where a refusal's index counts octets. A case's `octets` are read as octets alone:
 * they are the UTF-8 of no string.
 *
 * Every pointer a case accepts or states is asked the questions the hub's README asks of every
 * accepted case: the text written read back, the tokens of the pointer made from them, the
 * parent and its child, the pointer of no token, and the fragment's pointer read against the one
 * made.
 */

const LENGTHS = ['min_length', 'max_length'];
const POINTER_REASONS = { START: true, ESCAPE: true, ENCODING: true };

/** A token holding a lone surrogate is no token, and the writer is refused it. */
const WRITER_REASONS = ['ENCODING'];

const FORMATS: Readonly<Record<string, Format>> = {
  pointer: {
    options: LENGTHS,
    reasons: POINTER_REASONS,
    constraints: LENGTHS,
    textConstraints: LENGTHS,
    writes: true,
    writerReasons: WRITER_REASONS,
  },
  fragment: {
    options: LENGTHS,
    reasons: { CHARACTER: true, PERCENT: true, ...POINTER_REASONS },
    constraints: LENGTHS,
    textConstraints: LENGTHS,
    writes: true,
    writerReasons: WRITER_REASONS,
  },
  'array-index': { options: [], reasons: {}, constraints: [], writes: false },
};

/** A form: the format of no option of it, and the greatest `max_length` of one. */
interface Form {
  readonly name: JsonPointerForm;
  readonly standard: JsonPointerFormat;
  readonly most: number;
}

const TEXT: Form = { name: 'TEXT', standard: STANDARD_JSON_POINTER_FORMAT, most: 8192 };
const FRAGMENT: Form = { name: 'FRAGMENT', standard: FRAGMENT_JSON_POINTER_FORMAT, most: 65_536 };

/** The fold that answers the tokens, as a caller's own value. */
const TOKENS: JsonPointerValue<readonly string[]> = {
  start: () => [],
  token: (tokens, token) => [...tokens, token],
};

/**
 * The format a case's options make, with no `min_length` where `least` is false. What is no
 * number is the library's to refuse, which fails the case.
 */
function formatOf(c: HubCase, form: Form, least = true): JsonPointerFormat {
  const { min_length: minLength, max_length: maxLength } = c.options ?? {};
  return jsonPointerFormat({
    form: form.name,
    ...(minLength === undefined || !least ? {} : { minLength: minLength as number }),
    ...(maxLength === undefined ? {} : { maxLength: maxLength as number }),
  });
}

/** The formats a case is asked of, by the name a difference states each under. */
function formatsOf(c: HubCase, form: Form): readonly (readonly [string, JsonPointerFormat])[] {
  const made: [string, JsonPointerFormat][] = [
    [`jsonPointerFormat(${form.name})`, formatOf(c, form)],
  ];
  if (c.options === undefined) {
    made.push([
      form === TEXT ? 'STANDARD_JSON_POINTER_FORMAT' : 'FRAGMENT_JSON_POINTER_FORMAT',
      form.standard,
    ]);
  }
  return made;
}

/** The tokens a case states, or `undefined` where the value is no array of strings. */
function tokensOf(value: Json): readonly string[] | undefined {
  return Array.isArray(value) && value.every((token) => typeof token === 'string')
    ? value
    : undefined;
}

/**
 * A text the case reads, as one read is given it: the whole of `text`, or a range `from` to `to`
 * of a larger one. `index` turns the library's index, into the text given, into the unit the case
 * states.
 */
interface Given {
  readonly kind: string;
  readonly text: string | Uint8Array;
  readonly from?: number;
  readonly to?: number;
  readonly index: (index: number) => number | undefined;
  /** The text as given, as `readString` answers it. */
  readonly asGiven: string;
}

/** The entry points of each format over one text, held to `c`, each of one kind of answer. */
function questions(c: HubCase, form: Form, given: Given): readonly Question<unknown>[] {
  const { text, from, to, kind } = given;
  const formats = formatsOf(c, form);
  const each = <T>(entry: string, ask: (format: JsonPointerFormat) => T): Record<string, T> =>
    Object.fromEntries(formats.map(([of, format]) => [`${of}.${entry}(${kind})`, ask(format)]));
  const syntax = (thrown: unknown) =>
    thrown instanceof JsonPointerSyntaxError
      ? { reason: thrown.reason, index: given.index(thrown.index) }
      : undefined;
  const constraint = (thrown: unknown) =>
    thrown instanceof JsonPointerConstraintError ? thrown.constraint.toLowerCase() : undefined;
  const pointer: Question<JsonPointer> = {
    raising: each('read', (format) => () => format.read(text, from, to)),
    optional: each('tryRead', (format) => () => format.tryRead(text, from, to)),
    boolean: each('isValid', (format) => () => format.isValid(text, from, to)),
    syntax,
    constraint,
    differs: (read, accepted) =>
      jsonDiffers(jsonPointerTokens(read), accepted) ??
      // A pointer has one text, so the pointer read is the text the case writes.
      (form === TEXT && read !== c.written
        ? `the pointer ${JSON.stringify(read)}, expected ${JSON.stringify(c.written)}`
        : undefined),
    write: (read) => formatOf(c, form, false).write(read),
  };
  const asGiven: Question<string> = {
    raising: each('readString', (format) => () => format.readString(text, from, to)),
    optional: each('tryReadString', (format) => () => format.tryReadString(text, from, to)),
    syntax,
    constraint,
    differs: (read) =>
      read === given.asGiven
        ? undefined
        : `the text ${JSON.stringify(read)}, expected ${JSON.stringify(given.asGiven)}`,
  };
  const folded: Question<readonly string[]> = {
    raising: each('readValue', (format) => () => format.readValue(text, TOKENS, from, to)),
    optional: each('tryReadValue', (format) => () => format.tryReadValue(text, TOKENS, from, to)),
    syntax,
    constraint,
    differs: (read, accepted) => jsonDiffers(read, accepted),
  };
  return [pointer, asGiven, folded] as readonly Question<unknown>[];
}

/**
 * The pointer of `tokens`, as each way of making one makes it: at once, and from the pointer of
 * no token a child at a time.
 */
function madeEachWay(tokens: readonly string[]): Readonly<Record<string, () => JsonPointer>> {
  return {
    jsonPointerFromTokens: () => jsonPointerFromTokens(tokens),
    jsonPointerChild: () =>
      tokens.reduce<JsonPointer>(
        (pointer, token) => jsonPointerChild(pointer, token),
        EMPTY_JSON_POINTER,
      ),
  };
}

/**
 * The questions the hub's README asks of every pointer a case accepts or states: `pointer` the
 * pointer read, or made where the case states a value; `tokens` its tokens as the case states
 * them.
 */
function derived(
  c: HubCase,
  form: Form,
  pointer: JsonPointer,
  tokens: readonly string[],
): string[] {
  const out: string[] = [];
  for (const [name, make] of Object.entries(madeEachWay(tokens))) {
    const made = make();
    const read = jsonDiffers(jsonPointerTokens(made), tokens);
    if (read !== undefined) out.push(`jsonPointerTokens of the pointer ${name} made read ${read}`);
    // A pointer has one text, so the pointer read from either form is the pointer made.
    if (made !== pointer) {
      out.push(
        `${name} made ${JSON.stringify(made)}, and the pointer is ${JSON.stringify(pointer)}`,
      );
    }
  }
  // A value a case states may be written longer than its read admits by default.
  const writer =
    c.value === undefined
      ? formatOf(c, form, false)
      : jsonPointerFormat({ form: form.name, maxLength: form.most });
  out.push(...judgeWrite(c, () => writer.write(pointer)).map((said) => `write: ${said}`));
  out.push(...judgeWrite(c, () => writer.writeParts(tokens)).map((said) => `writeParts: ${said}`));
  if (form === FRAGMENT) {
    out.push(
      ...judgeWrite(c, () => jsonPointerFragment(pointer)).map(
        (said) => `jsonPointerFragment: ${said}`,
      ),
    );
  }
  if (!writer.isWritable(pointer) || !writer.isWritableParts(tokens)) {
    out.push('isWritable or isWritableParts answered false of a pointer written');
  }
  if (c.written !== undefined) {
    const back = writer.tryRead(c.written);
    if (back !== pointer) {
      out.push(`the format of ${form.name} read the text written as ${JSON.stringify(back)}`);
    }
  }
  const parent = jsonPointerParent(pointer);
  const last = tokens.at(-1);
  if (last === undefined) {
    if (parent !== undefined) out.push(`jsonPointerParent answered ${JSON.stringify(parent)}`);
  } else {
    const expected = jsonPointerFromTokens(tokens.slice(0, -1));
    if (parent !== expected) {
      out.push(
        `jsonPointerParent answered ${JSON.stringify(parent)}, expected ${JSON.stringify(expected)}`,
      );
    } else if (jsonPointerChild(parent, last) !== pointer) {
      out.push('the parent with the last token as its child is not the pointer');
    }
  }
  if (EMPTY_JSON_POINTER !== '' || jsonPointerFromTokens([]) !== '') {
    out.push('the pointer of no token has a text that is not empty');
  }
  return out;
}

/**
 * A value the case states: written, or refused by each way of making the pointer and by the
 * format's write of tokens, whose refusal is a {@link JsonPointerTextError}.
 */
function judgeValue(c: HubCase, form: Form, tokens: readonly string[]): string[] {
  if (c.refused !== undefined) {
    const writer = jsonPointerFormat({ form: form.name, maxLength: form.most });
    const out = Object.entries(madeEachWay(tokens)).flatMap(([name, make]) =>
      judgeWrite(c, make, (thrown) => thrown instanceof RangeError).map(
        (said) => `${name}: ${said}`,
      ),
    );
    out.push(
      ...judgeWrite(
        c,
        () => writer.writeParts(tokens),
        (thrown) => thrown instanceof JsonPointerTextError,
      ).map((said) => `writeParts: ${said}`),
    );
    if (writer.isWritableParts(tokens))
      out.push('isWritableParts answered true of a value refused');
    return out;
  }
  return derived(c, form, jsonPointerFromTokens(tokens), tokens);
}

function judgeArrayIndex(c: HubCase): string[] {
  const token = c.input;
  const answer = c.accepted;
  if (token === undefined || typeof answer !== 'object' || Array.isArray(answer)) {
    return ['a case of array-index holds a token and an object accepted'];
  }
  const value = jsonPointerArrayIndex(token);
  const actual = {
    array_index: isJsonPointerArrayIndex(token),
    ...(value === undefined ? {} : { value }),
    after_last: isJsonPointerAfterLast(token),
  };
  const differs = jsonDiffers(actual, answer);
  return differs === undefined ? [] : [`the token was answered ${differs}`];
}

/** Characters about a text such as would continue a pointer: a range is read from among them. */
const BEFORE = '~';
const AFTER = '0/';

/** `octets` as a view of a larger array, the octets about it such as would continue a pointer. */
function within(octets: Uint8Array): Uint8Array {
  const buffer = Uint8Array.from([0x7e, ...octets, 0x30, 0x2f]);
  return buffer.subarray(1, 1 + octets.length);
}

/** `octets` inside a larger array, with the range that is them. */
function among(octets: Uint8Array): Uint8Array {
  return Uint8Array.from([0x7e, ...octets, 0x30, 0x2f]);
}

/** The texts a case reads, as each read is given one. */
function givens(c: HubCase): readonly Given[] {
  const out: Given[] = [];
  const text = c.input;
  const octetIndex = (at: number): number => at;
  const ascii = (octets: Uint8Array): string => String.fromCharCode(...octets);
  if (text !== undefined) {
    out.push({
      kind: 'string',
      text,
      index: (at) => codePointIndex(text, at),
      asGiven: text,
    });
    const larger = `${BEFORE}${text}${AFTER}`;
    out.push({
      kind: 'a range of a string',
      text: larger,
      from: BEFORE.length,
      to: BEFORE.length + text.length,
      index: (at) => codePointIndex(text, at - BEFORE.length),
      asGiven: text,
    });
    if (!hasLoneSurrogate(text)) {
      const octets = new TextEncoder().encode(text);
      out.push(
        { kind: 'UTF-8', text: octets, index: octetIndex, asGiven: text },
        { kind: 'a view of UTF-8', text: within(octets), index: octetIndex, asGiven: text },
        {
          kind: 'a range of UTF-8',
          text: among(octets),
          from: 1,
          to: 1 + octets.length,
          index: (at) => at - 1,
          asGiven: text,
        },
      );
    }
  } else if (c.octets !== undefined) {
    const octets = c.octets;
    const asGiven = ascii(octets);
    out.push(
      { kind: 'octets', text: octets, index: octetIndex, asGiven },
      { kind: 'a view of octets', text: within(octets), index: octetIndex, asGiven },
      {
        kind: 'a range of octets',
        text: among(octets),
        from: 1,
        to: 1 + octets.length,
        index: (at) => at - 1,
        asGiven,
      },
    );
  }
  return out;
}

/** The case as asked of octets: a code-point index becomes an octet's. */
function inOctets(c: HubCase): HubCase {
  const refused = c.refused;
  const text = c.input;
  if (text === undefined || refused?.index === undefined) return c;
  return { ...c, refused: { ...refused, index: utf8Index(text, refused.index) } };
}

/**
 * A text given to `writeString`: written as it is where every read accepts it, and refused where
 * they refuse it, for the same reason at the same index or the same constraint.
 */
function judgeWriteString(c: HubCase, form: Form): string[] {
  const text = c.input;
  if (text === undefined) return [];
  const out: string[] = [];
  for (const [name, format] of formatsOf(c, form)) {
    let written: string | undefined;
    let thrown: unknown;
    try {
      written = format.writeString(text);
    } catch (error) {
      thrown = error;
    }
    const writable = format.isWritableString(text);
    if (c.refused === undefined) {
      if (written !== text) out.push(`${name}.writeString wrote ${JSON.stringify(written)}`);
      if (!writable) out.push(`${name}.isWritableString answered false of a text accepted`);
      continue;
    }
    if (writable) out.push(`${name}.isWritableString answered true of a text refused`);
    if (c.refused.reason !== undefined) {
      if (
        !(thrown instanceof JsonPointerSyntaxError) ||
        thrown.reason !== c.refused.reason ||
        codePointIndex(text, thrown.index) !== c.refused.index
      ) {
        out.push(`${name}.writeString did not refuse for ${c.refused.reason}`);
      }
    } else if (
      !(thrown instanceof JsonPointerConstraintError) ||
      thrown.constraint.toLowerCase() !== c.refused.constraint
    ) {
      out.push(`${name}.writeString did not refuse for ${String(c.refused.constraint)}`);
    }
  }
  return out;
}

function judge(c: HubCase): string[] {
  if (c.format === 'array-index') return judgeArrayIndex(c);
  const form = c.format === 'fragment' ? FRAGMENT : TEXT;
  if (c.refused?.options === true) {
    return judgeOptions(
      c,
      { [`jsonPointerFormat(${form.name})`]: () => formatOf(c, form) },
      (thrown) => thrown instanceof RangeError && !(thrown instanceof JsonPointerConstraintError),
    );
  }

  if (c.value !== undefined) {
    const tokens = tokensOf(c.value);
    if (tokens === undefined) return ['the value is no array of strings'];
    return judgeValue(c, form, tokens);
  }

  if (c.input === undefined && c.octets === undefined) {
    return ['the case holds no input, no octets and no value'];
  }
  const out: string[] = [];
  for (const given of givens(c)) {
    const asked = typeof given.text === 'string' ? c : inOctets(c);
    const [pointer, ...others] = questions(c, form, given);
    if (pointer !== undefined) out.push(...judgeRead(asked, pointer));
    // The text as given and the fold have no writer: the pointer read is the one written.
    const { written: _written, ...unwritten } = asked;
    for (const question of others) out.push(...judgeRead(unwritten, question));
  }
  out.push(...judgeWriteString(c, form));

  if (c.accepted !== undefined) {
    const tokens = tokensOf(c.accepted);
    if (tokens === undefined) return [...out, 'accepted is no array of strings'];
    const read = formatOf(c, form).tryRead(c.input ?? c.octets ?? '');
    if (read === undefined) return out;
    out.push(...derived(c, form, read, tokens));
  }
  return out;
}

/** What the suite comes to at the pinned commit. It changes with the pin. */
const COUNTS: Counts = { run: 3903, skipped: {} };

describeHubSuite('ltr8-jsonpointer', FORMATS, judge, COUNTS);

/**
 * The README's list of limits, mapped onto this library's kinds of refusal: it has no limit kind,
 * so the list is empty, and no case is refused for a limit.
 */
describe(`ltr8-jsonpointer's limits`, () => {
  const where = hubCases('ltr8-jsonpointer');
  it.skipIf('missing' in where)('are none, so no case is refused for one', () => {
    if ('missing' in where) return;
    expect(suiteLimits(where.directory)).toEqual([]);
  });
});
