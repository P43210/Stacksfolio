const express = require("express");
const { checkNameAvailability } = require("../lib/hiro");
const { requireAuth } = require("../lib/authMiddleware");
const store = require("../lib/watchlistStore");

const router = express.Router();

const NAME_PATTERN = /^[a-z0-9-_]+\.[a-z0-9-_]+$/i;

router.use(requireAuth);

// GET /api/watchlist
// Returns every watched name (for this signed-in user) with its *current* availability.
router.get("/", async (req, res) => {
  try {
    const names = store.listWatched(req.user.address);
    const checked = await Promise.allSettled(
      names.map((n) => checkNameAvailability(n))
    );
    const results = names.map((name, i) => {
      const r = checked[i];
      if (r.status === "fulfilled") return r.value;
      return { name, available: null, status: "unknown", owner: null, expireBlock: null };
    });
    res.json({ watchlist: results });
  } catch (err) {
    res.status(500).json({ error: err.message || "Failed to load watchlist" });
  }
});

// POST /api/watchlist  { name: "satoshi.btc" }
router.post("/", async (req, res) => {
  const name = (req.body?.name || "").trim().toLowerCase();
  if (!name || !NAME_PATTERN.test(name)) {
    return res.status(400).json({ error: "Provide a valid BNS name, e.g. satoshi.btc" });
  }
  try {
    store.addWatched(req.user.address, name);
    const status = await checkNameAvailability(name);
    res.json({ added: status });
  } catch (err) {
    res.status(500).json({ error: err.message || "Failed to add name" });
  }
});

// DELETE /api/watchlist/:name
router.delete("/:name", (req, res) => {
  const names = store.removeWatched(req.user.address, req.params.name.toLowerCase());
  res.json({ watchlist: names });
});

module.exports = router;
