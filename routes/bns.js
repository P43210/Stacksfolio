const express = require("express");
const { getNamesOwned, getNameDetail } = require("../lib/hiro");

const router = express.Router();

// GET /api/bns/:address
// Returns every BNS name owned by an address, with expiry details where available.
router.get("/:address", async (req, res) => {
  const { address } = req.params;
  try {
    const names = await getNamesOwned(address);

    const details = await Promise.allSettled(
      names.map((name) => getNameDetail(name))
    );

    const enriched = names.map((name, i) => {
      const result = details[i];
      if (result.status !== "fulfilled") {
        return { name, status: "unknown", expireBlock: null };
      }
      const d = result.value;
      return {
        name,
        status: d.status || "unknown",
        expireBlock: d.expire_block ?? null,
        lastTxId: d.last_txid ?? null,
      };
    });

    res.json({ address, names: enriched });
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ error: err.message || "Failed to load BNS names" });
  }
});

module.exports = router;
