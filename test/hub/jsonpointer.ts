import * as PACKAGE from '../../src/index.js';
import {
  EMPTY_JSON_POINTER,
  FRAGMENT_JSON_POINTER_FORMAT,
  isJsonPointerAfterLast,
  isJsonPointerArrayIndex,
  type JsonPointer,
  jsonPointerArrayIndex,
  jsonPointerChild,
  JsonPointerConstraintError,
  type JsonPointerFormat,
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
  type Options,
  outcomeOf,
  type PackageExports,
  type PortRefusal,
  recorded,
  refusalFigures,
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
    writesValue: true,
  };
}

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

/** A refusal of the reader's caller refusal of a read, holding all the library handed it. */
function read(
  handed: { text: unknown; from: number; to: number; format: unknown },
  kind: RefusalKind,
  name: string,
  more: Partial<PortRefusal> = {},
): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: 'read', handed });
}

/** A refusal of the reader's caller refusal of a write, holding all the library handed it. */
function write(
  handed: { text?: unknown; format: unknown },
  kind: RefusalKind,
  name: string,
  more: Partial<PortRefusal> = {},
): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: 'write', handed });
}

/** The reader's read refusal: each method answers what it is handed. */
export const READ: JsonPointerReadRefusal = {
  syntax: (text, from, to, format, reason, index) =>
    read({ text, from, to, format }, 'syntax', reason, { index }),
  length: (text, from, to, format, constraint, count, bound) =>
    read({ text, from, to, format }, 'constraint', constraint, { count, bound }),
};

/** The reader's write refusal: each method answers what it is handed. */
export const WRITE: JsonPointerWriteRefusal = {
  syntax: (text, format, reason, index) => write({ text, format }, 'syntax', reason, { index }),
  length: (format, constraint, count, bound) =>
    write({ format }, 'constraint', constraint, { count, bound }),
  unwritable: (format, reason) => write({ format }, 'unwritable', reason),
};

/**
 * The library's refusal or the reader's in what was thrown, with each figure the error holds
 * whatever its class, so that an index or a count where none is due reaches the reader.
 */
