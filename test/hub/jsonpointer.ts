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
  type JsonPointerFormatOptions,
  jsonPointerFragment,
  jsonPointerFromTokens,
  jsonPointerParent,
  type JsonPointerReadRefusal,
  JsonPointerSyntaxError,
  JsonPointerTextError,
  jsonPointerTokens,
  type JsonPointerValue,
  type JsonPointerWriteRefusal,
  STANDARD_JSON_POINTER_FORMAT,
} from '../../src/index.js';
import {
  type Adapter,
  type Counts,
  type FormatAdapter,
  hasLoneSurrogate,
  type HubCase,
  isFields,
  type Json,
  jsonDiffers,
  type Listing,
  noteAsked,
  type Options,
  outcomeOf,
  type PortRefusal,
  type ReadEntry,
  type RefusalKind,
  type WriteEntry,
} from './suite.js';

/**
 * ltr8-jsonpointer's adapter for the shared reader of `suite.ts`: what the hub's README lists of
 * each of the three formats, how this port makes `pointer` and `fragment` from a case's options,
 * with its own refusals and with the reader's caller refusals, what each of their reads and writes
 * answers as a case states it, and the three functions of a token against an array that are
 * `array-index`. Beside a format's reads and writes, every accepted case of `pointer` and
 * `fragment` asks the questions of the README's section of them (The questions every accepted case
 * asks), through the functions of the pointer itself.
 */

const LENGTHS = ['min_length', 'max_length'];

/** The reasons of a pointer's read, each of which names an index. */
const POINTER_REASONS = { START: true, ENCODING: true, ESCAPE: true };

function listing(reasons: Readonly<Record<string, boolean>>): Listing {
  return {
    options: LENGTHS,
    reasons,
    constraints: LENGTHS,
    textConstraints: LENGTHS,
    writes: true,
  };
}

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

function caller(kind: RefusalKind, name: string, more: Partial<PortRefusal> = {}): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: true });
}

/** The reader's read refusal: each method answers what it is handed. */
export const READ: JsonPointerReadRefusal = {
  syntax: (_text, _from, _to, _format, reason, index) => caller('syntax', reason, { index }),
  length: (_text, _from, _to, _format, constraint, count, bound) =>
    caller('constraint', constraint, { count, bound }),
};

/** The reader's write refusal: each method answers what it is handed. */
export const WRITE: JsonPointerWriteRefusal = {
  syntax: (_text, _format, reason, index) => caller('syntax', reason, { index }),
  length: (_format, constraint, count, bound) => caller('constraint', constraint, { count, bound }),
  unwritable: (_format, reason) => caller('unwritable', reason),
};

/**
 * The figures of a refusal the error holds, each where its property is present, whatever the
 * error's class: so that an index or a count where none is due reaches the reader, which faults it.
 */
function figures(thrown: object): Partial<Pick<PortRefusal, 'index' | 'count' | 'bound'>> {
  const of = (name: string): number | undefined => {
    const held: unknown = name in thrown ? Reflect.get(thrown, name) : undefined;
    return typeof held === 'number' ? held : undefined;
  };
  const index = of('index');
  const count = of('count');
  const bound = of('bound');
  return {
    ...(index === undefined ? {} : { index }),
    ...(count === undefined ? {} : { count }),
    ...(bound === undefined ? {} : { bound }),
  };
}

/** The library's refusal or the reader's in what was thrown. */
function refusal(thrown: unknown): PortRefusal | undefined {
  if (thrown instanceof CallerRefusal) return thrown.refusal;
  if (thrown instanceof JsonPointerSyntaxError) {
    return { kind: 'syntax', name: thrown.reason, ...figures(thrown), caller: false };
  }
  if (thrown instanceof JsonPointerConstraintError) {
    return { kind: 'constraint', name: thrown.constraint, ...figures(thrown), caller: false };
  }
  if (thrown instanceof JsonPointerTextError) {
    return { kind: 'unwritable', name: thrown.reason, ...figures(thrown), caller: false };
  }
  return undefined;
}

/** Whether what making a format threw is its refusal of the options: a plain `RangeError`. */
function refusesOptions(thrown: unknown): boolean {
  return thrown instanceof RangeError && Object.getPrototypeOf(thrown) === RangeError.prototype;
}

function integer(options: Options, name: string): number | undefined {
  const held = options[name];
  if (held === undefined) return undefined;
  if (typeof held !== 'number') throw new TypeError(`the option ${name} is no number`);
  return held;
}

