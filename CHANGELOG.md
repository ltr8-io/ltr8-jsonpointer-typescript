# Changelog

What each version of `@ltr8/jsonpointer` changed. The versions are the project's, the same in every
port.

## Unreleased

The first release. It reads and writes the JSON Pointers of RFC 6901. It depends on
`@ltr8/unicode-units`, and a refusal quotes the text by that library's quotation. The length a
parser admits counts the code points of the text, and of the UTF-8 of octets, each maximal subpart
that is not UTF-8 counting one.
