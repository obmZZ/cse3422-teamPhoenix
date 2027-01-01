/**
 * Escape user text for a literal ILIKE search. Without this, a query of "%"
 * matches every row and "_" behaves as a wildcard. Use with ESCAPE '\'.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
