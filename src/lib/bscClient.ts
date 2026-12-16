import { Contract, FetchRequest, JsonRpcProvider, formatEther, formatUnits } from 'ethers';
import {
  setupMixTunnel,
  disconnectMixTunnel,
  getTunnelState,
  mixFetch,
  mixGetUrl,
} from '@nymproject/mix-fetch';
import { leakGuard } from './leakGuard';

export const BNB_ENDPOINTS = {
  mainnet: {
    chainId: 56,
    name: 'BNB Smart Chain Mainnet',
    rpcUrl: 'https://bsc-dataseed.bnbchain.org',
    wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
    usdt: '0x55d398326f99059fF775485246999027B3197955',
    usdc: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
  },
  testnet: {
    chainId: 97,
    name: 'BNB Smart Chain Testnet',
    rpcUrl: 'https://data-seed-prebsc-1-s1.bnbchain.org:8545',
    cUsdcMock: '0xbD875FBC6048461f703691793049Da082CeF9e78',
    usdcMock: '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc',
  },
} as const;

export const IP_ECHO_URL = 'https://api.ipify.org?format=json';

const ERC20_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
  'function balanceOf(address) view returns (uint256)',
];

const ERC7984_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function rate() view returns (uint256)',
  'function confidentialBalanceOf(address) view returns (bytes32)',
];

export async function connectNymTunnel(): Promise<string> {
  await setupMixTunnel();
  const st = await getTunnelState();
  return st.state;
}

export async function disconnectNymTunnel(): Promise<void> {
  await disconnectMixTunnel();
}

export async function fetchTunnelState(): Promise<string> {
  try {
    const st = await getTunnelState();
    return st.state;
  } catch {
    return 'disconnected';
  }
}

export function createMixnetBscProvider(network: 'mainnet' | 'testnet'): JsonRpcProvider {
  const cfg = BNB_ENDPOINTS[network];
  const req = new FetchRequest(cfg.rpcUrl);
  req.timeout = 45_000;
  req.getUrlFunc = async (r, signal) => {
    const t0 = performance.now();
    const resp = await mixGetUrl(r, signal);
    leakGuard.recordMixnetFlow(
      r.url,
      r.method || 'POST',
      `ethers v6 JsonRpcProvider (${cfg.name}) routed over Nym Sphinx mixnet`,
      Math.round(performance.now() - t0)
    );
    return resp;
  };
  return new JsonRpcProvider(req, cfg.chainId, { staticNetwork: true });
}

export function createClearnetBscProvider(network: 'mainnet' | 'testnet'): JsonRpcProvider {
  const cfg = BNB_ENDPOINTS[network];
  const req = new FetchRequest(cfg.rpcUrl);
  req.timeout = 20_000;
  req.getUrlFunc = async (r) => {
    const body = r.body ? new Uint8Array(r.body) : undefined;
    const res = await leakGuard.runExplicitClearnetBaseline(r.url, {
      method: r.method || 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const arr = new Uint8Array(await res.arrayBuffer());
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k.toLowerCase()] = v;
    });
    return {
      statusCode: res.status,
      statusMessage: res.statusText,
      headers,
      body: arr,
    };
  };
  return new JsonRpcProvider(req, cfg.chainId, { staticNetwork: true });
}

export interface IpComparisonResult {
  clearnetIp: string;
  clearnetLatencyMs: number;
  mixnetIp: string;
  mixnetLatencyMs: number;
  sourceIpMasked: boolean;
  measuredAtUtc: string;
}

export async function runIpEchoComparison(): Promise<IpComparisonResult> {
  const t0 = performance.now();
  const cRes = await leakGuard.runExplicitClearnetBaseline(IP_ECHO_URL);
  const cJson = (await cRes.json()) as { ip: string };
  const clearnetLatencyMs = Math.round(performance.now() - t0);

  const t1 = performance.now();
  const mRes = await mixFetch(IP_ECHO_URL, { signal: AbortSignal.timeout(45_000) });
  const mJson = (await mRes.json()) as { ip: string };
  const mixnetLatencyMs = Math.round(performance.now() - t1);
  leakGuard.recordMixnetFlow(IP_ECHO_URL, 'GET', 'Source-IP echo verification via Nym Exit IPR', mixnetLatencyMs);

  return {
    clearnetIp: cJson.ip,
    clearnetLatencyMs,
    mixnetIp: mJson.ip,
    mixnetLatencyMs,
    sourceIpMasked: Boolean(cJson.ip && mJson.ip && cJson.ip !== mJson.ip),
    measuredAtUtc: new Date().toISOString(),
  };
}

export interface FlowBenchmarkRow {
  flowName: string;
  network: string;
  rpcMethod: string;
  clearnetMs: number;
  mixnetMs: number;
  overheadMs: number;
  resultSummary: string;
}

