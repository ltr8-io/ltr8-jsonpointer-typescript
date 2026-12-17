# @ltr8/jsonpointer

`@ltr8/jsonpointer` is a TypeScript library for the JSON Pointer of
[RFC 6901](https://www.rfc-editor.org/rfc/rfc6901), in which a place within a JSON document is
written as text.

It is the TypeScript port of the ltr8-jsonpointer project, one library in several languages, whose
hub is [ltr8-io/ltr8-jsonpointer](https://github.com/ltr8-io/ltr8-jsonpointer). The documentation of
the ltr8 libraries is published at https://ltr8.io.

The current release is 1.0.0, on npm:

```sh
npm install @ltr8/jsonpointer
```

## Use

```ts
import {
  jsonPointerChild,
  jsonPointerFragment,
  jsonPointerFromTokens,
  jsonPointerParent,
  jsonPointerRefusal,
  jsonPointerTokens,
  parseJsonPointer,
  parseJsonPointerFragment,
  tryParseJsonPointer,
} from '@ltr8/jsonpointer';

const pointer = parseJsonPointer('/paths/~1users/0'); // '/paths/~1users/0'
jsonPointerTokens(pointer); // ['paths', '/users', '0']
jsonPointerParent(pointer); // '/paths/~1users'
jsonPointerChild(pointer, 'x/y'); // '/paths/~1users/0/x~1y'
jsonPointerFromTokens(['a/b', 'm~n']); // '/a~1b/m~0n'

parseJsonPointerFragment('/a%20b'); // '/a b': the part of a URI after its '#'
jsonPointerFragment(parseJsonPointer('/a b')); // '/a%20b'

tryParseJsonPointer('a'); // undefined
jsonPointerRefusal('/a~2'); // { reason: 'ESCAPE', index: 2 }
```

A `JsonPointer` is its text, a string under a type of its own, so two are the same pointer exactly
when they are `===`, and one is a key of a `Map` as it stands. `EMPTY_JSON_POINTER`, `''`, is the
pointer of no token, which names the whole document. A read takes a string, or its UTF-8 octets as
a `Uint8Array`, one of another realm refused.

Nothing here evaluates a pointer or holds a document: a caller takes the tokens to its own tree,
and asks of a token whether it indexes an array there (RFC 6901 §4):

```ts
import { isJsonPointerAfterLast, jsonPointerArrayIndex } from '@ltr8/jsonpointer';

jsonPointerArrayIndex('10'); // 10
jsonPointerArrayIndex('01'); // undefined: no leading zero
isJsonPointerAfterLast('-'); // true: the element after the last
```

Relative JSON Pointer and JSON Patch are not here, nor is RFC 6901 §5's JSON string form, which is
a JSON string's own escaping.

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

`jsonPointerRefusal` and `jsonPointerFragmentRefusal` answer the same as frozen data and make no
error, and a `tryParse` and an `isValid` throw nothing, whatever they are given.

A refusal holds nothing of the text, and is safe to log whatever the text was. Its message states
the reason and the index, `not a JSON Pointer: the tilde at index 2 begins no escape`, and no
message, field or cause holds a character or an octet of the text. A caller that shows the text
quotes it itself, with `@ltr8/unicode-units`' `quote`:

```ts
import { quote } from '@ltr8/unicode-units';

const text = '/a~2';
const refusal = jsonPointerRefusal(text);
if (refusal !== undefined) console.log(`${quote(text)}: ${JSON.stringify(refusal)}`);
```

### How long a text may be

| What is read   | Default | At most | Counted in                                                    |
| -------------- | ------- | ------- | ------------------------------------------------------------- |
| A pointer      | 1,024   | 8,192   | Code points of the text as it is written: `~0` counts two     |
| A URI fragment | 8,192   | 65,536  | Code points of the text as it is written: `%C3%A9` counts six |

The bounds are this library's and no standard's. A parser takes a longer text:

```ts
import { jsonPointerParser, jsonPointerRefusal } from '@ltr8/jsonpointer';

const long = `/${'a'.repeat(2000)}`;
jsonPointerRefusal(long); // { constraint: 'MAX_LENGTH', bound: 1024 }
const parser = jsonPointerParser({ maxLength: 4096 });
parser.parse(long); // the pointer
```

`jsonPointerFragmentParser` makes one of a fragment. Each has `parse`, `tryParse`, `isValid` and
`refusal`. A text longer than the greatest bound is for a reader of one's own.

A text past the bound is refused before any of it is read as a pointer, so it may be one or not. It
is refused for the constraint `MAX_LENGTH`: a `JsonPointerConstraintError`, a `RangeError` with the
`constraint`, the `bound` it held the text to, the `minLength` or `maxLength`, and no index, whose
message says `the text is longer than maxLength, 1024 code points` and nothing more of the text. A
refusal tells it from a malformed text: `'constraint' in refusal`. `minLength` is optional, and
refuses a shorter text as `MIN_LENGTH`. A minor version may add a constraint; a caller that matches
every constraint keeps a default case.

Only a text that is read is bounded. A pointer made of its tokens, and the text and the fragment
written of one, may be longer than a read takes.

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
