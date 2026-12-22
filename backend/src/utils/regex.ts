/**
 * Escape special regular expression metacharacters in user-provided search strings
 * to prevent ReDoS (Regular Expression Denial of Service) in MongoDB $regex queries.
 */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
