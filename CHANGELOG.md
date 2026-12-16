# Changelog

What each version of `@ltr8/jsonpointer` changed. Its `MAJOR.MINOR` is the project's, the same in
every port; its patch is this port's own.

## Unreleased

The first release. It reads and writes the JSON Pointers of RFC 6901. It depends on
`@ltr8/unicode-units`. The length a parser admits counts the code points of the text, and of the
UTF-8 of octets, each maximal subpart that is not UTF-8 counting one.

What breaks, against earlier builds of `main` (ltr8-io/ltr8-jsonpointer#31):

- **A refusal holds nothing of the input.** The message of a `JsonPointerSyntaxError` states the
  reason and the index and quotes nothing of the text, of a string or of a `Uint8Array`:
  `expected '0' or '1' after '~' at index 2 in "/a~2"` is now
  `not a JSON Pointer: the tilde at index 2 begins no escape`. The message of a
  `JsonPointerConstraintError` states the option and its limit:
  `"/aaa…" is longer than maxLength, 1024 code points` is now
  `the text is longer than maxLength, 1024 code points`. No error has a cause. A caller that
  matched a message matches `reason`, `index` and `constraint`, which are unchanged; a caller that
  showed the text quotes it itself, with `@ltr8/unicode-units`' `quote`.
- **The errors' constructors take no text**: `new JsonPointerSyntaxError(reason, index)` and
  `new JsonPointerConstraintError(constraint, limit?)`. A caller that made one drops the text.
