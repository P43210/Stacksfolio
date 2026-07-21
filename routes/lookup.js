const express = require("express");
const { resolveToAddress } = require("../lib/hiro");

const router = express.Router();

// GET /api/lookup/:query
// Resolves a raw STX address OR a BNS name to a canonical address.
router.get("/:query", async (req, res) => {
  try {
    const result = await resolveToAddress(req.params.query);
    res.json(result);
  } catch (err) {
    res
      .status(err.status || 500)
      .json({ error: err.message || "Lookup failed" });
  }
});

module.exports = router;
