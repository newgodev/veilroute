# VeilRoute — Nym Mixnet Privacy Router & Leak Guard for BNB Chain

> **Built for the BNB Chain Privacy Hackathon — Nym Track (`Network Privacy for Wallets, Apps and Agents`)**  
> Live Demo: **https://newgodev.github.io/veilroute/** · Full Live-Measured Report: **[ROUTING_REPORT.md](./ROUTING_REPORT.md)**

## Overview

Even when BNB Chain users rely on confidential smart contracts (such as Zama FHEVM ERC-7984 tokens like `cUSDCMock`), standard JSON-RPC calls (`eth_getBalance`, `eth_call`, `eth_blockNumber`) still expose the user's **source IP address, geolocation, wallet clustering, and request timing** to RPC providers and network observers.

**VeilRoute** solves network-layer metadata leakage directly in the browser — with zero external proxy servers — by combining:
1. **In-Browser Nym Mixnet Transport (`@nymproject/mix-fetch@3.1.2`):** Runs `@nymproject/smolmix-wasm` inside a dedicated Web Worker to wrap every outbound BNB Chain JSON-RPC call in 3-hop Sphinx encryption.
2. **Native `ethers v6` Integration (`mixGetUrl`):** Routes both **BNB Smart Chain Mainnet (`56`)** and **BNB Smart Chain Testnet (`97`)** `JsonRpcProvider` requests cleanly through the Nym Exit IPR.
3. **Runtime Clearnet-Bypass Prevention (`MixnetLeakGuard`):** Wraps `globalThis.fetch` so any accidental clearnet RPC call or misconfigured library throws `MixnetBypassBlockedError` **before a single byte leaves clearnet**, logged in real time.
4. **Built-In Live Routing Verifier & Report Generator:** One-click Source-IP Echo comparison, Bypass Self-Test, 4-flow BNB Chain latency benchmark, multi-asset BSC + Zama `cUSDCMock` wallet inspector, and instant `ROUTING_REPORT.md` export.

## Verified Live Results (`2026-12-16 00:37 UTC`)

- **Clearnet IP vs Nym Exit IPR IP:** `203.145.x.x` (`379 ms`) → **`185.254.197.113`** (`6,064 ms`) — **PASS (Unlinkable)**
- **Accidental Bypass Guard:** Blocked raw `POST https://bsc-dataseed.bnbchain.org` with `0` bytes leaked — **PASS**
- **Warm BNB Chain Mixnet Latency:** `eth_call (WBNB.totalSupply)` = **`881 ms`** (`+770 ms` over clearnet); `eth_gasPrice` = **`1,034 ms`** (`0.05 Gwei`); 5-call parallel BSC Mainnet + Testnet wallet snapshot = **`1,079 ms`** (`Block #139586699`).

See **[ROUTING_REPORT.md](./ROUTING_REPORT.md)** for the full flow inventory, clearnet exceptions, and all 4 benchmarked BNB Chain flows.

## Quick Start

```bash
npm install
npm test        # Runs MixnetLeakGuard & report verification unit tests (4/4 pass)
npm run dev     # Launch interactive app locally
npm run build   # Production bundle (TypeScript strict + Vite)
```

## Architecture & BNB Stack Synergy
- **BNB Smart Chain Mainnet (`56`):** `https://bsc-dataseed.bnbchain.org` (`WBNB`, `USDT`, `USDC`, `eth_blockNumber`, `eth_gasPrice`, `eth_getBalance`)
- **BNB Smart Chain Testnet (`97`):** `https://data-seed-prebsc-1-s1.bnbchain.org:8545` (Zama ERC-7984 `cUSDCMock` `0xbD875FBC6048461f703691793049Da082CeF9e78` — pairs with our companion Zama track project [`VeilClear`](https://github.com/newgodev/veilclear) for end-to-end **on-chain + network** privacy!)
