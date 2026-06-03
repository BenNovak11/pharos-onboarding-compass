---
name: pharos-onboarding-compass
description: A multi-dimensional onboarding readiness analyzer for any wallet on the Pharos Network. Scores how onboarded a wallet is across five dimensions (Identity, Financial Readiness, DeFi Engagement, Security Posture, Network Citizenship), assigns a letter grade A+ to F, detects user persona (Brand New, Crypto-Native New to Pharos, Active User, Power User), and surfaces the most impactful next actions. Use when a user asks "is my wallet ready", "how onboarded am I on Pharos", "what should I do next on Pharos", "audit my wallet readiness", "give me an onboarding score", or any question about Pharos onboarding flow and milestone tracking.
license: MIT
---

# Pharos Onboarding Compass

A read-only Agent Skill that turns the hidden surface of a Pharos wallet into a clear onboarding score, persona, and next-step roadmap.

## What this solves

Most users land on a new chain and don't know how to make progress. They have a fresh address, no balance, no familiar dApps, no clear ladder of "things to try." Block explorers show raw activity but nothing about *what's missing*.

This skill answers three questions for any wallet on Pharos:

1. **Where are you in the onboarding journey?** (Score 0-100, letter grade A+ to F)
2. **What kind of user are you?** (Brand New, Crypto-Native New to Pharos, Active User, Power User)
3. **What are the top 3 things to do next?** (Concrete actionable steps)

## The five dimensions analyzed

Each dimension contributes to the overall score and is reported separately.

1. **Identity Layer (15 pts)**
   - Wallet has activity / not brand-empty
   - Transaction count baseline
   - PNS name registration guidance (`.pros` namespace)

2. **Financial Readiness (20 pts)**
   - Native PROS balance vs gas requirements
   - Stablecoin (USDC) holdings on Pharos
   - Token diversification (how many distinct ERC-20s held)

3. **DeFi Engagement (20 pts)**
   - Interaction with known Pharos DeFi protocols
   - RealFi vault participation (e.g. VRPCQ-Quarterly)
   - Approval history depth (more approvals = more DeFi activity)

4. **Security Posture (15 pts)**
   - Approval hygiene (clean vs dangerous unlimited approvals)
   - Number of active critical approvals

5. **Network Citizenship (30 pts)**
   - Total transaction count
   - Tiered activity benchmarks (1, 10, 50, 200+ transactions)

## Persona detection

Based on the dimension scores, the wallet is classified:

- **Brand New**: Overall score < 15. Empty or near-empty wallet. Needs gas, first transaction guidance.
- **Crypto-Native New to Pharos**: Identity / Financial high, DeFi / Citizenship low. Likely bridged in but hasn't engaged.
- **Active User**: Citizenship strong, DeFi moderate. Regular Pharos participant.
- **Power User**: All dimensions strong. Already deeply on-chain.
- **Exploring**: Activity present but not yet meeting Active thresholds.

## Output sample

```
Wallet:              0xabc...
Network:             Pharos Pacific Ocean Mainnet
Onboarding Score:    78 / 100   [B+]
Persona:             Active User

— Dimension breakdown —
  identity      13/15   strong
  financial     15/20   moderate
  defi          16/20   strong
  security      12/15   good
  citizenship   22/30   strong

— Milestones —
  8 / 12 completed
  [x] First transaction sent
  [x] Native PROS balance sufficient
  ...

— Top recommended next actions —
  1. Register a PNS name at pns.xyz
  2. Acquire USDC on Pharos or bridge from another chain
  3. Try a swap or deposit into a RealFi vault

Explorer:            https://pharosscan.xyz/address/0xabc...
```

## How to run it

```bash
node scripts/onboarding_compass.js <walletAddress> [mainnet|testnet]
```

Optional flags:

```bash
node scripts/onboarding_compass.js <wallet> mainnet --max-blocks 50000
```

## Dependencies

- Node.js 18+
- `viem` (installed via `npm install`)

## Networks

| Network | Chain ID | RPC | Explorer |
|---|---|---|---|
| Mainnet | 1672 | `https://rpc.pharos.xyz` | `https://pharosscan.xyz` |
| Testnet (Atlantic) | 688689 | `https://atlantic.dplabs-internal.com` | `https://atlantic.pharosscan.xyz` |

## Why this matters

The Pharos team has explicitly called out "Onchain onboarding flows" as one of the skill categories they want to see more of. Most wallets land on a new chain and don't know what to do; the Onboarding Compass turns that into a measurable, actionable journey.

Read-only by design. No private key. No signing. No transactions. Just an honest read of where the wallet stands and what to do next.
