const express = require("express");
const {
  getStxDetail,
  getPoxInfo,
  MICROSTX_PER_STX,
} = require("../lib/hiro");

const router = express.Router();

const AVG_BURN_BLOCK_MINUTES = 10; // Bitcoin's average block time, which anchors PoX cycles

function microToStx(micro) {
  return Number(micro || 0) / MICROSTX_PER_STX;
}

function estimateDateFromBurnBlocks(blocksRemaining) {
  if (blocksRemaining == null || blocksRemaining <= 0) return null;
  const minutesRemaining = blocksRemaining * AVG_BURN_BLOCK_MINUTES;
  return new Date(Date.now() + minutesRemaining * 60 * 1000).toISOString();
}

// GET /api/stacking/:address
// Reports whether an address is currently stacking, its unlock estimate,
// and the current PoX cycle parameters.
router.get("/:address", async (req, res) => {
  const { address } = req.params;
  try {
    const [stxDetail, pox] = await Promise.all([
      getStxDetail(address),
      getPoxInfo(),
    ]);

    const locked = microToStx(stxDetail.locked);
    const isStacking = locked > 0;

    const burnUnlockHeight = stxDetail.burnchain_unlock_height || null;
    const currentBurnHeight = pox.current_burnchain_block_height || null;
    const blocksRemaining =
      burnUnlockHeight && currentBurnHeight
        ? burnUnlockHeight - currentBurnHeight
        : null;

    res.json({
      address,
      isStacking,
      lockedStx: locked,
      unlockHeight: stxDetail.unlock_height || null,
      burnchainUnlockHeight: burnUnlockHeight,
      estimatedUnlockDate: estimateDateFromBurnBlocks(blocksRemaining),
      currentCycle: {
        id: pox.current_cycle?.id ?? null,
        minThresholdStx: pox.current_cycle?.min_threshold_ustx
          ? microToStx(pox.current_cycle.min_threshold_ustx)
          : null,
        stackedStx: pox.current_cycle?.stacked_ustx
          ? microToStx(pox.current_cycle.stacked_ustx)
          : null,
      },
      nextCycle: {
        id: pox.next_cycle?.id ?? null,
        minThresholdStx: pox.next_cycle?.min_threshold_ustx
          ? microToStx(pox.next_cycle.min_threshold_ustx)
          : null,
      },
      rewardCycleLength: pox.reward_cycle_length || null,
      rewardCycleDurationDays: pox.reward_cycle_length
        ? Math.round(
            (pox.reward_cycle_length * AVG_BURN_BLOCK_MINUTES) / 60 / 24
          )
        : null,
    });
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ error: err.message || "Failed to load stacking status" });
  }
});

// GET /api/stacking-calculator?amount=5000&apy=8
// Simple, transparent projection -- NOT a guarantee. STX stacking rewards
// are paid in BTC and vary with network participation, so we expose the
// APY as a user-adjustable input rather than pretending to know the future.
router.get("/calc/estimate", (req, res) => {
  const amount = Number(req.query.amount);
  const apy = Number(req.query.apy) || 6; // reasonable mid-range default

  if (!amount || amount <= 0) {
    return res.status(400).json({ error: "Provide a positive 'amount' of STX" });
  }
  if (apy < 0 || apy > 100) {
    return res.status(400).json({ error: "'apy' must be between 0 and 100" });
  }

  const annualYieldStx = amount * (apy / 100);
  res.json({
    amountStx: amount,
    assumedApyPercent: apy,
    estimated: {
      perCycle: annualYieldStx / (365 / 14), // PoX cycles are ~2 weeks
      monthly: annualYieldStx / 12,
      annual: annualYieldStx,
    },
    disclaimer:
      "Stacking rewards are paid in BTC and depend on live network participation and miner activity. This is a rough projection based on the APY you set, not a guarantee.",
  });
});

module.exports = router;