export async function runFourFlowBscBenchmark(): Promise<FlowBenchmarkRow[]> {
  const cMain = createClearnetBscProvider('mainnet');
  const mMain = createMixnetBscProvider('mainnet');
  const cTest = createClearnetBscProvider('testnet');
  const mTest = createMixnetBscProvider('testnet');

  const rows: FlowBenchmarkRow[] = [];

  // Flow 1: BSC Mainnet eth_blockNumber
  {
    const t0 = performance.now();
    await cMain.getBlockNumber();
    const clearnetMs = Math.round(performance.now() - t0);

    const t1 = performance.now();
    const blk = await mMain.getBlockNumber();
    const mixnetMs = Math.round(performance.now() - t1);
    rows.push({
      flowName: '1. BSC Mainnet Latest Block',
      network: 'BSC Mainnet (56)',
      rpcMethod: 'eth_blockNumber',
      clearnetMs,
      mixnetMs,
      overheadMs: mixnetMs - clearnetMs,
      resultSummary: `Block #${blk}`,
    });
  }

  // Flow 2: BSC Mainnet eth_gasPrice
  {
    const t0 = performance.now();
    await cMain.send('eth_gasPrice', []);
    const clearnetMs = Math.round(performance.now() - t0);

    const t1 = performance.now();
    const gpHex = (await mMain.send('eth_gasPrice', [])) as string;
    const mixnetMs = Math.round(performance.now() - t1);
    const gwei = (Number(BigInt(gpHex)) / 1e9).toFixed(2);
    rows.push({
      flowName: '2. BSC Mainnet Gas Price Oracle',
      network: 'BSC Mainnet (56)',
      rpcMethod: 'eth_gasPrice',
      clearnetMs,
      mixnetMs,
      overheadMs: mixnetMs - clearnetMs,
      resultSummary: `${gwei} Gwei`,
    });
  }

  // Flow 3: BSC Mainnet WBNB Contract State (eth_call)
  {
    const cWbnb = new Contract(BNB_ENDPOINTS.mainnet.wbnb, ERC20_ABI, cMain);
    const mWbnb = new Contract(BNB_ENDPOINTS.mainnet.wbnb, ERC20_ABI, mMain);
    const t0 = performance.now();
    await cWbnb.totalSupply();
    const clearnetMs = Math.round(performance.now() - t0);

    const t1 = performance.now();
    const sup = (await mWbnb.totalSupply()) as bigint;
    const mixnetMs = Math.round(performance.now() - t1);
    rows.push({
      flowName: '3. BSC Mainnet WBNB Supply Call',
      network: 'BSC Mainnet (56)',
      rpcMethod: 'eth_call (WBNB.totalSupply)',
      clearnetMs,
      mixnetMs,
      overheadMs: mixnetMs - clearnetMs,
      resultSummary: `${Number(formatEther(sup)).toLocaleString(undefined, { maximumFractionDigits: 0 })} WBNB`,
    });
  }

  // Flow 4: BSC Testnet Zama ERC-7984 cUSDCMock Inspection (eth_call)
  {
    const cToken = new Contract(BNB_ENDPOINTS.testnet.cUsdcMock, ERC7984_ABI, cTest);
    const mToken = new Contract(BNB_ENDPOINTS.testnet.cUsdcMock, ERC7984_ABI, mTest);
    const t0 = performance.now();
    await cToken.symbol();
    const clearnetMs = Math.round(performance.now() - t0);

    const t1 = performance.now();
    const sym = (await mToken.symbol()) as string;
    const mixnetMs = Math.round(performance.now() - t1);
    rows.push({
      flowName: '4. BSC Testnet Zama cUSDCMock Probe',
      network: 'BSC Testnet (97)',
      rpcMethod: 'eth_call (ERC7984.symbol)',
      clearnetMs,
      mixnetMs,
      overheadMs: mixnetMs - clearnetMs,
      resultSummary: `${sym} (0xbD87...9e78)`,
    });
  }

  return rows;
}

export interface WalletSnapshot {
  address: string;
  blockNumber: number;
  bnbBalance: string;
  usdtBalance: string;
  usdcBalance: string;
  cUsdcTestnetHandle: string;
  totalMixnetMs: number;
}

export async function inspectBscWalletOverMixnet(address: string): Promise<WalletSnapshot> {
  const t0 = performance.now();
  const main = createMixnetBscProvider('mainnet');
  const test = createMixnetBscProvider('testnet');
  const usdt = new Contract(BNB_ENDPOINTS.mainnet.usdt, ERC20_ABI, main);
  const usdc = new Contract(BNB_ENDPOINTS.mainnet.usdc, ERC20_ABI, main);
  const cUsdc = new Contract(BNB_ENDPOINTS.testnet.cUsdcMock, ERC7984_ABI, test);

  const [blockNumber, bnbRaw, usdtRaw, usdcRaw, handle] = await Promise.all([
    main.getBlockNumber(),
    main.getBalance(address),
    usdt.balanceOf(address) as Promise<bigint>,
    usdc.balanceOf(address) as Promise<bigint>,
    cUsdc.confidentialBalanceOf(address) as Promise<string>,
  ]);

  return {
    address,
    blockNumber,
    bnbBalance: Number(formatEther(bnbRaw)).toFixed(4),
    usdtBalance: Number(formatUnits(usdtRaw, 18)).toFixed(2),
    usdcBalance: Number(formatUnits(usdcRaw, 18)).toFixed(2),
    cUsdcTestnetHandle: handle,
    totalMixnetMs: Math.round(performance.now() - t0),
  };
}

