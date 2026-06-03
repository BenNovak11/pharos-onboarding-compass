#!/usr/bin/env node
/**
 * Pharos Onboarding Compass
 *
 * Reads a Pharos wallet across five dimensions and produces an onboarding
 * score (0-100), letter grade, persona classification, and actionable
 * next-step recommendations.
 *
 * Usage:
 *   node scripts/onboarding_compass.js <walletAddress> [mainnet|testnet] [--max-blocks N]
 */

import {
  createPublicClient,
  http,
  defineChain,
  isAddress,
  getAddress,
  parseAbi,
  formatUnits,
  formatEther,
  pad,
  keccak256,
  toBytes,
} from "viem";

/* URL constants are grouped at the top so they survive copy-paste workflows
 * where IDEs sometimes split long literals across multiple lines.
 */
const RPC_MAINNET = "https://rpc.pharos.xyz";
const RPC_TESTNET = "https://atlantic.dplabs-internal.com";
const EXPLORER_MAINNET = "https://pharosscan.xyz";
const EXPLORER_TESTNET = "https://atlantic.pharosscan.xyz";
const PNS_REGISTER_URL = "https://pns.xyz";

/* Known Pharos mainnet ecosystem addresses used for scoring signals. */
const ECOSYSTEM = {
  usdc: "0xC879C018dB60520F4355C26eD1a6D572cdAC1815",
  realfiVault: "0x94f7ebc6ae0819a4b4e231ae6ddaaf9bfd2a1a86",
  dexAggregator: "0x78466A1488f1883d71cFddd1c621351572dE0a1C",
};

function makeMainnet() {
  return defineChain({
    id: 1672,
    name: "Pharos Pacific Ocean Mainnet",
    nativeCurrency: { name: "Pharos", symbol: "PROS", decimals: 18 },
    rpcUrls: { default: { http: [RPC_MAINNET] } },
  });
}

function makeTestnet() {
  return defineChain({
    id: 688689,
    name: "Pharos Atlantic Testnet",
    nativeCurrency: { name: "Pharos", symbol: "PROS", decimals: 18 },
    rpcUrls: { default: { http: [RPC_TESTNET] } },
  });
}

const erc20Iface = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function name() view returns (string)",
]);

const allowanceIface = parseAbi([
  "function allowance(address,address) view returns (uint256)",
]);

const TOPIC_TRANSFER = keccak256(toBytes("Transfer(address,address,uint256)"));
const TOPIC_APPROVAL = keccak256(toBytes("Approval(address,address,uint256)"));

const UNBOUNDED_THRESHOLD = 2n ** 128n;
const GAS_SUFFICIENT_WEI = 100000000000000000n; // 0.1 PROS
const LOG_BATCH_SIZE = 1000;

const POINTS = {
  identity: 15,
  financial: 20,
  defi: 20,
  security: 15,
  citizenship: 30,
};

function toLetterGrade(numeric) {
  const table = [
    [95, "A+"], [90, "A"], [85, "A-"],
    [80, "B+"], [75, "B"], [70, "B-"],
    [65, "C+"], [60, "C"], [55, "C-"],
    [50, "D+"], [40, "D"],
  ];
  for (const [threshold, grade] of table) {
    if (numeric >= threshold) return grade;
  }
  return "F";
}

/* Try a contract read and return null on any failure rather than throwing.
 * Used heavily across the dimension analyzers because we'd rather degrade
 * gracefully than crash on a non-standard token.
 */
async function tryCall(client, address, abi, fn, args = []) {
  try {
    return await client.readContract({ address, abi, functionName: fn, args });
  } catch (e) {
    return null;
  }
}

/* Pharos RPCs cap getLogs at 1000 blocks per call, so we chunk the requested
 * range and concatenate. Failures on individual chunks are tolerated so a
 * single bad block range doesn't kill the whole scan.
 */
async function getLogsBatched(client, topics, fromBlock, toBlock, onTick) {
  const ranges = [];
  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const end = cursor + BigInt(LOG_BATCH_SIZE - 1);
    ranges.push([cursor, end > toBlock ? toBlock : end]);
    cursor = end + 1n;
  }

  const collected = [];
  for (let idx = 0; idx < ranges.length; idx++) {
    const [start, finish] = ranges[idx];
    try {
      const logs = await client.getLogs({ fromBlock: start, toBlock: finish, topics });
      collected.push(...logs);
    } catch {
      // Skip this chunk; continue scanning
    }
    if (onTick && (idx % 10 === 0 || idx === ranges.length - 1)) {
      onTick(idx + 1, ranges.length, `${collected.length} events`);
    }
  }
  return collected;
}

// Dimension 1: Identity Layer

