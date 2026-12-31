# Changelog

What each version of `@ltr8/jsonpointer` changed. Its `MAJOR.MINOR` is the project's, the same in
every port; its patch is this port's own.

## 1.1.0 - YYYY-MM-DD

A format in place of the parsers, for ltr8-io/ltr8-io-standards#99, as the Java port's is. Against
1.0.0 it removes released names; it is not released, and no version is set for it.

What a caller of 1.0.0 loses:

- `parseJsonPointer`, `tryParseJsonPointer`, `isValidJsonPointer` and `jsonPointerRefusal`, and the
  same four of a fragment.
- `jsonPointerParser` and `jsonPointerFragmentParser`, and the types `JsonPointerParser` and
  `JsonPointerParserOptions`, with a parser's `parse`, `tryParse`, `isValid`, `refusal` and
  `options`.
- The types `JsonPointerRefusal`, `JsonPointerSyntaxRefusal` and `JsonPointerConstraintRefusal`, the
  refusal as data. The errors carry the same.

What it gains:

- `JsonPointerFormat`: one frozen object that reads a pointer and writes it, made by
  `jsonPointerFormat(options)` of `form`, `minLength`, `maxLength`, `readRefusal` and
  `writeRefusal`. `STANDARD_JSON_POINTER_FORMAT` and `FRAGMENT_JSON_POINTER_FORMAT` are the two
  forms, `JsonPointerForm`, of no other option, and `format.options` answers what holds, the
  default included, `minLength` 0 where none was given.
- Its reads `read`, `readValue` and `readString`, with a `tryRead…` beside each and `isValid`, each
  of a string or a `Uint8Array`, whole or a range `from` to `to`, an index into the whole text. A
  range is new: 1.0.0 read no part of a larger text. `readValue` folds the tokens into a caller's
  own value through a `JsonPointerValue`, which is new.
- Its writes `write` of a pointer, `writeParts` of tokens and `writeString` of a text, each
  answering a string, with `isWritable`, `isWritableParts` and `isWritableString`, which never
  throw for the value they are given, but what the caller's own code throws: each answers `false`
  for what is no value of its kind, where the write throws `TypeError`. A check and a write read
  the tokens once, by index, so a hole is a token that is no string, and no iterator of the
  caller's is called.
- `JsonPointerReadRefusal` and `JsonPointerWriteRefusal`, whose methods answer the error a refused
  read or write throws; `JSON_POINTER_READ_REFUSAL` and `JSON_POINTER_WRITE_REFUSAL` are the
  library's. Each is handed the format that refused, then why. A read's are handed the very text
  the read was given and its range; its `length` the constraint, the count of code points, counted
  only for the refusal, and the bound. A write's `syntax`, of `writeString` alone, is handed the
  caller's text; its `length`, of every write, no text; its `unwritable`, of `writeParts` alone,
  the reason and nothing of the value.
- `JsonPointerConstraintError` carries `count`, the length refused in code points of the text in
  the format's form, beside its `bound`: of a read, the range's; of a write, the text's the write
  would have answered. It is the figure the caller's `length` refusal is handed.
- `JsonPointerTextError`, a `RangeError` with a `reason` of `JsonPointerTextReason`, whose one
  member is `LONE_SURROGATE`: what `writeParts` throws by default where a token holds a lone
  surrogate, which no form spells.

What changed:

- A write is held to the format's `maxLength` and `minLength`, as a read is, so
  `STANDARD_JSON_POINTER_FORMAT` refuses to write a pointer of more than 1,024 code points.
  `jsonPointerFragment`, which writes a fragment, is not held.
