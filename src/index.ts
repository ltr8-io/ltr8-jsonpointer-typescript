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
 * A text of more code points than the library's own default, 1,024 for a pointer and 8,192 for a
 * fragment, is refused before it is read. A parser made with a `maxLength` takes another. Making a
 * pointer and writing one are not bounded.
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

// The value from its text and from a fragment, each a string or octets, and why either refuses: of
// the default lengths, or of those a parser is made with.
export {
  isValidJsonPointer,
  isValidJsonPointerFragment,
  jsonPointerFragmentParser,
  jsonPointerFragmentRefusal,
  jsonPointerParser,
  jsonPointerRefusal,
  parseJsonPointer,
  parseJsonPointerFragment,
  tryParseJsonPointer,
  tryParseJsonPointerFragment,
  type JsonPointerParser,
  type JsonPointerParserOptions,
} from './parser.js';

// A token against an array.
export {
  isJsonPointerAfterLast,
  isJsonPointerArrayIndex,
  jsonPointerArrayIndex,
} from './arrayIndex.js';

// Why and where a text was refused: thrown, and as data.
export {
  JsonPointerConstraintError,
  JsonPointerSyntaxError,
  isJsonPointerParserError,
  type JsonPointerConstraint,
  type JsonPointerConstraintRefusal,
  type JsonPointerParserError,
  type JsonPointerRefusal,
  type JsonPointerSyntaxReason,
  type JsonPointerSyntaxRefusal,
} from './errors.js';