async function scoreIdentity(client, wallet) {
  const out = {
    score: 0,
    max: POINTS.identity,
    milestones: [],
    details: [],
  };

  const nonce = await client.getTransactionCount({ address: wallet });

  out.milestones.push({ name: "First transaction sent", done: nonce > 0 });
  if (nonce > 0) out.score += 5;

  out.milestones.push({ name: "5+ transactions on Pharos", done: nonce >= 5 });
  if (nonce >= 5) out.score += 5;

  out.milestones.push({ name: "PNS name registered", done: null, note: "verify at pns.xyz" });

  if (nonce >= 1) out.score += 5;

  out.details.push(`Transaction count: ${nonce}`);
  return out;
}

// Dimension 2: Financial Readiness

async function scoreFinancial(client, wallet, isMainnet) {
  const out = {
    score: 0,
    max: POINTS.financial,
    milestones: [],
    details: [],
  };

  const nativeBal = await client.getBalance({ address: wallet });
  out.details.push(`Native PROS: ${Number(formatEther(nativeBal)).toFixed(4)}`);

  if (nativeBal > 0n) {
    out.score += 5;
    out.milestones.push({ name: "Holds native PROS", done: true });
  } else {
    out.milestones.push({ name: "Holds native PROS", done: false });
  }

  const gasOk = nativeBal >= GAS_SUFFICIENT_WEI;
  out.milestones.push({ name: "Sufficient gas (>= 0.1 PROS)", done: gasOk });
  if (gasOk) out.score += 3;

  let distinctAssets = nativeBal > 0n ? 1 : 0;

  if (isMainnet) {
    const usdcAddr = getAddress(ECOSYSTEM.usdc);
    const usdcBal = await tryCall(client, usdcAddr, erc20Iface, "balanceOf", [wallet]);
    const hasUsdc = usdcBal !== null && usdcBal > 0n;
    out.milestones.push({ name: "Holds USDC", done: hasUsdc });
    if (hasUsdc) {
      out.score += 6;
      distinctAssets++;
      out.details.push(`USDC: ${Number(formatUnits(usdcBal, 6)).toFixed(2)}`);
    }
  }

  const diversified = distinctAssets >= 2;
  out.milestones.push({ name: "Holds 2+ distinct assets", done: diversified });
  if (diversified) out.score += 3;

  if (out.score > out.max) out.score = out.max;
  return out;
}

// Dimension 3: DeFi Engagement

async function scoreDeFi(client, wallet, fromBlock, toBlock, isMainnet, onTick) {
  const out = {
    score: 0,
    max: POINTS.defi,
    milestones: [],
    details: [],
  };

  if (!isMainnet) {
    out.details.push("(DeFi scoring uses the mainnet protocol map; testnet skipped)");
    out.milestones.push({ name: "DeFi engagement (testnet limited)", done: null });
    return out;
  }

  const vault = getAddress(ECOSYSTEM.realfiVault);
  const vaultShares = await tryCall(client, vault, erc20Iface, "balanceOf", [wallet]);
  const holdsVault = vaultShares !== null && vaultShares > 0n;
  out.milestones.push({ name: "Holds RealFi vault token (VRPCQ)", done: holdsVault });
  if (holdsVault) {
    out.score += 8;
    out.details.push(`VRPCQ shares: ${formatUnits(vaultShares, 6)}`);
  }

  const ownerPadded = pad(wallet.toLowerCase(), { size: 32 });
  const approvalLogs = await getLogsBatched(
    client,
    [TOPIC_APPROVAL, ownerPadded],
    fromBlock,
    toBlock,
    (a, b, msg) => onTick && onTick("DeFi", a, b, msg),
  );

  const spenders = new Set();
  for (const log of approvalLogs) {
    if (log.topics[2]) spenders.add(log.topics[2].toLowerCase());
  }

  const hasApprovals = approvalLogs.length > 0;
  out.milestones.push({ name: "Has granted at least one approval", done: hasApprovals });
  if (hasApprovals) {
    out.score += 5;
    out.details.push(`Approvals scanned: ${approvalLogs.length}; distinct spenders: ${spenders.size}`);
  }

  const broad = spenders.size >= 3;
  out.milestones.push({ name: "Engaged with 3+ DeFi spenders", done: broad });
  if (broad) out.score += 4;

  const dexPadded = pad(ECOSYSTEM.dexAggregator.toLowerCase(), { size: 32 });
  const usedDex = spenders.has(dexPadded);
  out.milestones.push({ name: "Interacted with known DEX aggregator", done: usedDex });
  if (usedDex) out.score += 3;

  if (out.score > out.max) out.score = out.max;
  return out;
}

// Dimension 4: Security Posture

