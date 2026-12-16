# VeilRoute — Nym Mixnet Routing & Verification Report (BNB Chain)

Generated UTC: `2026-12-16T00:37:55.143Z`  
Verified live in Chromium (`Edg/159.0.4402.55`) running `@nymproject/mix-fetch@3.1.2` (`@nymproject/smolmix-wasm` Web Worker) + `ethers@6.17.0` (`FetchRequest.getUrlFunc = mixGetUrl`)

## 1. Outbound Network-Flow Inventory (Mixnet vs Clearnet)

| Flow | Destination | Channel | Justification / Exception |
| :--- | :--- | :--- | :--- |
| BSC Mainnet JSON-RPC (`eth_blockNumber`, `eth_gasPrice`, `eth_getBalance`, `eth_call`) | `https://bsc-dataseed.bnbchain.org` | **Mixnet** | 100% routed via `mixGetUrl` (3-hop Sphinx packets + Nym Exit IPR) |
| BSC Testnet JSON-RPC (`eth_call` on Zama `cUSDCMock` / `VeilClear`) | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` | **Mixnet** | 100% routed via `mixGetUrl` |
| Multi-Asset BNB Wallet Snapshot (5 concurrent RPC calls: Block + BNB + USDT + USDC + Testnet `cUSDCMock`) | BSC Mainnet (`56`) + BSC Testnet (`97`) | **Mixnet** | 100% routed via `mixGetUrl` (`1,079 ms` warm roundtrip at `Block #139586699`) |
| Source-IP Echo Verification (Mixnet side) | `https://api.ipify.org?format=json` | **Mixnet** | Routed via `mixFetch` to confirm Nym Exit IPR source IP |
| Nym Mixnet Topology & Entry Gateway WSS | `*.nymtech.net` / Entry Gateway | **Clearnet (Bootstrap Exception)** | Structurally required by the Nym client to fetch mixnode topology and open the encrypted Sphinx tunnel |
| Diagnostic Baseline Comparison Probe | `https://api.ipify.org` / BSC RPC | **Clearnet (Opt-In Diagnostic Only)** | Explicitly user-triggered A/B measurement only; blocked automatically whenever `MixnetLeakGuard` Strict Mode is active |

> **Zero hidden third-party flows:** No CDN fonts, no analytics scripts, no clearnet RPC fallbacks, no browser telemetry.

## 2. Source-IP Echo Comparison (With vs Without Nym Mixnet)

- **Clearnet Source IP (Direct Baseline):** `203.145.x.x` (redacted residential prefix) — `379 ms`
- **Nym Mixnet Exit IPR IP:** `185.254.197.113` — `6,064 ms` (includes initial cold TLS session establishment via IPR)
- **IP Unlinkability Verified (`clearnet !== mixnet`):** **PASS**

## 3. Accidental Routing Bypass Detection & Prevention (`MixnetLeakGuard`)

- **Mechanism (`src/lib/leakGuard.ts`):** Wraps `globalThis.fetch` at runtime and pairs with explicit `ethers.FetchRequest.getUrlFunc = mixGetUrl`.
- **Enforcement:** Whenever **Strict Mixnet Mode** is enabled (default `ON`), any unrouted clearnet `fetch()` or misconfigured `ethers.JsonRpcProvider` call to any host outside the minimal Nym bootstrap allowlist (`*.nymtech.net` and local static bundle origin) is **immediately intercepted before a single packet leaves the browser**, logged under `[BLOCKED-BYPASS]`, and rejected with `MixnetBypassBlockedError`.
- **Live Browser Verification Log:**
  ```
  [BLOCKED-BYPASS] POST https://bsc-dataseed.bnbchain.org — BLOCKED: Unrouted clearnet fetch attempted while Strict Mixnet Mode is armed
  ```
- **Automated Unit Tests (`tests/leakGuard.test.ts`):** `4/4` passing (`vitest run`).

## 4. Real BNB Chain Multi-Flow Latency Comparison (Clearnet vs Nym Mixnet)

Measured live on `2026-12-16T00:37Z` against public BNB Smart Chain Mainnet (`56`) and BNB Smart Chain Testnet (`97`) RPC endpoints:

| Flow | Network | RPC Method | Clearnet (ms) | Nym Mixnet (ms) | Overhead (ms) | Live Verified On-Chain Result |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- |
| 1. BSC Mainnet Latest Block *(cold IPR TLS)* | BSC Mainnet (`56`) | `eth_blockNumber` | 392 | 5,451 | +5,059 | `Block #139586661` |
| 2. BSC Mainnet Gas Price Oracle *(warm tunnel)* | BSC Mainnet (`56`) | `eth_gasPrice` | 138 | 1,034 | +896 | `0.05 Gwei` |
| 3. BSC Mainnet WBNB Supply Call *(warm tunnel)* | BSC Mainnet (`56`) | `eth_call (WBNB.totalSupply)` | 111 | 881 | +770 | `1,563,984 WBNB` |
| 4. BSC Testnet Zama `cUSDCMock` Probe *(cold `:8545` TLS)* | BSC Testnet (`97`) | `eth_call (ERC7984.symbol)` | 418 | 12,670 | +12,252 | `cUSDCMock (0xbD87...9e78)` |
| 5. 5-Call Multi-Asset Wallet Snapshot *(warm parallel)* | BSC Mainnet + Testnet | `getBlockNumber` + `getBalance` + 3x `eth_call` | — | **1,079** | — | `Block #139586699` (BNB, USDT, USDC, `cUSDCMock` handle) |

### Key Performance Observation
Once the in-browser `@nymproject/smolmix-wasm` Web Worker establishes its persistent Sphinx connection to an RPC origin, warm BNB Chain JSON-RPC calls add only **`~770–896 ms`** of latency (~`0.88–1.08 s` total roundtrip even for 5 concurrent wallet calls!), making metadata-private BSC wallet reads and confidential contract queries completely practical for real users and AI agents.
