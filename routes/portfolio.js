const express = require("express");
const { getBalances, MICROSTX_PER_STX } = require("../lib/hiro");
const snapshots = require("../lib/snapshotStore");

const router = express.Router();

function microToStx(micro) {
  const n = Number(micro || 0);
  return n / MICROSTX_PER_STX;
}

// GET /api/portfolio/:address
router.get("/:address", async (req, res) => {
  const { address } = req.params;
  try {
    const balances = await getBalances(address);

    const stx = {
      balance: microToStx(balances.stx?.balance),
      locked: microToStx(balances.stx?.locked),
      totalSent: microToStx(balances.stx?.total_sent),
      totalReceived: microToStx(balances.stx?.total_received),
    };

    // sBTC lives as a SIP-010 fungible token on the sbtc-token contract.
    // We scan the fungible_tokens map for any asset id containing "sbtc".
    const ftEntries = Object.entries(balances.fungible_tokens || {});
    const sbtcEntry = ftEntries.find(([assetId]) =>
      assetId.toLowerCase().includes("sbtc")
    );
    const sbtc = sbtcEntry
      ? {
          assetId: sbtcEntry[0],
          balance: Number(sbtcEntry[1].balance || 0) / 1e8, // sBTC uses 8 decimals like BTC
        }
      : { assetId: null, balance: 0 };

    const otherTokens = ftEntries
      .filter(([assetId]) => !assetId.toLowerCase().includes("sbtc"))
      .map(([assetId, info]) => ({
        assetId,
        balance: info.balance,
      }));

    const nftCount = Number(balances.non_fungible_tokens_owned || 0);
    // Some API versions expose this differently; fall back to counting keys.
    const nftFallback = Object.values(balances.non_fungible_tokens || {}).reduce(
      (sum, entry) => sum + Number(entry.count || 0),
      0
    );

    // Best-effort: keep a lightweight history for this wallet so the chart
    // has data without requiring a separate tracking step.
    try {
      snapshots.recordIfStale(address, {
        stxBalance: stx.balance,
        lockedStx: stx.locked,
        sbtcBalance: sbtc.balance,
      });
    } catch {
      // Never let history capture break the main portfolio response.
    }

    res.json({
      address,
      stx,
      sbtc,
      otherTokens,
      nftCount: nftCount || nftFallback || 0,
    });
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ error: err.message || "Failed to load portfolio" });
  }
});

module.exports = router;
