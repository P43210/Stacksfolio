const express = require("express");

const router = express.Router();

const SBTC_CONTRACT_ADDRESS = "SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4";
const SBTC_CONTRACT_NAME = "sbtc-token";
const HIRO_BASE = process.env.HIRO_API_BASE || "https://api.hiro.so";

// sBTC uses a read-only Clarity call for total supply rather than the
// balances endpoint, since that reflects the full circulating amount
// backed 1:1 by BTC held by the signer set.
async function getSbtcTotalSupply() {
  const url = `${HIRO_BASE}/v2/contracts/call-read/${SBTC_CONTRACT_ADDRESS}/${SBTC_CONTRACT_NAME}/get-total-supply`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: SBTC_CONTRACT_ADDRESS,
      arguments: [],
    }),
  });

  if (!res.ok) {
    const err = new Error(`Hiro API ${res.status} fetching sBTC supply`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();

  // Clarity read-only responses are returned as hex-encoded Clarity values.
  // (ok uNNN) -> decode the uint from the hex payload.
  if (!data.okay || !data.result) return null;
  const hex = data.result;
  try {
    // Result format: 0x07 (ok) + 0x01 (uint) + 16-byte big-endian value
    const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
    const uintHex = clean.slice(4); // strip type prefixes
    const value = BigInt("0x" + uintHex);
    return Number(value) / 1e8; // sBTC has 8 decimals
  } catch {
    return null;
  }
}

const DEPOSIT_CONTRACT = `${SBTC_CONTRACT_ADDRESS}.sbtc-deposit`;
const WITHDRAWAL_CONTRACT = `${SBTC_CONTRACT_ADDRESS}.sbtc-withdrawal`;

const MINT_FUNCTIONS = new Set(["complete-deposit-wrapper", "complete-deposit"]);
const REDEEM_FUNCTIONS = new Set([
  "initiate-withdrawal-request",
  "complete-withdrawal-accept",
]);

// Clarity read-only/tx responses often expose a human-readable `repr` string
// for uint args, e.g. "u5000000". Pull the numeric amount out of the first
// uint-looking argument on the call (deposit/withdrawal amount is always
// the leading numeric arg on these contracts).
function extractSatsAmount(functionArgs) {
  if (!Array.isArray(functionArgs)) return null;
  for (const arg of functionArgs) {
    const repr = arg?.repr || "";
    const match = repr.match(/^u(\d+)$/);
    if (match) return Number(match[1]);
  }
  return null;
}

async function fetchContractActivity(contractId, limit) {
  const url = `${HIRO_BASE}/extended/v1/address/${contractId}/transactions?limit=${limit}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) return [];
  const data = await res.json();
  return data.results || [];
}

async function getRecentSbtcActivity(limit = 20) {
  const [depositTxs, withdrawalTxs] = await Promise.all([
    fetchContractActivity(DEPOSIT_CONTRACT, limit),
    fetchContractActivity(WITHDRAWAL_CONTRACT, limit),
  ]);

  const all = [...depositTxs, ...withdrawalTxs]
    .filter((tx) => tx.tx_type === "contract_call")
    .map((tx) => {
      const fn = tx.contract_call?.function_name || "unknown";
      const sats = extractSatsAmount(tx.contract_call?.function_args);
      let kind = "other";
      if (MINT_FUNCTIONS.has(fn)) kind = "mint";
      else if (REDEEM_FUNCTIONS.has(fn)) kind = "redeem";

      return {
        txId: tx.tx_id,
        function: fn,
        kind,
        amountSbtc: sats != null ? sats / 1e8 : null,
        status: tx.tx_status,
        timestamp: tx.burn_block_time_iso || null,
      };
    })
    .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

  return all;
}

function summarizeVolume(activity) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const last24h = activity.filter(
    (a) => a.timestamp && new Date(a.timestamp).getTime() >= cutoff
  );

  const sum = (items) =>
    items.reduce((total, a) => total + (a.amountSbtc || 0), 0);

  return {
    mintVolume24h: sum(last24h.filter((a) => a.kind === "mint")),
    redeemVolume24h: sum(last24h.filter((a) => a.kind === "redeem")),
    mintCount24h: last24h.filter((a) => a.kind === "mint").length,
    redeemCount24h: last24h.filter((a) => a.kind === "redeem").length,
  };
}

// GET /api/sbtc/status
router.get("/status", async (req, res) => {
  try {
    const [totalSupply, activity] = await Promise.allSettled([
      getSbtcTotalSupply(),
      getRecentSbtcActivity(20),
    ]);

    const supplyOk = totalSupply.status === "fulfilled" && totalSupply.value != null;
    const activityList = activity.status === "fulfilled" ? activity.value : [];
    const activityOk = activity.status === "fulfilled";

    res.json({
      contract: `${SBTC_CONTRACT_ADDRESS}.${SBTC_CONTRACT_NAME}`,
      // "feedStatus" reflects whether we could read live chain data just now --
      // it is NOT an audit of signer reserves or a peg-security guarantee.
      feedStatus: supplyOk && activityOk ? "live" : "degraded",
      totalSupplySbtc: supplyOk ? totalSupply.value : null,
      volume: summarizeVolume(activityList),
      recentActivity: activityList.slice(0, 10),
      note: "sBTC is backed 1:1 by BTC held by a decentralized signer set. Total supply and activity reflect on-chain data read directly from the sBTC deposit and withdrawal contracts.",
    });
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ error: err.message || "Failed to load sBTC status" });
  }
});

module.exports = router;
