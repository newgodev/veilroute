import React from 'react';
import { FlowBenchmarkRow, IpComparisonResult } from '../lib/bscClient';

interface Props {
  tunnelState: string;
  strictMode: boolean;
  ipResult: IpComparisonResult | null;
  flows: FlowBenchmarkRow[];
}

export const MixnetSvg: React.FC<Props> = ({ tunnelState, strictMode, ipResult, flows }) => {
  const ready = tunnelState === 'ready';
  const maxMs = Math.max(1000, ...flows.map((f) => Math.max(f.clearnetMs, f.mixnetMs)));

  return (
    <svg viewBox="0 0 920 220" className="topo-svg" role="img" aria-label="VeilRoute Nym Mixnet Topology for BNB Chain">
      <rect x="0" y="0" width="920" height="220" rx="14" fill="#090f1d" stroke="#1e293b" strokeWidth="1.5" />

      {/* Header strip */}
      <text x="20" y="26" fill="#94a3b8" fontSize="11" fontFamily="monospace">
        SPHINX 3-HOP MIXNET TUNNEL: [{tunnelState.toUpperCase()}] · LEAK GUARD: [{strictMode ? 'STRICT BLOCK ACTIVE' : 'MONITORING'}]
      </text>

      {/* Nodes */}
      <g transform="translate(20, 44)">
        <rect width="165" height="90" rx="10" fill="#111827" stroke={strictMode ? '#22c55e' : '#334155'} strokeWidth="1.6" />
        <text x="12" y="24" fill="#f0b90b" fontSize="11" fontWeight="700" fontFamily="monospace">BNB DAPP / AGENT</text>
        <text x="12" y="45" fill="#e2e8f0" fontSize="11.5">ethers v6 + mixGetUrl</text>
        <text x="12" y="65" fill="#4ade80" fontSize="10" fontFamily="monospace">
          {strictMode ? 'LeakGuard: BLOCKING' : 'LeakGuard: Armed'}
        </text>
        <text x="12" y="80" fill="#64748b" fontSize="9.5" fontFamily="monospace">Zero clearnet RPC</text>
      </g>

      {/* 3 Mixnet Hops */}
      {[0, 1, 2].map((hop) => (
        <g key={hop} transform={`translate(${228 + hop * 124}, 54)`}>
          <rect width="96" height="70" rx="10" fill="#111827" stroke={ready ? '#38bdf8' : '#334155'} strokeWidth="1.5" />
          <text x="12" y="24" fill="#38bdf8" fontSize="10.5" fontWeight="700" fontFamily="monospace">MIX HOP {hop + 1}</text>
          <text x="12" y="43" fill="#cbd5e1" fontSize="10">Sphinx Layer</text>
          <text x="12" y="59" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">Poisson Delay</text>
        </g>
      ))}

      {/* Exit IPR */}
      <g transform="translate(604, 44)">
        <rect width="136" height="90" rx="10" fill="#111827" stroke={ipResult?.sourceIpMasked ? '#4ade80' : '#334155'} strokeWidth="1.6" />
        <text x="12" y="24" fill="#a78bfa" fontSize="10.5" fontWeight="700" fontFamily="monospace">NYM EXIT IPR</text>
        <text x="12" y="45" fill="#e2e8f0" fontSize="10.5" fontFamily="monospace">
          {ipResult ? ipResult.mixnetIp : 'Awaiting echo...'}
        </text>
        <text x="12" y="65" fill={ipResult?.sourceIpMasked ? '#4ade80' : '#94a3b8'} fontSize="9.8" fontFamily="monospace">
          {ipResult?.sourceIpMasked ? 'IP Masked ✓' : 'Client IP Hidden'}
        </text>
      </g>

      {/* BNB Chain RPC */}
      <g transform="translate(768, 44)">
        <rect width="132" height="90" rx="10" fill="#111827" stroke="#f0b90b" strokeWidth="1.6" />
        <text x="12" y="24" fill="#f0b90b" fontSize="10.5" fontWeight="700" fontFamily="monospace">BNB CHAIN RPC</text>
        <text x="12" y="45" fill="#e2e8f0" fontSize="10.5">Mainnet (56)</text>
        <text x="12" y="63" fill="#cbd5e1" fontSize="10.5">Testnet (97)</text>
        <text x="12" y="80" fill="#94a3b8" fontSize="9.2" fontFamily="monospace">Sees IPR IP only</text>
      </g>

      {/* Connecting lines */}
      <line x1="185" y1="89" x2="228" y2="89" stroke={ready ? '#38bdf8' : '#475569'} strokeWidth="2" strokeDasharray={ready ? '0' : '4 4'} />
      <line x1="324" y1="89" x2="352" y2="89" stroke={ready ? '#38bdf8' : '#475569'} strokeWidth="2" />
      <line x1="448" y1="89" x2="476" y2="89" stroke={ready ? '#38bdf8' : '#475569'} strokeWidth="2" />
      <line x1="572" y1="89" x2="604" y2="89" stroke={ready ? '#a78bfa' : '#475569'} strokeWidth="2" />
      <line x1="740" y1="89" x2="768" y2="89" stroke={ready ? '#f0b90b' : '#475569'} strokeWidth="2" />

      {/* Bottom Mini Latency Bars */}
      {flows.length > 0 ? (
        <g transform="translate(20, 150)">
          <text x="0" y="10" fill="#94a3b8" fontSize="10" fontFamily="monospace">LIVE LATENCY (CLEARNET GOLD vs MIXNET CYAN):</text>
          {flows.slice(0, 4).map((f, idx) => {
            const x = idx * 222;
            const cw = Math.max(4, Math.round((f.clearnetMs / maxMs) * 150));
            const mw = Math.max(4, Math.round((f.mixnetMs / maxMs) * 150));
            return (
              <g key={f.flowName} transform={`translate(${x}, 18)`}>
                <text x="0" y="9" fill="#cbd5e1" fontSize="9.5" fontFamily="monospace">{f.rpcMethod.slice(0, 22)}</text>
                <rect x="0" y="14" width={cw} height="7" rx="3" fill="#f0b90b" />
                <text x={cw + 5} y="21" fill="#f0b90b" fontSize="9" fontFamily="monospace">{f.clearnetMs}ms</text>
                <rect x="0" y="25" width={mw} height="7" rx="3" fill="#38bdf8" />
                <text x={mw + 5} y="32" fill="#38bdf8" fontSize="9" fontFamily="monospace">{f.mixnetMs}ms</text>
              </g>
            );
          })}
        </g>
      ) : (
        <text x="20" y="182" fill="#64748b" fontSize="11" fontFamily="monospace">
          Click &ldquo;1. Connect Nym Mixnet&rdquo; → &ldquo;2. Run Full Verification Suite&rdquo; to execute real Sphinx-routed BSC RPC &amp; IP echo proofs.
        </text>
      )}
    </svg>
  );
};
