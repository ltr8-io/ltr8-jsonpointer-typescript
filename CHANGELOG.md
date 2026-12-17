# Changelog

What each version of `@ltr8/jsonpointer` changed. Its `MAJOR.MINOR` is the project's, the same in
every port; its patch is this port's own.

## Unreleased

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
