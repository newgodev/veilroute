import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MixnetLeakGuard, MixnetBypassBlockedError, isNymBootstrapUrl } from '../src/lib/leakGuard';
import { generateRoutingReportMarkdown } from '../src/lib/bscClient';

describe('MixnetLeakGuard bypass detection & prevention', () => {
  const realFetch = globalThis.fetch;
  let guard: MixnetLeakGuard;

  beforeEach(() => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as unknown as typeof fetch;
    guard = new MixnetLeakGuard();
    guard.install();
  });

  afterEach(() => {
    guard.uninstall();
    globalThis.fetch = realFetch;
  });

  it('blocks accidental clearnet BSC RPC fetch when strict mode is armed', async () => {
    guard.setStrictMode(true);
    await expect(
      globalThis.fetch('https://bsc-dataseed.bnbchain.org', { method: 'POST' })
    ).rejects.toBeInstanceOf(MixnetBypassBlockedError);

    const logs = guard.getLogs();
    expect(logs.length).toBe(1);
    expect(logs[0].channel).toBe('blocked-bypass');
  });

  it('permits Nym topology bootstrap hosts even in strict mode', async () => {
    guard.setStrictMode(true);
    expect(isNymBootstrapUrl('https://validator.nymtech.net/api/v1/mixnodes')).toBe(true);
    expect(isNymBootstrapUrl('https://bsc-dataseed.bnbchain.org')).toBe(false);

    const res = await globalThis.fetch('https://validator.nymtech.net/api/v1/mixnodes');
    expect(res.status).toBe(200);
    expect(guard.getLogs()[0].channel).toBe('clearnet-bootstrap');
  });

  it('allows explicit opt-in baseline benchmark call once and re-arms strict mode', async () => {
    guard.setStrictMode(true);
    const res = await guard.runExplicitClearnetBaseline('https://api.ipify.org?format=json');
    expect(res.status).toBe(200);
    expect(guard.getLogs()[0].channel).toBe('clearnet-baseline');

    // Subsequent unapproved call to the same URL MUST still be blocked!
    await expect(globalThis.fetch('https://api.ipify.org?format=json')).rejects.toBeInstanceOf(
      MixnetBypassBlockedError
    );
  });

  it('generates complete Nym rubric ROUTING_REPORT.md with redacted clearnet IP', () => {
    const md = generateRoutingReportMarkdown(
      {
        clearnetIp: '203.0.113.42',
        clearnetLatencyMs: 95,
        mixnetIp: '198.51.100.77',
        mixnetLatencyMs: 1420,
        sourceIpMasked: true,
        measuredAtUtc: '2026-12-16T00:40:00.000Z',
      },
      [
        {
          flowName: '1. BSC Mainnet Latest Block',
          network: 'BSC Mainnet (56)',
          rpcMethod: 'eth_blockNumber',
          clearnetMs: 120,
          mixnetMs: 1350,
          overheadMs: 1230,
          resultSummary: 'Block #50000000',
        },
      ],
      true,
      true
    );
    expect(md).toContain('203.0.x.x (redacted residential prefix)');
    expect(md).not.toContain('203.0.113.42');
    expect(md).toContain('198.51.100.77');
    expect(md).toContain('PASS');
    expect(md).toContain('eth_blockNumber');
  });
});