async function scoreSecurity(client, wallet, fromBlock, toBlock, onTick) {
  const out = {
    score: POINTS.security,
    max: POINTS.security,
    milestones: [],
    details: [],
  };

  const ownerPadded = pad(wallet.toLowerCase(), { size: 32 });
  const events = await getLogsBatched(
    client,
    [TOPIC_APPROVAL, ownerPadded],
    fromBlock,
    toBlock,
    (a, b, msg) => onTick && onTick("Security", a, b, msg),
  );

  if (events.length === 0) {
    out.milestones.push({ name: "Clean approval history", done: true });
    out.details.push("No approval events found in scanned range");
    return out;
  }

  const pairs = new Map();
  for (const log of events) {
    if (!log.topics[2]) continue;
    const token = getAddress(log.address);
    const spender = getAddress("0x" + log.topics[2].slice(-40));
    if (spender.toLowerCase() === wallet.toLowerCase()) continue;
    pairs.set(`${token.toLowerCase()}|${spender.toLowerCase()}`, { token, spender });
  }

  // Cap to first 30 pairs to keep latency bounded for very active wallets
  const pairList = Array.from(pairs.values()).slice(0, 30);
  const currentAllowances = await Promise.all(
    pairList.map(async (p) => {
      const allow = await tryCall(client, p.token, allowanceIface, "allowance", [wallet, p.spender]);
      return { pair: p, allow };
    }),
  );

  const unbounded = currentAllowances.filter(
    (x) => x.allow !== null && x.allow >= UNBOUNDED_THRESHOLD,
  );

  if (unbounded.length === 0) {
    out.milestones.push({ name: "No active unlimited approvals", done: true });
    out.details.push(`Checked ${pairList.length} approvals — all bounded or revoked`);
  } else {
    const penalty = Math.min(POINTS.security, unbounded.length * 3);
    out.score = Math.max(0, POINTS.security - penalty);
    out.milestones.push({ name: "No active unlimited approvals", done: false });
    out.details.push(`Active unlimited approvals: ${unbounded.length} (consider revoking)`);
  }

  return out;
}

// Dimension 5: Network Citizenship

async function scoreCitizenship(client, wallet) {
  const out = {
    score: 0,
    max: POINTS.citizenship,
    milestones: [],
    details: [],
  };

  const nonce = await client.getTransactionCount({ address: wallet });
  out.details.push(`Total transactions: ${nonce}`);

  const tiers = [
    { threshold: 1, points: 5, label: "First tx sent" },
    { threshold: 10, points: 8, label: "10+ transactions" },
    { threshold: 50, points: 8, label: "50+ transactions" },
    { threshold: 200, points: 9, label: "200+ transactions (power user)" },
  ];

  for (const tier of tiers) {
    const reached = nonce >= tier.threshold;
    out.milestones.push({ name: tier.label, done: reached });
    if (reached) out.score += tier.points;
  }

  if (out.score > out.max) out.score = out.max;
  return out;
}

// Persona classifier

function classifyPersona(dims, total) {
  if (total < 15) return "Brand New";

  const idRatio = dims.identity.score / dims.identity.max;
  const finRatio = dims.financial.score / dims.financial.max;
  const defiRatio = dims.defi.score / dims.defi.max;
  const citRatio = dims.citizenship.score / dims.citizenship.max;

  if (idRatio > 0.5 && finRatio > 0.5 && defiRatio < 0.3 && citRatio < 0.3) {
    return "Crypto-Native New to Pharos";
  }
  if (defiRatio > 0.7 && citRatio > 0.7) return "Power User";
  if (citRatio > 0.4) return "Active User";
  return "Exploring";
}

// Recommendation builder

function buildRecommendations(dims) {
  const list = [];

  if (dims.identity.score < dims.identity.max * 0.7) {
    if (dims.identity.score < 5) {
      list.push({
        action: "Send a first transaction on Pharos to establish identity",
        gain: "+5 on Identity",
      });
    }
    list.push({
      action: `Register a PNS name at ${PNS_REGISTER_URL} (the .pros namespace)`,
      gain: "Strengthens Identity",
    });
  }

  if (dims.financial.score < dims.financial.max * 0.6) {
    list.push({
      action: "Acquire USDC on Pharos or bridge from another chain",
      gain: "+6 on Financial Readiness",
    });
  }

  if (dims.defi.score < dims.defi.max * 0.5) {
    list.push({
      action: "Try a swap on a Pharos DEX (FaroSwap) or deposit into a RealFi vault",
      gain: "+5-8 on DeFi Engagement",
    });
  }

  if (dims.security.score < dims.security.max) {
    list.push({
      action: "Review your approval history and revoke any unlimited approvals on a tool like revoke.cash",
      gain: `+${dims.security.max - dims.security.score} on Security Posture`,
    });
  }

  if (dims.citizenship.score < dims.citizenship.max * 0.5) {
    list.push({
      action: "Increase activity — try contract interactions, NFT mints, or transfers",
      gain: "Boosts Citizenship",
    });
  }

  return list.slice(0, 3);
}

