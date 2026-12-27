import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * What the library publishes, exactly: a name that is not listed here is no promise to a caller.
 */
describe('the surface of the library', () => {
  it('is the names listed here and no other', () => {
    expect(Object.keys(library).sort()).toEqual(
      [
        // The value.
        'EMPTY_JSON_POINTER',
        'jsonPointerChild',
        'jsonPointerFragment',
        'jsonPointerFromTokens',
        'jsonPointerParent',
        'jsonPointerTokens',
        // The format: a pointer read and written, and the refusals of no caller's.
        'FRAGMENT_JSON_POINTER_FORMAT',
        'JSON_POINTER_READ_REFUSAL',
        'JSON_POINTER_WRITE_REFUSAL',
        'STANDARD_JSON_POINTER_FORMAT',
        'jsonPointerFormat',
        // A token against an array.
        'isJsonPointerAfterLast',
        'isJsonPointerArrayIndex',
        'jsonPointerArrayIndex',
        // A refusal.
        'JsonPointerConstraintError',
        'JsonPointerSyntaxError',
        'JsonPointerTextError',
        'isJsonPointerParserError',
      ].sort(),
    );
  });
});
