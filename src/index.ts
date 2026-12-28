/**
 * JSON Pointer, RFC 6901: a sequence of reference tokens, written as text in which each token
 * follows a `/`, and a `~` and a `/` within a token are written `~0` and `~1`.
 *
 * A pointer is read from its text (section 3) and from a URI fragment identifier (section 6),
 * as a string or as octets, and written back in both forms; it is made from its tokens and
 * gives them back, and a token is asked whether it indexes an array (section 4). The fragment
 * is RFC 3986's `fragment`, without the `#` that separates it from the rest of a URI.
 *
 * A pointer here is text and tokens. Nothing evaluates one against a document or holds a
 * document: a caller evaluating a pointer takes its tokens to its own tree. The JSON string
 * representation of section 5 is a JSON string's own escaping, which a JSON parser reads.
 * Relative JSON Pointer and JSON Patch, RFC 6902, are not here.
 *
 * A format reads and writes a pointer in one form under one set of options: the two of no other
 * option are `STANDARD_JSON_POINTER_FORMAT` and `FRAGMENT_JSON_POINTER_FORMAT`, and
 * `jsonPointerFormat` makes another. A text of more code points than the format's `maxLength`, by
 * default 1,024 for a pointer and 8,192 for a fragment, is refused before it is read, and a format
 * writes no longer text. Making a pointer from tokens, and its fragment, are not bounded.
 *
 * This is the whole surface, an explicit list.
 */

// The value: from and to its tokens, the one of no token, its parent and a child, its fragment.
export {
  EMPTY_JSON_POINTER,
  jsonPointerChild,
  jsonPointerFragment,
  jsonPointerFromTokens,
  jsonPointerParent,
  jsonPointerTokens,
  type JsonPointer,
} from './pointer.js';

// The format: a pointer read from its text or from a fragment, each a string or octets, whole or
// a range, and written back; the options it is made of, and what a refused read and write throw.
export {
  FRAGMENT_JSON_POINTER_FORMAT,
  JSON_POINTER_READ_REFUSAL,
  JSON_POINTER_WRITE_REFUSAL,
  STANDARD_JSON_POINTER_FORMAT,
  jsonPointerFormat,
  type JsonPointerForm,
  type JsonPointerFormat,
  type JsonPointerFormatOptions,
  type JsonPointerReadRefusal,
  type JsonPointerValue,
  type JsonPointerWriteRefusal,
  type ResolvedJsonPointerFormatOptions,
} from './format.js';

// A token against an array.
export {
  isJsonPointerAfterLast,
  isJsonPointerArrayIndex,
  jsonPointerArrayIndex,
} from './arrayIndex.js';

// Why and where a text was refused, and why a value has no text.
export {
  JsonPointerConstraintError,
  JsonPointerSyntaxError,
  JsonPointerTextError,
  isJsonPointerParserError,
  type JsonPointerConstraint,
  type JsonPointerParserError,
  type JsonPointerSyntaxReason,
  type JsonPointerTextReason,
} from './errors.js';