// Report formatter

function renderReport(wallet, networkName, explorer, dims, total, persona, recs) {
  const out = [];
  const grade = toLetterGrade(total);

  out.push(`Wallet:              ${wallet}`);
  out.push(`Network:             ${networkName}`);
  out.push(`Onboarding Score:    ${total} / 100   [${grade}]`);
  out.push(`Persona:             ${persona}`);
  out.push("");
  out.push("Dimension breakdown");

  for (const [key, d] of Object.entries(dims)) {
    const ratio = d.score / d.max;
    let label = "low";
    if (ratio >= 0.8) label = "strong";
    else if (ratio >= 0.5) label = "moderate";
    else if (ratio >= 0.25) label = "developing";
    out.push(`  ${key.padEnd(13)} ${d.score}/${d.max}   ${label}`);
  }

  out.push("");
  out.push("Milestones");

  const allMilestones = Object.values(dims).flatMap((d) => d.milestones);
  const finished = allMilestones.filter((m) => m.done === true).length;
  const trackable = allMilestones.filter((m) => m.done !== null).length;
  out.push(`  ${finished} / ${trackable} completed`);

  for (const m of allMilestones) {
    if (m.done === null) continue;
    out.push(`  ${m.done ? "[x]" : "[ ]"} ${m.name}`);
  }

  if (recs.length > 0) {
    out.push("");
    out.push("Top recommended next actions");
    recs.forEach((r, i) => {
      out.push(`  ${i + 1}. ${r.action}`);
      out.push(`     Impact: ${r.gain}`);
    });
  }

  out.push("");
  out.push(`Explorer:            ${explorer}/address/${wallet}`);
  return out.join("\n");
}

// Main entry

async function runCompass(walletInput, networkKey, opts) {
  if (!isAddress(walletInput)) {
    throw new Error(`Invalid wallet address: ${walletInput}`);
  }
  const wallet = getAddress(walletInput);
  const isMainnet = networkKey !== "testnet";

  const chain = isMainnet ? makeMainnet() : makeTestnet();
  const explorer = isMainnet ? EXPLORER_MAINNET : EXPLORER_TESTNET;
  const client = createPublicClient({ chain, transport: http() });

  const latest = await client.getBlockNumber();
  const maxBlocks = BigInt(opts.maxBlocks ?? 50000);
  const fromBlock = latest > maxBlocks ? latest - maxBlocks : 0n;
  const toBlock = latest;

  const tickFn = (dim, a, b, msg) => {
    process.stderr.write(`\r  [${dim}] ${a}/${b}  (${msg})            `);
  };

  const identity = await scoreIdentity(client, wallet);
  const financial = await scoreFinancial(client, wallet, isMainnet);
  const defi = await scoreDeFi(client, wallet, fromBlock, toBlock, isMainnet, tickFn);
  const security = await scoreSecurity(client, wallet, fromBlock, toBlock, tickFn);
  const citizenship = await scoreCitizenship(client, wallet);

  process.stderr.write("\n");

  const dims = { identity, financial, defi, security, citizenship };
  const total = Math.round(
    identity.score + financial.score + defi.score + security.score + citizenship.score,
  );
  const persona = classifyPersona(dims, total);
  const recs = buildRecommendations(dims);

  return renderReport(wallet, chain.name, explorer, dims, total, persona, recs);
}

function readArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0) return null;

  let wallet = null;
  let network = "mainnet";
  const opts = {};

  let i = 0;
  while (i < args.length) {
    const token = args[i];
    if (token === "mainnet" || token === "testnet") {
      network = token;
    } else if (token === "--max-blocks") {
      opts.maxBlocks = Number(args[i + 1]);
      i++;
    } else if (token.startsWith("0x")) {
      wallet = token;
    }
    i++;
  }

  if (!wallet) return null;
  return { wallet, network, opts };
}

async function entry() {
  const parsed = readArgs(process.argv);
  if (!parsed) {
    console.error("Usage: node scripts/onboarding_compass.js <wallet> [mainnet|testnet] [--max-blocks N]");
    process.exit(1);
  }
  try {
    const report = await runCompass(parsed.wallet, parsed.network, parsed.opts);
    console.log(report);
  } catch (err) {
    console.error(`Compass failed: ${err.message}`);
    process.exit(1);
  }
}

entry();

export { runCompass };