/** The library's options of a case's options, in `form`. */
function optionsOf(form: JsonPointerForm, options: Options = {}): JsonPointerFormatOptions {
  for (const name of Object.keys(options)) {
    if (!LENGTHS.includes(name)) throw new TypeError(`the option ${name} is none of this library`);
  }
  const minLength = integer(options, 'min_length');
  const maxLength = integer(options, 'max_length');
  return {
    form,
    ...(minLength === undefined ? {} : { minLength }),
    ...(maxLength === undefined ? {} : { maxLength }),
  };
}

/** A case's tokens, as its `value` or its `accepted` states them. */
function tokensOf(value: Json): readonly string[] {
  if (!Array.isArray(value) || !value.every((token) => typeof token === 'string')) {
    throw new TypeError('the value is no array of tokens');
  }
  return value;
}

/**
 * The text of a pointer of `tokens`, spelt here from section 3 and not by the library: each token
 * after a `/`, its `~` written `~0` and its `/` written `~1`.
 */
function pointerText(tokens: readonly string[]): string {
  return tokens.map((token) => `/${token.replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
}

/** The fold that answers the tokens, as a caller's own value. */
const TOKENS: JsonPointerValue<readonly string[]> = {
  start: () => [],
  token: (tokens, token) => [...tokens, token],
};

/**
 * The functions of a pointer itself, outside a format, which the questions of every accepted case
 * ask, and the read of the pointer they are asked of: the library's, but where a test plants a
 * wrong one.
 */
export interface PointerFunctions {
  readonly read: (options: JsonPointerFormatOptions, text: string | Uint8Array) => JsonPointer;
  readonly empty: JsonPointer;
  readonly fromTokens: (tokens: readonly string[]) => JsonPointer;
  readonly tokens: (pointer: JsonPointer) => readonly string[];
  readonly parent: (pointer: JsonPointer) => JsonPointer | undefined;
  readonly child: (pointer: JsonPointer, token: string) => JsonPointer;
  readonly fragment: (pointer: JsonPointer) => string;
}

/** The library's functions of a pointer. */
export const LIBRARY: PointerFunctions = {
  read: (options, text) => jsonPointerFormat(options).read(text),
  empty: EMPTY_JSON_POINTER,
  fromTokens: jsonPointerFromTokens,
  tokens: jsonPointerTokens,
  parent: jsonPointerParent,
  child: jsonPointerChild,
  fragment: jsonPointerFragment,
};

/**
 * The name the tally gives each function of {@link PointerFunctions}: the name of the library's
 * function there, read from the function, so that a function planted in its place is tallied as
 * the one it stands for.
 */
const NAMES = {
  read: jsonPointerFormat.name,
  fromTokens: jsonPointerFromTokens.name,
  tokens: jsonPointerTokens.name,
  parent: jsonPointerParent.name,
  child: jsonPointerChild.name,
  fragment: jsonPointerFragment.name,
} as const;

/** `f`, which tells the tally `name` at each call and then is called: the one way it is asked. */
function recorded<A extends unknown[], R>(name: string, f: (...args: A) => R): (...args: A) => R {
  return (...args) => {
    noteAsked(name);
    return f(...args);
  };
}

/** Each function of `fn` through the recorder, by the name of the library's function. */
function recordedFunctions(fn: PointerFunctions): PointerFunctions {
  return {
    read: recorded(NAMES.read, fn.read),
    empty: fn.empty,
    fromTokens: recorded(NAMES.fromTokens, fn.fromTokens),
    tokens: recorded(NAMES.tokens, fn.tokens),
    parent: recorded(NAMES.parent, fn.parent),
    child: recorded(NAMES.child, fn.child),
    fragment: recorded(NAMES.fragment, fn.fragment),
  };
}

/**
 * Every export of the package this adapter asks, by its name: the formats and the factory, the
 * three functions of a token, the functions of a pointer, the empty pointer and the errors. The
 * test holds them to the package's exports both ways.
 */
export const ASKED_EXPORTS: Readonly<Record<string, unknown>> = {
  EMPTY_JSON_POINTER,
  FRAGMENT_JSON_POINTER_FORMAT,
  STANDARD_JSON_POINTER_FORMAT,
  JsonPointerConstraintError,
  JsonPointerSyntaxError,
  JsonPointerTextError,
  isJsonPointerAfterLast,
  isJsonPointerArrayIndex,
  jsonPointerArrayIndex,
  jsonPointerChild,
  jsonPointerFormat,
  jsonPointerFragment,
  jsonPointerFromTokens,
  jsonPointerParent,
  jsonPointerTokens,
};

/** What the port's value of a case's tokens is where a token holds a lone surrogate. */
const NO_POINTER = Symbol('no JsonPointer holds a lone surrogate');

/**
 * The port's value of a case's tokens: their text, spelt here from section 3, which is the
 * `JsonPointer` of them, since a pointer is its text; or {@link NO_POINTER} where a token holds a
 * lone surrogate, which no `JsonPointer` holds (The value): of such a value the write of a pointer
 * is no question, and the write of its tokens is. The library makes no value the reader writes.
 */
function pointerOf(fields: Json): JsonPointer | typeof NO_POINTER {
  const tokens = tokensOf(fields);
  return tokens.some(hasLoneSurrogate) ? NO_POINTER : (pointerText(tokens) as JsonPointer);
}

/**
 * The tokens of a pointer read, decoded here from section 3 and not by the library: the text after
 * each `/`, its `~1` read as `/` and then its `~0` as `~`.
 */
function textTokens(held: unknown): Json {
  if (typeof held !== 'string') throw new TypeError('the value read is no text');
  if (held === '') return [];
  return held
    .slice(1)
    .split('/')
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'));
}

const same = (answer: unknown): Json => answer as Json;
const asGiven = (_accepted: Json, given: string): Json => given;

/** The reads every format of a pointer has: the tokens read, by a pointer and by the fold. */
const READS: readonly ReadEntry[] = [
  { name: 'read', kind: 'raising' },
  { name: 'tryRead', kind: 'quiet' },
  { name: 'isValid', kind: 'whether' },
  { name: 'readValue', kind: 'raising', extra: [TOKENS], answer: same },
  { name: 'tryReadValue', kind: 'quiet', extra: [TOKENS], answer: same },
  { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
  { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
];

/** The write of a pointer and the write of its tokens, and their checks. */
const WRITES: readonly WriteEntry[] = [
  {
    name: 'write',
    check: 'isWritable',
    args: (_fields, held) => (typeof held === 'string' ? [held] : undefined),
  },
  { name: 'writeParts', check: 'isWritableParts', args: (fields) => [tokensOf(fields)] },
];

/**
 * Characters about a text such as would continue a form: a read from the larger text's start
 * reads a pointer that does not begin with `/`, and one to its end a `~` that ends it; the
 * character beyond U+FFFF before the text is two units of a string and four octets.
 */
const AROUND = { before: 'x\u{1F600}', after: '~' } as const;

/** Of a form, what its adapter is made of. */
interface Form {
  readonly name: JsonPointerForm;
  readonly standard: { readonly name: string; readonly format: object };
  readonly reasons: Readonly<Record<string, boolean>>;
}

/** The pointer the case's format reads of its text, or why there is none. */
function pointerRead(
  fn: PointerFunctions,
  form: JsonPointerForm,
  c: HubCase,
): { readonly pointer: JsonPointer } | { readonly fault: string } {
  const text = c.input ?? c.octets;
  if (text === undefined) return { fault: 'the case holds no text' };
  const read = outcomeOf(() => fn.read(optionsOf(form, c.options), text));
  return 'value' in read ? { pointer: read.value } : { fault: 'the read of the text threw' };
}

/**
 * The questions every accepted case asks, beside its format's reads and the write of the value
 * read, which the reader asks, each held to a text spelt here or stated by the case: the pointer
 * made from the tokens accepted is their text, and answers them; the pointer of no tokens has the
 * empty text; the pointer read is the text of its tokens, so that of a `fragment` it is the pointer
 * made; the parent of the pointer read is the text of all its tokens but the last, or there is none
 * of the empty pointer, and that text's child with the last token is the pointer's text; and of a
 * `fragment`, the fragment of the pointer read is the text written. The text of a pointer's tokens
 * is the case's `written` of a `pointer`, whose value is its text.
 */
function questions(fn: PointerFunctions, form: JsonPointerForm, c: HubCase): readonly string[] {
  if (c.accepted === undefined || c.value !== undefined) return [];
  const out: string[] = [];
  const tokens = tokensOf(c.accepted);
  const written = c.written ?? '';
  const text = form === 'TEXT' ? written : pointerText(tokens);

  const made = outcomeOf(() => fn.fromTokens(tokens));
  if (!('value' in made)) {
    out.push('jsonPointerFromTokens threw of the tokens accepted');
  } else {
    if (made.value !== text) {
      out.push(
        `the pointer made is ${JSON.stringify(made.value)}, expected ${JSON.stringify(text)}`,
      );
    }
    const back = outcomeOf(() => fn.tokens(made.value));
    const differs = 'value' in back ? jsonDiffers(back.value, tokens) : 'it threw';
    if (differs !== undefined) out.push(`jsonPointerTokens of the pointer made is ${differs}`);
  }

  const none = outcomeOf(() => fn.fromTokens([]));
  if (fn.empty !== '' || !('value' in none) || none.value !== '') {
    out.push('the pointer of no tokens has a text');
  }

  const read = pointerRead(fn, form, c);
  if ('fault' in read) return [...out, `no pointer was read: ${read.fault}`];
  const pointer = read.pointer;
  if (pointer !== text) {
    out.push(`the pointer read is ${JSON.stringify(pointer)}, expected ${JSON.stringify(text)}`);
  }

  const parent = outcomeOf(() => fn.parent(pointer));
  const last = tokens.at(-1);
  const want = last === undefined ? undefined : pointerText(tokens.slice(0, -1));
  if (!('value' in parent) || parent.value !== want) {
    out.push(`jsonPointerParent ${outcomeText(parent)}, expected ${JSON.stringify(want)}`);
  }
  if (last !== undefined && want !== undefined) {
    const child = outcomeOf(() => fn.child(want as JsonPointer, last));
    if (!('value' in child) || child.value !== text) {
      out.push(`jsonPointerChild ${outcomeText(child)}, expected ${JSON.stringify(text)}`);
    }
  }

  if (form === 'FRAGMENT') {
    const fragment = outcomeOf(() => fn.fragment(pointer));
    if (!('value' in fragment) || fragment.value !== written) {
      out.push(`jsonPointerFragment ${outcomeText(fragment)}, expected ${JSON.stringify(written)}`);
    }
  }
  return out;
}

/** An answer or what was thrown, as a difference states it. */
function outcomeText(outcome: { readonly value: unknown } | { readonly thrown: unknown }): string {
  return 'value' in outcome ? `answered ${JSON.stringify(outcome.value)}` : 'threw';
}

/** What {@link questions} asks of a case, by the names its recorder tells the tally. */
function questionsRequired(form: JsonPointerForm, c: HubCase): readonly string[] {
  if (c.accepted === undefined || c.value !== undefined) return [];
  const tokens = tokensOf(c.accepted);
  return [
    NAMES.fromTokens,
    NAMES.tokens,
    NAMES.read,
    NAMES.parent,
    ...(tokens.length > 0 ? [NAMES.child] : []),
    ...(form === 'FRAGMENT' ? [NAMES.fragment] : []),
  ];
}

function pointerFormat(fn: PointerFunctions, form: Form): FormatAdapter {
  return {
    listing: listing(form.reasons),
    factory: `jsonPointerFormat(${form.name})`,
    make: (options, asCaller) =>
      jsonPointerFormat({
        ...optionsOf(form.name, options),
        ...(asCaller ? { readRefusal: READ, writeRefusal: WRITE } : {}),
      }),
    standard: form.standard,
    refusesOptions,
    reads: READS,
    writes: WRITES,
    writeText: { name: 'writeString', check: 'isWritableString' },
    refusal,
    value: pointerOf,
    valueFields: textTokens,
    around: AROUND,
    more: (c) => questions(recordedFunctions(fn), form.name, c),
    moreRequired: (c) => questionsRequired(form.name, c),
  };
}

const POINTER_FORM: Form = {
  name: 'TEXT',
  standard: { name: 'STANDARD_JSON_POINTER_FORMAT', format: STANDARD_JSON_POINTER_FORMAT },
  reasons: POINTER_REASONS,
};

const FRAGMENT_FORM: Form = {
  name: 'FRAGMENT',
  standard: { name: 'FRAGMENT_JSON_POINTER_FORMAT', format: FRAGMENT_JSON_POINTER_FORMAT },
  reasons: { CHARACTER: true, PERCENT: true, ...POINTER_REASONS },
};

/** A member of a case's `accepted` of `array-index`, or `none` where it holds none. */
function member(accepted: Json, name: string): Json {
  if (!isFields(accepted)) throw new TypeError('accepted is no object of members');
  return accepted[name] ?? 'none';
}

/**
 * The three functions of a token against an array, as the reader asks a format's members: each a
 * read of a token, as a string and whole, that answers one member of a case's `accepted`.
 */
const TOKEN_FUNCTIONS = Object.freeze({
  isJsonPointerArrayIndex,
  jsonPointerArrayIndex,
  isJsonPointerAfterLast,
});

const ARRAY_INDEX: FormatAdapter = {
  listing: { options: [], reasons: {}, constraints: [], writes: false },
  factory: 'the array index functions',
  make: (options) => {
    if (options !== undefined) throw new TypeError('array-index has no option');
    return TOKEN_FUNCTIONS;
  },
  refusesOptions: () => false,
  reads: [
    {
      name: 'isJsonPointerArrayIndex',
      kind: 'raising',
      ranged: false,
      answer: same,
      expected: (accepted) => member(accepted, 'array_index'),
    },
    {
      name: 'jsonPointerArrayIndex',
      kind: 'raising',
      ranged: false,
      answer: (answer) => (answer === undefined ? 'none' : (answer as Json)),
      expected: (accepted) => member(accepted, 'value'),
    },
    {
      name: 'isJsonPointerAfterLast',
      kind: 'raising',
      ranged: false,
      answer: same,
      expected: (accepted) => member(accepted, 'after_last'),
    },
  ],
  refusal: () => undefined,
  readsOctets: false,
  around: AROUND,
};

/**
 * How many times over the suite at the pin the reader asks each entry point, as the tally names
 * it, every format a case is asked of counted. It changes with the pin.
 */
const ASKED: Readonly<Record<string, number>> = {
  'isJsonPointerAfterLast(string)': 604,
  'isJsonPointerArrayIndex(string)': 604,
  'isValid(UTF-8)': 7676,
  'isValid(a range of UTF-8)': 7676,
  'isValid(a range of a string)': 7979,
  'isValid(a range of octets)': 1542,
  'isValid(a view of UTF-8)': 7676,
  'isValid(a view of octets)': 1542,
  'isValid(octets)': 1542,
  'isValid(string)': 7979,
  isWritable: 4667,
  isWritableParts: 4745,
  isWritableString: 7979,
  'jsonPointerArrayIndex(string)': 604,
  jsonPointerChild: 1077,
  jsonPointerFormat: 1120,
  'jsonPointerFormat(FRAGMENT)': 14,
  'jsonPointerFormat(TEXT)': 14,
  jsonPointerFragment: 596,
  jsonPointerFromTokens: 2240,
  jsonPointerParent: 1120,
  jsonPointerTokens: 1120,
  'read back': 1120,
  'read(UTF-8)': 7676,
  'read(a range of UTF-8)': 7676,
  'read(a range of a string)': 7979,
  'read(a range of octets)': 1542,
  'read(a view of UTF-8)': 7676,
  'read(a view of octets)': 1542,
  'read(octets)': 1542,
  'read(string)': 7979,
  'readString(UTF-8)': 7676,
  'readString(a range of UTF-8)': 7676,
  'readString(a range of a string)': 7979,
  'readString(a range of octets)': 1542,
  'readString(a view of UTF-8)': 7676,
  'readString(a view of octets)': 1542,
  'readString(octets)': 1542,
  'readString(string)': 7979,
  'readValue(UTF-8)': 7676,
  'readValue(a range of UTF-8)': 7676,
  'readValue(a range of a string)': 7979,
  'readValue(a range of octets)': 1542,
  'readValue(a view of UTF-8)': 7676,
  'readValue(a view of octets)': 1542,
  'readValue(octets)': 1542,
  'readValue(string)': 7979,
  'tryRead(UTF-8)': 7676,
  'tryRead(a range of UTF-8)': 7676,
  'tryRead(a range of a string)': 7979,
  'tryRead(a range of octets)': 1542,
  'tryRead(a view of UTF-8)': 7676,
  'tryRead(a view of octets)': 1542,
  'tryRead(octets)': 1542,
  'tryRead(string)': 7979,
  'tryReadString(UTF-8)': 7676,
  'tryReadString(a range of UTF-8)': 7676,
  'tryReadString(a range of a string)': 7979,
  'tryReadString(a range of octets)': 1542,
  'tryReadString(a view of UTF-8)': 7676,
  'tryReadString(a view of octets)': 1542,
  'tryReadString(octets)': 1542,
  'tryReadString(string)': 7979,
  'tryReadValue(UTF-8)': 7676,
  'tryReadValue(a range of UTF-8)': 7676,
  'tryReadValue(a range of a string)': 7979,
  'tryReadValue(a range of octets)': 1542,
  'tryReadValue(a view of UTF-8)': 7676,
  'tryReadValue(a view of octets)': 1542,
  'tryReadValue(octets)': 1542,
  'tryReadValue(string)': 7979,
  write: 4667,
  writeParts: 4745,
  writeString: 7979,
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 4031, skipped: {}, asked: ASKED };

/** The adapter of ltr8-jsonpointer, whose questions of a pointer ask the functions `fn`. */
export function jsonpointerAdapter(fn: PointerFunctions = LIBRARY): Adapter {
  return {
    hub: 'ltr8-jsonpointer',
    formats: {
      pointer: pointerFormat(fn, POINTER_FORM),
      fragment: pointerFormat(fn, FRAGMENT_FORM),
      'array-index': ARRAY_INDEX,
    },
    counts: COUNTS,
  };
}
