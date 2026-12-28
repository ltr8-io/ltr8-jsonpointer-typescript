# @ltr8/jsonpointer

`@ltr8/jsonpointer` is a TypeScript library for the JSON Pointer of
[RFC 6901](https://www.rfc-editor.org/rfc/rfc6901), in which a place within a JSON document is
written as text.

It is the TypeScript port of the ltr8-jsonpointer project, one library in several languages, whose
hub is [ltr8-io/ltr8-jsonpointer](https://github.com/ltr8-io/ltr8-jsonpointer). The documentation of
the ltr8 libraries is published at https://ltr8.io.

The current release is 1.0.0, on npm. What is described here is the next, which is not released:
a format in place of the parsers (From 1.0).

```sh
npm install @ltr8/jsonpointer
```

## Use

```ts
import {
  FRAGMENT_JSON_POINTER_FORMAT,
  jsonPointerChild,
  jsonPointerFromTokens,
  jsonPointerParent,
  jsonPointerTokens,
  STANDARD_JSON_POINTER_FORMAT,
} from '@ltr8/jsonpointer';

const TEXT = STANDARD_JSON_POINTER_FORMAT;
const pointer = TEXT.read('/paths/~1users/0'); // '/paths/~1users/0'
jsonPointerTokens(pointer); // ['paths', '/users', '0']
jsonPointerParent(pointer); // '/paths/~1users'
jsonPointerChild(pointer, 'x/y'); // '/paths/~1users/0/x~1y'
jsonPointerFromTokens(['a/b', 'm~n']); // '/a~1b/m~0n'

const FRAGMENT = FRAGMENT_JSON_POINTER_FORMAT;
FRAGMENT.read('/a%20b'); // '/a b': the part of a URI after its '#'
FRAGMENT.write(TEXT.read('/a b')); // '/a%20b'

TEXT.tryRead('a'); // undefined
TEXT.read('{"at":"/a/b"}', 7, 11); // '/a/b': a range of a larger text
```

A `JsonPointer` is its text, a string under a type of its own, so two are the same pointer exactly
when they are `===`, and one is a key of a `Map` as it stands. `EMPTY_JSON_POINTER`, `''`, is the
pointer of no token, which names the whole document.

Nothing here evaluates a pointer or holds a document: a caller takes the tokens to its own tree,
or folds them into its own value as they are read (The format), and asks of a token whether it
indexes an array there (RFC 6901 §4):

```ts
import { isJsonPointerAfterLast, jsonPointerArrayIndex } from '@ltr8/jsonpointer';

jsonPointerArrayIndex('10'); // 10
jsonPointerArrayIndex('01'); // undefined: no leading zero
isJsonPointerAfterLast('-'); // true: the element after the last
```

Relative JSON Pointer and JSON Patch are not here, nor is RFC 6901 §5's JSON string form, which is
a JSON string's own escaping.

## The format

A `JsonPointerFormat` reads a pointer and writes it, in one form and under one set of options. It
is frozen and holds no state, and each of its functions may be taken from it and called apart:
`const read = format.read` is the read bound to the format. `STANDARD_JSON_POINTER_FORMAT` and
`FRAGMENT_JSON_POINTER_FORMAT` are the two forms with no other option, and `jsonPointerFormat`
makes another:

```ts
import { jsonPointerFormat } from '@ltr8/jsonpointer';

const format = jsonPointerFormat({ form: 'FRAGMENT', minLength: 1, maxLength: 256 });
format.options; // { form: 'FRAGMENT', minLength: 1, maxLength: 256 }
jsonPointerFormat({ ...format.options }); // a format that reads and writes as it does
```

| Option         | What it holds                                                     | Where unset          |
| -------------- | ----------------------------------------------------------------- | -------------------- |
| `form`         | `TEXT`, a pointer's text (§3), or `FRAGMENT`, a URI fragment (§6) | `TEXT`               |
| `minLength`    | the least length of a text read or written, in code points        | 0                    |
| `maxLength`    | the greatest (How long a text may be)                             | the default          |
| `readRefusal`  | what a refused read throws (A caller's refusal)                   | the library's errors |
| `writeRefusal` | what a refused write throws                                       | the library's errors |

An option out of its range, or two that admit no text together, is refused where the format is
made, with a `RangeError`, and an option of the wrong type with a `TypeError`; never at a read.

Each read takes a `string`, or a `Uint8Array` of the text's UTF-8 in the text form and of the
fragment's ASCII in the fragment form, and reads `from` to `to` of it, the whole where they are not
given. An index is into the text given, from its start and not from `from`: UTF-16 units of a
string and octets of a `Uint8Array`.

Octets are read as the host holds them: a view's buffer, offset and length through the host's own
`%TypedArray%` getters, and each octet by index, so that no `length`, `subarray`, species or
iterator of a subclass of the caller's is used. A view over a detached buffer, and a view out of
its buffer's bounds, hold no octets, as a view of length 0 does. What is a `Uint8Array` is judged by
the host's brand alone, the `%TypedArray%` getter of `Symbol.toStringTag`: a subclass, a `Buffer`
and a `Uint8Array` of another realm are read. A proxy is no `Uint8Array`, a revoked one included,
and neither is a `DataView` or another typed array given `Uint8Array.prototype`, nor
`Object.create(Uint8Array.prototype)`: a read throws a `TypeError` for each and a check answers
`false`.

| Read                                       | Answers                                              |
| ------------------------------------------ | ---------------------------------------------------- |
| `read(text, from?, to?)`                   | the pointer                                          |
| `readValue(text, value, from?, to?)`       | the tokens folded into the caller's own value        |
| `readString(text, from?, to?)`             | the text as it was given, judged as `read` judges it |
| `tryRead`, `tryReadValue`, `tryReadString` | the same, or `undefined` where the read would refuse |
| `isValid(text, from?, to?)`                | whether the read would answer                        |

The reads of one format agree: each reads a text exactly where `read` does and refuses it for the
same reason at the same index. A quiet read and `isValid` make no error, and answer `undefined` and
`false` of a value that is no text. In the text form `read` and `readString` answer the same
characters, one under the pointer's type and one as a plain string; in the fragment form `read`
answers the pointer the fragment spells, `/a b` of `/a%20b`, and `readString` the fragment.

`readValue` is handed a `JsonPointerValue`, a fold: `start` is called once a read, and `token` once
for each reference token in order, decoded, after the whole text is judged and never for a text
refused. A start of the caller's, such as the document the pointer is evaluated in, is a closure:

```ts
const document = { a: [10, 20] };
const value = TEXT.readValue('/a/1', {
  start: () => document as unknown,
  token: (node, token) => (node as Record<string, unknown>)[token],
}); // 20
```

A fold that answers `null` or `undefined` is the caller's fault, and throws a `TypeError`.

| Write                                               | Answers                                           |
| --------------------------------------------------- | ------------------------------------------------- |
| `write(pointer)`                                    | the pointer's text in the format's form           |
| `writeParts(tokens)`                                | the text of the pointer of `tokens`, each decoded |
| `writeString(text)`                                 | `text` itself, where `readString` reads it        |
| `isWritable`, `isWritableParts`, `isWritableString` | whether the write would answer                    |

A check never throws for the value it is given, but what the caller's own code throws: it answers
`false` for what is no pointer, no array of strings or no string, where the write of the same
throws a `TypeError`. A check and a write read the tokens once, by index into the array, so that a
hole is a token that is no string, and judge and spell what they read. `readValue` reads the
value's `start` and `token` once a read, and calls each with the value as `this`.

A range is `from` and `to`, each a whole number or `undefined`, which is absent; `null` is no
whole number, and is a `RangeError`, as a range out of the text is.

A write answers a `string`, which the caller appends where it will; a refused write throws and
answers nothing. A pointer has one text in each form: in the text form the pointer itself, and in
the fragment form its UTF-8, each octet RFC 3986's `fragment` admits written as itself and every
other as `%` and two hexadecimal digits in upper case, which is what `jsonPointerFragment` writes.
A pointer holds no lone surrogate; a string cast to `JsonPointer` that holds one has no UTF-8, and
`jsonPointerFragment` throws a `RangeError` for it, as `jsonPointerFromTokens` does for such a
token, and a format's `write` a `TypeError`, since it is no pointer.

What a format writes, its read gives back as the same pointer, and what its read refuses it refuses
to write, for the same reason, constraint and bound. A write is held to `minLength` and `maxLength`
as a read is. That is the one place a pointer read may not be written, and only in the fragment
form, where a pointer has spellings of different lengths: a bound judges the text's spelling, and a
pointer read from `/%61%62` by `jsonPointerFormat({ form: 'FRAGMENT', minLength: 5 })` is written
`/ab`, which is shorter, and refused as `MIN_LENGTH`. In the text form a pointer is its one text.
`readString` and `writeString` go both ways under every option. A token that holds a lone
surrogate has no text in either form, and `writeParts` refuses it as `unwritable`, by default a
`JsonPointerTextError`, a `RangeError` whose `reason` is `LONE_SURROGATE`.

A caller with no `Uint8Array` to write into has the host's: `new
TextEncoder().encodeInto(format.write(pointer), destination)` writes the text's UTF-8.

## What it refuses

A text refused is a `JsonPointerSyntaxError`, a `SyntaxError`, with a `reason` and an `index`,
which counts UTF-16 units of a string and octets of a `Uint8Array`:

| `reason`    | What is wrong                                                                 |
| ----------- | ----------------------------------------------------------------------------- |
| `START`     | the text is not empty and does not begin with `/`                             |
| `ESCAPE`    | a `~` with neither `0` nor `1` after it                                       |
| `ENCODING`  | the text is no sequence of code points: a lone surrogate, or ill-formed UTF-8 |
| `CHARACTER` | in a fragment, a character RFC 3986's `fragment` does not admit               |
| `PERCENT`   | in a fragment, a `%` without two hexadecimal digits after it                  |

A minor version may add a reason; a caller that matches every reason keeps a default case.

Either error, this or the `JsonPointerConstraintError` of a length (How long a text may be), is a
`JsonPointerParserError`, the type `JsonPointerSyntaxError | JsonPointerConstraintError`, and
`isJsonPointerParserError(e)` tells one from any other value: what catching every refusal of a
read, and no other error, asks. `instanceof` narrows the union to each kind. No refusal of this
library is a limit, the kind no option moves: a `maxLength` may be raised to its greatest, and a
text past even that is refused as `MAX_LENGTH`, its `bound` the figure. A minor version may add a
kind of refusal, as it may a reason, so a caller that narrows over the kinds keeps a default arm.

A refusal holds nothing of the text, and is safe to log whatever the text was. Its message states
the reason and the index, `not a JSON Pointer: the tilde at index 2 begins no escape`, and no
message, field or cause holds a character or an octet of the text. A caller that shows the text
quotes it itself, with `@ltr8/unicode-units`' `quote`, or words its own refusal.

### A caller's refusal

A format is made with a `readRefusal` and a `writeRefusal`, each an object of one function for
each kind of refusal, which answers the error the format throws. None has a default; a caller that
words one kind and leaves the others to the library spreads the library's, `JSON_POINTER_READ_REFUSAL`
or `JSON_POINTER_WRITE_REFUSAL`. A refusal is called only where a read or a write that throws
refuses: never by a quiet read or a check. Each of its methods is read once, where the format is
made, and called with the caller's object as `this`; a method changed after, or a getter that
answers another function, changes nothing of the format. Each option is read once, too, and
`format.options` states what was read.

```ts
import { quote } from '@ltr8/unicode-units';
import { JSON_POINTER_READ_REFUSAL, jsonPointerFormat } from '@ltr8/jsonpointer';

const format = jsonPointerFormat({
  readRefusal: {
    ...JSON_POINTER_READ_REFUSAL,
    syntax: (text, from, to, _format, reason, index) =>
      new Error(
        typeof text === 'string'
          ? `${quote(text.slice(from, to))}: ${reason} at ${String(index - from)}`
          : `${reason} at ${String(index - from)}`,
      ),
  },
});
```

A read of octets hands the refusal the caller's `Uint8Array`, which this example does not quote.

| Method of `readRefusal` | Reached by                                            | Handed                                                                                           |
| ----------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `syntax`                | a text that is no pointer in the form                 | the text given, the very string or `Uint8Array`, `from`, `to`, the format, the reason, the index |
| `length`                | a text of a length `minLength` or `maxLength` refuses | the text, `from`, `to`, the format, the constraint, the length in code points, the bound         |

| Method of `writeRefusal` | Reached by                                    | Handed                                                     |
| ------------------------ | --------------------------------------------- | ---------------------------------------------------------- |
| `syntax`                 | `writeString` of a text that is no pointer    | the caller's text, the format, the reason, the index       |
| `length`                 | every write, of a text the bounds refuse      | the format, the constraint, the length, the bound: no text |
| `unwritable`             | `writeParts` of a token with a lone surrogate | the format and the reason: nothing of the value            |

A length is counted only for the refusal. The library's refusals hold nothing of what they are
handed, and a caller's may: its text is the caller's own.

### How long a text may be

| What is read   | Default | At most | Counted in                                                    |
| -------------- | ------- | ------- | ------------------------------------------------------------- |
| A pointer      | 1,024   | 8,192   | Code points of the text as it is written: `~0` counts two     |
| A URI fragment | 8,192   | 65,536  | Code points of the text as it is written: `%C3%A9` counts six |

The bounds are this library's and no standard's. A format of a greater `maxLength` takes a longer
text; a text longer than the greatest bound is for a reader of one's own.

A text past the bound is refused before any of it is read as a pointer, so it may be one or not. It
is refused for the constraint `MAX_LENGTH`: a `JsonPointerConstraintError`, a `RangeError` with the
`constraint`, the `count`, the text's length in code points, the `bound` it held the text to, the
`minLength` or `maxLength`, and no index, whose message says
`the text is longer than maxLength, 1024 code points` and nothing more of the text. A refused
write's `count` is the length of the text it would have written, in the format's form.
`minLength` refuses a shorter text as `MIN_LENGTH`. A minor version may add a constraint; a caller
that matches every constraint keeps a default case.

A write is bounded as a read is. A pointer made of its tokens, and its fragment written by
`jsonPointerFragment`, are not.

### Figures

Every figure is a `number`, since every value one can take is a safe integer: an index, `from` and
`to`, a length and a bound, each at most 65,536. No figure is a `bigint`. No refusal of this
library has an absent index: each syntax refusal names where it is.

## From 1.0

The parsers and the functions beside them are gone, and nothing stands in their place under the
old names. Each call of 1.0 is a call on a format:

| 1.0                                                                                        | Now                                                              |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `parseJsonPointer(text)`                                                                   | `STANDARD_JSON_POINTER_FORMAT.read(text)`                        |
| `tryParseJsonPointer(text)`                                                                | `STANDARD_JSON_POINTER_FORMAT.tryRead(text)`                     |
| `isValidJsonPointer(text)`                                                                 | `STANDARD_JSON_POINTER_FORMAT.isValid(text)`                     |
| `jsonPointerRefusal(text)`                                                                 | the error `read` throws, or a `readRefusal` of the caller's      |
| `parseJsonPointerFragment(text)` and its three                                             | the same on `FRAGMENT_JSON_POINTER_FORMAT`                       |
| `jsonPointerParser(options)`                                                               | `jsonPointerFormat(options)`                                     |
| `jsonPointerFragmentParser(options)`                                                       | `jsonPointerFormat({ ...options, form: 'FRAGMENT' })`            |
| `parser.parse`, `parser.tryParse`, `parser.isValid`                                        | `format.read`, `format.tryRead`, `format.isValid`                |
| `parser.refusal(text)`                                                                     | the error `format.read` throws                                   |
| `parser.options`, `minLength` absent where not given                                       | `format.options`, with `form`, and `minLength` 0 where not given |
| the types `JsonPointerParser`, `JsonPointerParserOptions`                                  | `JsonPointerFormat`, `JsonPointerFormatOptions`                  |
| the types `JsonPointerRefusal`, `JsonPointerSyntaxRefusal`, `JsonPointerConstraintRefusal` | none: the errors carry the same                                  |

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- One dependency, `@ltr8/unicode-units`, of the same family, which counts a text in code points
  and decodes UTF-8. Nothing outside the family.
- ESM and CommonJS builds, with type declarations for each.

## Building

```
./scripts/fetch-references.sh    # the conformance suite the tests read, from the hub
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

Every port of the project answers the same questions. The ports agree on `MAJOR.MINOR`, and the
patch is each port's own: every port at one `MAJOR.MINOR` has the same surface and gives the same
answers, but for the
[differences the hub lists](https://github.com/ltr8-io/ltr8-jsonpointer/blob/main/docs/differences.md).

A problem with this library, or with the project, is reported at the hub's
[issues](https://github.com/ltr8-io/ltr8-jsonpointer/issues), whichever port it concerns. Pull
requests are not accepted here: the ports must answer alike, so a change is made by the project
across every port at once, from an issue at the hub, which a pull request to one port cannot do. The
hub's [CONTRIBUTING.md](https://github.com/ltr8-io/ltr8-jsonpointer/blob/main/CONTRIBUTING.md) gives
the policy in full.

## Origin

`@ltr8/jsonpointer` is written for [TSON](https://tson.io) (Typed Schema Object Notation), whose
tree of values is addressed by JSON Pointers. It knows nothing of TSON and is useful without it.

## Licence

Copyright (c) 2026, [Litterat Pty Ltd](https://litterat.io).

Apache License 2.0; see [LICENSE](LICENSE).
