// Small settings kept between runs of the app, such as panel sizes. Storage can be unavailable, and
// anything unreadable or from an older version falls back to the usual value.

export function loadRemembered<T>(key: string, usual: T, valid: (v: unknown) => v is T): T {
  try {
    const text = localStorage.getItem(`kinda-sketchy.${key}`);
    if (text === null) return usual;
    const value: unknown = JSON.parse(text);
    return valid(value) ? value : usual;
  } catch {
    return usual;
  }
}

export function saveRemembered(key: string, value: unknown) {
  try {
    localStorage.setItem(`kinda-sketchy.${key}`, JSON.stringify(value));
  } catch {
    // It lasts until the app closes.
  }
}