export function generateRoutingReportMarkdown(
  ip: IpComparisonResult | null,
  flows: FlowBenchmarkRow[],
  bypassTestPassed: boolean,
  redactClearnetIp = true
): string {
  const maskIp = (v: string) => {
    if (!redactClearnetIp) return v;
    const parts = v.split('.');
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x (redacted residential prefix)` : v.slice(0, 8) + '...';
  };

  const lines: string[] = [
    '# VeilRoute — Nym Mixnet Routing & Verification Report (BNB Chain)',
    '',
    `Generated UTC: \`${new Date().toISOString()}\``,
    'SDK: `@nymproject/mix-fetch@3.1.2` (`@nymproject/smolmix-wasm` Web Worker) + `ethers@6.17.0` (`FetchRequest.getUrlFunc = mixGetUrl`)',
    '',
    '## 1. Outbound Network-Flow Inventory (Mixnet vs Clearnet)',
    '',
    '| Flow | Destination | Channel | Justification / Exception |',
    '| :--- | :--- | :--- | :--- |',
    '| BSC Mainnet JSON-RPC (`eth_blockNumber`, `eth_gasPrice`, `eth_getBalance`, `eth_call`) | `https://bsc-dataseed.bnbchain.org` | **Mixnet** | 100% routed via `mixGetUrl` (Sphinx packets + Nym Exit IPR) |',
    '| BSC Testnet JSON-RPC (`eth_call` on Zama `cUSDCMock` / `VeilClear`) | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | **Mixnet** | 100% routed via `mixGetUrl` |',
    '| Source-IP Echo Verification (Mixnet side) | `https://api.ipify.org?format=json` | **Mixnet** | Routed via `mixFetch` to verify Nym Exit IPR source IP |',
    '| Nym Mixnet Topology & Entry Gateway WSS | `*.nymtech.net` / Entry Gateway | **Clearnet (Bootstrap Exception)** | Structurally required by Nym client to fetch mixnode topology and open the encrypted Sphinx tunnel |',
    '| Diagnostic Baseline Comparison Probe | `https://api.ipify.org` / BSC RPC | **Clearnet (Opt-In Diagnostic Only)** | Disabled when `MixnetLeakGuard` Strict Mode is active; only triggered explicitly during A/B comparison |',
    '',
    '## 2. Source-IP Echo Comparison (With vs Without Nym Mixnet)',
    '',
  ];

  if (ip) {
    lines.push(
      `- **Clearnet Source IP (Direct):** \`${maskIp(ip.clearnetIp)}\` (${ip.clearnetLatencyMs} ms)`,
      `- **Nym Mixnet Exit IPR IP:** \`${ip.mixnetIp}\` (${ip.mixnetLatencyMs} ms)`,
      `- **IP Unlinkability Verified (\`clearnet !== mixnet\`):** **${ip.sourceIpMasked ? 'PASS' : 'FAIL'}**`,
      ''
    );
  } else {
    lines.push('_Run the Live IP Echo Comparison inside VeilRoute to populate live measurements._', '');
  }

  lines.push(
    '## 3. Accidental Routing Bypass Detection & Prevention (`MixnetLeakGuard`)',
    '',
    '- Runtime guard wraps `globalThis.fetch` and monitors all `ethers.FetchRequest` egress.',
    '- When **Strict Mixnet Mode** is armed, any direct clearnet `fetch()` or unpatched `ethers.JsonRpcProvider` call to a non-bootstrap host immediately throws `MixnetBypassBlockedError` before a single byte leaves the browser.',
    `- **Automated Bypass Self-Test Status:** **${bypassTestPassed ? 'PASS (Blocked raw clearnet fetch + unpatched RPC)' : 'PENDING'}**`,
    '',
    '## 4. Real BNB Chain Multi-Flow Latency Comparison (Clearnet vs Nym Mixnet)',
    '',
    '| Flow | Network | RPC Method | Clearnet (ms) | Nym Mixnet (ms) | Overhead (ms) | Live Verified Result |',
    '| :--- | :--- | :--- | ---: | ---: | ---: | :--- |'
  );

  for (const f of flows) {
    lines.push(
      `| ${f.flowName} | ${f.network} | \`${f.rpcMethod}\` | ${f.clearnetMs} | ${f.mixnetMs} | +${f.overheadMs} | \`${f.resultSummary}\` |`
    );
  }

  return lines.join('\n') + '\n';
}
