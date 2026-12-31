export function load<T>(area: 'local' | 'session', key: string): T | null {
  try {
    const raw = (area === 'local' ? localStorage : sessionStorage).getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function save(area: 'local' | 'session', key: string, value: unknown) {
  try {
    (area === 'local' ? localStorage : sessionStorage).setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the app still works, just without memory.
  }
}
