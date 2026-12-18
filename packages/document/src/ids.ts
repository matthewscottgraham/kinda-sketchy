const LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const LENGTH = 8;

/** Short enough to read in a file name, long enough not to meet twice within a project. */
export function newId(): string {
  let id = "";
  while (id.length < LENGTH) {
    // 252 is the largest multiple of 36 in a byte. Skipping the rest keeps every letter equally likely.
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH)))
      if (byte < 252 && id.length < LENGTH) id += LETTERS[byte % 36];
  }
  return id;
}

export const isId = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9]{1,32}$/.test(value);
