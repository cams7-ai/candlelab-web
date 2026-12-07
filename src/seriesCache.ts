// Bound serialized size as well as entry count: small sessions can retain more
// runs without allowing a few large results to grow the cache indefinitely.
export class SeriesCache<T> {
  private entries = new Map<string, { data: T; bytes: number }>();
  private bytes = 0;
  constructor(
    private maxBytes = 32 * 1024 * 1024,
    private maxEntries = 24,
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.data;
  }

  set(key: string, data: T) {
    const previous = this.entries.get(key);
    if (previous) {
      this.entries.delete(key);
      this.bytes -= previous.bytes;
    }
    // An estimate for UTF-16 JSON; this is a cache budget, not a heap measurement.
    const bytes = (key.length + JSON.stringify(data).length) * 2;
    if (bytes > this.maxBytes) return;
    this.entries.set(key, { data, bytes });
    this.bytes += bytes;
    while (this.bytes > this.maxBytes || this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value!;
      this.bytes -= this.entries.get(oldest)!.bytes;
      this.entries.delete(oldest);
    }
  }

  clear() {
    this.entries.clear();
    this.bytes = 0;
  }
}