- The documentation said `%7E30` is the escape `~0`. It is not: it decodes to `~30`, whose `~3` is
  no escape, and is refused. `%7E0`, `~%30` and `%7E%30` are each the escape `~0`
  (ltr8-io/ltr8-jsonpointer#53).
- `jsonPointerFragment` of a string cast to `JsonPointer` that holds a lone surrogate throws a
  `RangeError`, as `jsonPointerFromTokens` does for such a token. 1.0.0 wrote octets that are no
  UTF-8 of anything, and from a lone high surrogate dropped the code unit after it: `/\uD800a`
  was written `/%F0%8D%A0%80`. A pointer the library made holds no lone surrogate, and is written
  as before.
- Octets are read through the host's own `%TypedArray%` getters and by index, and not through a
  subclass's `length`, `subarray`, species or iterator. A view over a detached buffer or out of its
  buffer's bounds holds no octets.
- What is a `Uint8Array` is judged by the host's brand alone, and the judgment never throws.
  - A `Uint8Array` of another realm is read as octets. 1.0.0 refused it as no text: a `TypeError`
    from `parse`, `undefined` from `tryParse` and `false` from `isValid`.
  - A `DataView` given `Uint8Array.prototype`, of which 1.0.0's `isValid`, `tryParse` and `parse`
    threw the host's `TypeError`, is no text: a check answers `false`, a quiet read `undefined`,
    and a read throws the library's `TypeError`.
  - So is another typed array given `Uint8Array.prototype`, which 1.0.0 read through its
    elements: of a `Uint8ClampedArray` of the octets of `/a`, 1.0.0 answered the pointer `/a`, and
    of a `Float64Array` or a `Uint16Array` it refused with `JsonPointerSyntaxError`, `START` or
    `ENCODING` at 0, where a read now throws `TypeError`.
  - A subclass and a `Buffer` are read, as at 1.0.0; `Object.create(Uint8Array.prototype)` is no
    text, as at 1.0.0.
- A refusal's methods are read once, where the format is made, and called with the caller's
  object as `this`; a method changed after changes nothing. `readValue` reads `start` and `token`
  once a read.
- The hub's suite is read at its commit `2c12bae`, written to version 3 of the case format, by the
  shared reader of the TypeScript ports: its writes held to the lengths, a write's refusal with its
  count, and `LONE_SURROGATE` of a token to write. It was read before at `0cefd12`, at version 2,
  whose cases are those 1.0.0 was held to.

`JsonPointer` and the functions of the value, the reasons, the constraints,
`JsonPointerSyntaxError` and `isJsonPointerParserError` are unchanged, and
`JsonPointerConstraintError` but for its `count`.

## 1.0.0 - 2026-12-17

The first release. It reads and writes the JSON Pointers of RFC 6901, as a pointer's text and as a
URI fragment identifier without its `#`, strictly (ltr8-io/ltr8-jsonpointer#7).

- `JsonPointer`, a pointer's text under a branded string type, and `EMPTY_JSON_POINTER`.
  `parseJsonPointer`, `tryParseJsonPointer`, `isValidJsonPointer` and `jsonPointerRefusal`, and
  the same four of a fragment, each of a string or of its UTF-8 octets in a `Uint8Array`. An index
  counts UTF-16 units of a string and octets of an array.
- `jsonPointerFromTokens`, `jsonPointerTokens`, `jsonPointerParent`, `jsonPointerChild` and
  `jsonPointerFragment`, which make, take apart and write a pointer.
- `jsonPointerParser` and `jsonPointerFragmentParser`, with the options `minLength` and
  `maxLength`. Every read holds its text to a length in code points: 1,024 for a pointer and 8,192
  for a fragment by default, and 8,192 and 65,536 at most. Each maximal subpart of octets that are
  no UTF-8 counts one (ltr8-io/ltr8-jsonpointer#12, ltr8-io/ltr8-jsonpointer#28).
- `JsonPointerSyntaxError`, a `SyntaxError` with a `reason` and an `index`, and
  `JsonPointerConstraintError`, a `RangeError` with a `constraint` and its `bound`, the figure the
  length was held to. Either is a `JsonPointerParserError`, which `isJsonPointerParserError` tells
  from any other value (ltr8-io/ltr8-jsonpointer#42). A later version may add a kind, as it may a
  reason, so a caller that narrows over the kinds keeps a default arm. A refusal holds nothing of
  the text: its message states the reason and the index, or the option and its bound, and no error
  has a cause (ltr8-io/ltr8-jsonpointer#31).
- `isJsonPointerArrayIndex`, `jsonPointerArrayIndex`, to 2^53 - 1, and `isJsonPointerAfterLast`,
  the questions RFC 6901 section 4 asks of a token.
- ESM and CommonJS builds with their type declarations, for Node 24 or a current browser. Its one
  dependency is `@ltr8/unicode-units`, which counts the length and decodes UTF-8.
