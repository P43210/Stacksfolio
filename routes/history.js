const express = require("express");
const snapshots = require("../lib/snapshotStore");
const { getBalances, MICROSTX_PER_STX } = require("../lib/hiro");

const router = express.Router();

// GET /api/history/:address?days=30
router.get("/:address", (req, res) => {
  const days = Math.min(Number(req.query.days) || 30, 180);
  const history = snapshots.getHistory(req.params.address, days);
  res.json({ address: req.params.address, days, history });
});

// POST /api/history/:address/snapshot
// Captures a data point right now, so a chart has something to show
// immediately rather than waiting for the next periodic sweep.
router.post("/:address/snapshot", async (req, res) => {
  const { address } = req.params;
  try {
    const balances = await getBalances(address);
    const stxBalance = Number(balances.stx?.balance || 0) / MICROSTX_PER_STX;
    const lockedStx = Number(balances.stx?.locked || 0) / MICROSTX_PER_STX;
    const ftEntries = Object.entries(balances.fungible_tokens || {});
    const sbtcEntry = ftEntries.find(([id]) => id.toLowerCase().includes("sbtc"));
    const sbtcBalance = sbtcEntry ? Number(sbtcEntry[1].balance || 0) / 1e8 : 0;

    const recorded = snapshots.recordIfStale(address, { stxBalance, lockedStx, sbtcBalance });
    res.json({ recorded });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "Failed to capture snapshot" });
  }
});

module.exports = router;
