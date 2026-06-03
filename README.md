# Pharos Onboarding Compass

A multi-dimensional onboarding readiness analyzer for any wallet on the Pharos Network. Turns the hidden surface of a Pharos wallet into a clear score, letter grade, persona, and concrete next-step roadmap.

Read-only by design. No private key. No signing. No transactions.

---

## What it does

For any wallet on Pharos (mainnet or testnet), the Onboarding Compass answers three questions:

1. **Where are you in the onboarding journey?** (Score 0-100, letter grade A+ to F)
2. **What kind of user are you?** (Brand New, Crypto-Native New to Pharos, Active User, Power User, Exploring)
3. **What are the top 3 things to do next?** (Concrete actions with impact estimates)

## The five dimensions

| Dimension | Max | What it measures |
|---|---|---|
| Identity Layer | 15 pts | Activity, transaction count baseline, PNS guidance |
| Financial Readiness | 20 pts | Native PROS, USDC, sufficient gas, token diversification |
| DeFi Engagement | 20 pts | RealFi vault, approval depth, DEX interaction |
| Security Posture | 15 pts | Approval hygiene, active unlimited approvals |
| Network Citizenship | 30 pts | Total tx count, sustained activity tiers |

## Quick start

```bash
npm install
node scripts/onboarding_compass.js 0x81de472bb579ecc774d9f1a38fb0a68911834938 mainnet
```

## Usage

```bash
node scripts/onboarding_compass.js <wallet> [mainnet|testnet] [--max-blocks N]
```

Arguments:

- `<wallet>` — required, the wallet address to analyze (0x-prefixed)
- `[mainnet|testnet]` — optional, defaults to `mainnet`
- `--max-blocks N` — optional, how many blocks back to scan for events. Default 50,000.

Examples:

```bash
# Quick mainnet score
node scripts/onboarding_compass.js 0xabc... mainnet

# Deeper scan
node scripts/onboarding_compass.js 0xabc... mainnet --max-blocks 200000

# Testnet
node scripts/onboarding_compass.js 0xabc... testnet
```

## Sample output

```
Wallet:              0x81de472bB579ecc774d9F1A38fb0a68911834938
Network:             Pharos Pacific Ocean Mainnet
Onboarding Score:    72 / 100   [B-]
Persona:             Active User

— Dimension breakdown —
  identity      13/15   strong
  financial     14/20   moderate
  defi          14/20   moderate
  security      12/15   moderate
  citizenship   19/30   moderate

— Milestones —
  9 / 14 completed
  [x] First transaction sent
  [x] 5+ transactions on Pharos
  [x] Holds native PROS
  [x] Sufficient gas (≥ 0.1 PROS)
  [x] Holds USDC
  [x] Holds 2+ distinct assets
  [x] Has granted at least one approval
  [x] Interacted with known DEX aggregator
  [x] 10+ transactions
  [ ] Holds RealFi vault token
  [ ] Engaged with 3+ DeFi spenders
  [ ] No active unlimited approvals
  [ ] 50+ transactions
  [ ] 200+ transactions (power user)

— Top recommended next actions —
  1. Review your approval history and revoke any unlimited approvals on a tool like revoke.cash
     Impact: +3 on Security Posture
  2. Try a swap on a Pharos DEX (FaroSwap) or deposit into a RealFi vault
     Impact: +5-8 on DeFi Engagement
  3. Register a PNS name at https://pns.xyz (the .pros namespace)
     Impact: Strengthens Identity

Explorer:            https://pharosscan.xyz/address/0x81de...
```

## Networks

| Network | Chain ID | RPC | Explorer |
|---|---|---|---|
| Mainnet (Pacific Ocean) | 1672 | `https://rpc.pharos.xyz` | `https://pharosscan.xyz` |
| Testnet (Atlantic) | 688689 | `https://atlantic.dplabs-internal.com` | `https://atlantic.pharosscan.xyz` |

## Why this exists

Pharos Network has explicitly called out **"Onchain onboarding flows"** as one of the skill categories they want to see more of in the Agent Center Skill Builder Campaign.

Most users land on a new chain and don't know how to make progress. The Onboarding Compass converts that fog into a measurable, actionable journey — with concrete next steps so the user can deepen their engagement category-by-category.

## Dependencies

- Node.js 18+
- `viem` ^2.21.0

## License

MIT
