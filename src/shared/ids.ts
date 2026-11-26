/** Generate a unique ID for in-memory records (never written to Markdown). */
export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}
