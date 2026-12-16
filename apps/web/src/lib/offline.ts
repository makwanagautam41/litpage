// Local offline cache: RPC reads, the last record snapshot and unsent transactions are kept in
// localStorage so the app can reload and stay usable when the network is down.
const PREFIX = 'nc:offline:v1';

interface OfflineData {
  rpc: Record<string, unknown>;
  records?: unknown;
  outbox?: unknown;
  savedAt: number;
}

let data: OfflineData | null = null;

function read(): OfflineData {
  if (data) return data;
  try {
    const raw = localStorage.getItem(PREFIX);
    const parsed = raw ? (JSON.parse(raw) as OfflineData) : null;
    data = parsed && typeof parsed === 'object' && parsed.rpc && typeof parsed.rpc === 'object'
      ? { rpc: parsed.rpc, records: parsed.records, outbox: parsed.outbox, savedAt: parsed.savedAt ?? 0 }
      : { rpc: {}, savedAt: 0 };
  } catch {
    data = { rpc: {}, savedAt: 0 };
  }
  return data!;
}

function write() {
  const d = read();
  d.savedAt = Date.now();
  try {
    localStorage.setItem(PREFIX, JSON.stringify(d));
  } catch {
    // Storage full or unavailable: drop the bulky caches first, keeping unsent edits.
    try {
      d.records = undefined;
      for (const key of Object.keys(d.rpc)) if (key !== 'loadAccountData') delete d.rpc[key];
      localStorage.setItem(PREFIX, JSON.stringify(d));
    } catch {
      /* offline caching unavailable */
    }
  }
}

export function offlineGetRpc<T = unknown>(key: string): T | undefined {
  return read().rpc[key] as T | undefined;
}

export function offlineSetRpc(key: string, value: unknown) {
  read().rpc[key] = value;
  write();
}

export function offlineGetRecords<T = unknown>(): T | undefined {
  return read().records as T | undefined;
}

export function offlineSetRecords(value: unknown) {
  read().records = value;
  write();
}

export function offlineGetOutbox<T = unknown>(): T | undefined {
  return read().outbox as T | undefined;
}

export function offlineSetOutbox(value: unknown) {
  read().outbox = value;
  write();
}

/** Drop all cached account data (on logout/account switch). */
export function clearOffline() {
  data = { rpc: {}, savedAt: 0 };
  try {
    localStorage.removeItem(PREFIX);
  } catch {
    /* ignore */
  }
}
