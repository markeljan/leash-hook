export type ClassValue = string | false | null | undefined;

/** Joins class names, skipping falsy parts. It does not resolve conflicting utilities. */
export function cn(...parts: ClassValue[]): string {
  let out = '';
  for (const part of parts) {
    if (part) out = out ? `${out} ${part}` : part;
  }
  return out;
}
