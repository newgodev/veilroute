export type RouteChannel = 'mixnet' | 'clearnet-bootstrap' | 'clearnet-baseline' | 'blocked-bypass';

export interface FlowAuditEntry {
  id: number;
  ts: string;
  url: string;
  method: string;
  channel: RouteChannel;
  reason: string;
  latencyMs?: number;
}

export class MixnetBypassBlockedError extends Error {
  public readonly url: string;
  public readonly method: string;

  constructor(url: string, method: string) {
    super(`MixnetLeakGuard BLOCKED unauthorized clearnet egress: ${method} ${url}`);
    this.name = 'MixnetBypassBlockedError';
    this.url = url;
    this.method = method;
  }
}

/**
 * Only Nym mixnet directory/gateway bootstrap hosts and local static page assets
 * are permitted on clearnet when Strict Mixnet Mode is armed.
 * Every BNB Smart Chain RPC, API, and IP-echo call MUST go through @nymproject/mix-fetch.
 */
const NYM_BOOTSTRAP_HOSTS = [
  'validator.nymtech.net',
  'nym-api.nymtech.net',
  'api.nymtech.net',
  'nymtech.net',
];

export function isNymBootstrapUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    if (typeof window !== 'undefined' && u.origin === window.location.origin) {
      // Static same-origin bundle/WASM loads (never RPC endpoints)
      return true;
    }
    if (u.protocol === 'blob:' || u.protocol === 'data:') return true;
    const h = u.hostname.toLowerCase();
    return NYM_BOOTSTRAP_HOSTS.some((allowed) => h === allowed || h.endsWith('.' + allowed));
  } catch {
    return false;
  }
}

export class MixnetLeakGuard {
  private strictMode = false;
  private allowNextBaselineUrl: string | null = null;
  private originalFetch: typeof fetch | null = null;
  private seq = 0;
  private logs: FlowAuditEntry[] = [];
  private listeners = new Set<() => void>();

  public install(): void {
    if (this.originalFetch || typeof globalThis.fetch !== 'function') return;
    this.originalFetch = globalThis.fetch.bind(globalThis);
    const guard = this;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

      if (guard.allowNextBaselineUrl && url === guard.allowNextBaselineUrl) {
        guard.allowNextBaselineUrl = null;
        const t0 = performance.now();
        const res = await guard.originalFetch!(input, init);
        guard.record(url, method, 'clearnet-baseline', 'Explicit user-triggered clearnet benchmark baseline', Math.round(performance.now() - t0));
        return res;
      }

      if (isNymBootstrapUrl(url)) {
        const t0 = performance.now();
        const res = await guard.originalFetch!(input, init);
        guard.record(url, method, 'clearnet-bootstrap', 'Allowed Nym mixnet directory / local WASM asset load', Math.round(performance.now() - t0));
        return res;
      }

      if (guard.strictMode) {
        guard.record(url, method, 'blocked-bypass', 'BLOCKED: Unrouted clearnet fetch attempted while Strict Mixnet Mode is armed');
        throw new MixnetBypassBlockedError(url, method);
      }

      const t0 = performance.now();
      const res = await guard.originalFetch!(input, init);
      guard.record(url, method, 'clearnet-baseline', 'Clearnet call (Strict Mixnet Mode disarmed)', Math.round(performance.now() - t0));
      return res;
    }) as typeof fetch;
  }

  public uninstall(): void {
    if (this.originalFetch) {
      globalThis.fetch = this.originalFetch;
      this.originalFetch = null;
    }
  }

  public setStrictMode(enabled: boolean): void {
    this.strictMode = enabled;
    this.notify();
  }

  public isStrictMode(): boolean {
    return this.strictMode;
  }

  public async runExplicitClearnetBaseline(url: string, init?: RequestInit): Promise<Response> {
    if (!this.originalFetch) {
      return globalThis.fetch(url, init);
    }
    this.allowNextBaselineUrl = url;
    try {
      return await globalThis.fetch(url, init);
    } finally {
      this.allowNextBaselineUrl = null;
    }
  }

  public recordMixnetFlow(url: string, method: string, reason: string, latencyMs?: number): void {
    this.record(url, method, 'mixnet', reason, latencyMs);
  }

  public getLogs(): FlowAuditEntry[] {
    return this.logs;
  }

  public clearLogs(): void {
    this.logs = [];
    this.notify();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private record(url: string, method: string, channel: RouteChannel, reason: string, latencyMs?: number): void {
    this.logs = [
      {
        id: ++this.seq,
        ts: new Date().toISOString(),
        url,
        method,
        channel,
        reason,
        latencyMs,
      },
      ...this.logs,
    ].slice(0, 120);
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn());
  }
}

export const leakGuard = new MixnetLeakGuard();