function refusal(thrown: unknown): PortRefusal | undefined {
  if (thrown instanceof CallerRefusal) return thrown.refusal;
  if (thrown instanceof JsonPointerSyntaxError) {
    return { kind: 'syntax', name: thrown.reason, ...refusalFigures(thrown) };
  }
  if (thrown instanceof JsonPointerConstraintError) {
    return {
      kind: 'constraint',
      name: thrown.constraint,
      ...refusalFigures(thrown),
    };
  }
  if (thrown instanceof JsonPointerTextError) {
    return { kind: 'unwritable', name: thrown.reason, ...refusalFigures(thrown) };
  }
  return undefined;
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
 * The functions of the package that the questions of every accepted case ask, each called through
 * the reader's {@link recorded}, which tells the tally the function's own name: the factory of the
 * pointer they are asked of, and the functions of a pointer itself. The library's, but where a test
 * plants a wrong one in its place, named as the one it stands for.
 */
export interface PointerFunctions {
  readonly format: (options: JsonPointerFormatOptions) => JsonPointerFormat;
  readonly empty: JsonPointer;
  readonly fromTokens: (tokens: readonly string[]) => JsonPointer;
  readonly tokens: (pointer: JsonPointer) => readonly string[];
  readonly parent: (pointer: JsonPointer) => JsonPointer | undefined;
  readonly child: (pointer: JsonPointer, token: string) => JsonPointer;
  readonly fragment: (pointer: JsonPointer) => string;
}

/** The library's functions of a pointer. */
export const LIBRARY: PointerFunctions = {
  format: jsonPointerFormat,
  empty: EMPTY_JSON_POINTER,
  fromTokens: jsonPointerFromTokens,
  tokens: jsonPointerTokens,
  parent: jsonPointerParent,
  child: jsonPointerChild,
  fragment: jsonPointerFragment,
};

const REFUSAL_CLASS = "a class of the library's refusals, which the adapter's refusal reads";
const LIBRARY_REFUSAL =
  "the library's own refusal, for which the reader puts its caller refusals in its place; " +
  "test/format.test.ts holds it, 'of the library is frozen, and holds nothing of what it is " +
  "handed'";

/** The package's exports the reader does not ask, each with why. */
const EXPORTS: PackageExports = {
  index: PACKAGE,
  setAside: {
    JsonPointerConstraintError: REFUSAL_CLASS,
    JsonPointerSyntaxError: REFUSAL_CLASS,
    JsonPointerTextError: REFUSAL_CLASS,
    JSON_POINTER_READ_REFUSAL: LIBRARY_REFUSAL,
    JSON_POINTER_WRITE_REFUSAL: LIBRARY_REFUSAL,
    EMPTY_JSON_POINTER:
      'the pointer of no tokens, a constant and no function, which the questions of every ' +
      'accepted case hold to the empty text',
    isJsonPointerParserError:
      "a guard of a read's two errors, which judges no text; test/parser-error.test.ts holds it",
  },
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

/** The `max_length` a format holds, in its `options` as `maxLength`. */
function heldLength(format: object): number | undefined {
  const options: unknown = Reflect.get(format, 'options');
  const held: unknown =
    typeof options === 'object' && options !== null ? Reflect.get(options, 'maxLength') : undefined;
  return typeof held === 'number' ? held : undefined;
}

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
  const read = outcomeOf(() => recorded(fn.format, optionsOf(form, c.options)).read(text));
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

  const made = outcomeOf(() => recorded(fn.fromTokens, tokens));
  if (!('value' in made)) {
    out.push('jsonPointerFromTokens threw of the tokens accepted');
  } else {
    if (made.value !== text) {
      out.push(
        `the pointer made is ${JSON.stringify(made.value)}, expected ${JSON.stringify(text)}`,
      );
    }
    const back = outcomeOf(() => recorded(fn.tokens, made.value));
    const differs = 'value' in back ? jsonDiffers(back.value, tokens) : 'it threw';
    if (differs !== undefined) out.push(`jsonPointerTokens of the pointer made is ${differs}`);
  }

  const none = outcomeOf(() => recorded(fn.fromTokens, []));
  if (fn.empty !== '' || !('value' in none) || none.value !== '') {
    out.push('the pointer of no tokens has a text');
  }

  const read = pointerRead(fn, form, c);
  if ('fault' in read) return [...out, `no pointer was read: ${read.fault}`];
  const pointer = read.pointer;
  if (pointer !== text) {
    out.push(`the pointer read is ${JSON.stringify(pointer)}, expected ${JSON.stringify(text)}`);
  }

  const parent = outcomeOf(() => recorded(fn.parent, pointer));
  const last = tokens.at(-1);
  const want = last === undefined ? undefined : pointerText(tokens.slice(0, -1));
  if (!('value' in parent) || parent.value !== want) {
    out.push(`jsonPointerParent ${outcomeText(parent)}, expected ${JSON.stringify(want)}`);
  }
  if (last !== undefined && want !== undefined) {
    const child = outcomeOf(() => recorded(fn.child, want as JsonPointer, last));
    if (!('value' in child) || child.value !== text) {
      out.push(`jsonPointerChild ${outcomeText(child)}, expected ${JSON.stringify(text)}`);
    }
  }

  if (form === 'FRAGMENT') {
    const fragment = outcomeOf(() => recorded(fn.fragment, pointer));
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

/**
 * What {@link questions} asks of a case through {@link recorded}, by the library's names, of every
 * case's shape: nothing of a value or of options refused, which it asks no question of.
 */
function questionsRequired(form: JsonPointerForm, c: HubCase): readonly string[] {
  if (c.accepted === undefined || c.value !== undefined) return [];
  const tokens = tokensOf(c.accepted);
  return [
    jsonPointerFromTokens.name,
    jsonPointerTokens.name,
    jsonPointerFormat.name,
    jsonPointerParent.name,
    ...(tokens.length > 0 ? [jsonPointerChild.name] : []),
    ...(form === 'FRAGMENT' ? [jsonPointerFragment.name] : []),
  ];
}

function pointerFormat(fn: PointerFunctions, form: Form): FormatAdapter {
  return {
    listing: listing(form.reasons),
    factory: jsonPointerFormat.name,
    make: (options, asCaller) =>
      recorded(jsonPointerFormat, {
        ...optionsOf(form.name, options),
        ...(asCaller ? { readRefusal: READ, writeRefusal: WRITE } : {}),
      }),
    standard: form.standard,
    optionsRefusal: RangeError,
    reads: READS,
    writes: WRITES,
    writeText: { name: 'writeString', check: 'isWritableString' },
    refusal,
    value: pointerOf,
    valueFields: textTokens,
    around: AROUND,
    heldLength,
    more: (c) => questions(fn, form.name, c),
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
 * The three functions of a token against an array, the package's plain functions, as the reader
 * asks a format's members: each a read of a token, as a string and whole, that answers one member
 * of a case's `accepted`, and calls its function through {@link recorded}.
 */
const TOKEN_FUNCTIONS = Object.freeze({
  isJsonPointerArrayIndex: (token: string) => recorded(isJsonPointerArrayIndex, token),
  jsonPointerArrayIndex: (token: string) => recorded(jsonPointerArrayIndex, token),
  isJsonPointerAfterLast: (token: string) => recorded(isJsonPointerAfterLast, token),
});

const ARRAY_INDEX: FormatAdapter = {
  listing: { options: [], reasons: {}, constraints: [], writes: false, writesValue: false },
  // The adapter's own object of the package's three plain functions, each entry naming its export.
  factory: 'the functions of a token',
  factoryExported: false,
  make: (options, asCaller) => {
    if (options !== undefined) throw new TypeError('array-index has no option');
    if (asCaller) throw new TypeError("a function of a token takes no caller's refusal");
    return TOKEN_FUNCTIONS;
  },

  optionsRefusal: TypeError,
  // A function of a token takes no refusal, and no case of the format refuses.
  callerRefusals: false,
  reads: [
    {
      name: 'isJsonPointerArrayIndex',
      kind: 'raising',
      exported: isJsonPointerArrayIndex.name,
      ranged: false,
      answer: same,
      expected: (accepted) => member(accepted, 'array_index'),
    },
    {
      name: 'jsonPointerArrayIndex',
      kind: 'raising',
      exported: jsonPointerArrayIndex.name,
      ranged: false,
      answer: (answer) => (answer === undefined ? 'none' : (answer as Json)),
      expected: (accepted) => member(accepted, 'value'),
    },
    {
      name: 'isJsonPointerAfterLast',
      kind: 'raising',
      exported: isJsonPointerAfterLast.name,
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
  isJsonPointerAfterLast: 302,
  'isJsonPointerAfterLast(string)': 302,
  isJsonPointerArrayIndex: 302,
  'isJsonPointerArrayIndex(string)': 302,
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
  jsonPointerArrayIndex: 302,
  'jsonPointerArrayIndex(string)': 302,
  jsonPointerChild: 1077,
  jsonPointerFormat: 1148,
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

/** The hub's commit the figures are of, `HUB_PIN` of `scripts/fetch-references.sh`. */
export const PIN = '2c12baeca144dd31e583e82f239435b4dcd0ef36';

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 4031, skipped: {}, asked: ASKED };

/** The adapter of ltr8-jsonpointer, whose questions of a pointer ask the functions `fn`. */
export function jsonpointerAdapter(fn: PointerFunctions = LIBRARY): Adapter {
  return {
    hub: 'ltr8-jsonpointer',
    exports: EXPORTS,
    // The commit of the hub these figures are of, which scripts/fetch-references.sh fetches.
    pin: PIN,
    // A refusal's class name and the name of its reason or constraint; its figures.
    refusalFields: {
      name: 'name',
      reason: 'name',
      constraint: 'name',
      index: 'figure',
      count: 'figure',
      bound: 'bound',
    },
    formats: {
      pointer: pointerFormat(fn, POINTER_FORM),
      fragment: pointerFormat(fn, FRAGMENT_FORM),
      'array-index': ARRAY_INDEX,
    },
    counts: COUNTS,
  };
}
