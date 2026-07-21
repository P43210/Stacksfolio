const express = require("express");
const store = require("../lib/bountiesStore");
const { syncBounties } = require("../lib/bountiesSync");
const za = require("../lib/zeroAuthority");
const usersStore = require("../lib/usersStore");
const { requireAuth } = require("../lib/authMiddleware");

const router = express.Router();

const ADDRESS_PATTERN = /^(SP|ST)[0-9A-Z]{20,}$/i;

// GET /api/bounties/categories -- distinct categories currently in the cache,
// used to build preference checkboxes without hardcoding a list that could drift.
router.get("/categories", (req, res) => {
  res.json({ categories: store.listDistinctCategories() });
});

// GET /api/bounties/preferences -- the signed-in user's preferred categories
router.get("/preferences", requireAuth, (req, res) => {
  res.json({ categories: usersStore.getPreferredCategories(req.user.address) });
});

// POST /api/bounties/preferences  { categories: ["Marketing", "Meme"] }
router.post("/preferences", requireAuth, (req, res) => {
  const categories = Array.isArray(req.body?.categories) ? req.body.categories : [];
  const saved = usersStore.setPreferredCategories(req.user.address, categories);
  res.json({ categories: saved });
});

// GET /api/bounties/browse?status=open|closed|all&categories=Marketing,Meme
// Scoring is deliberately simple and transparent, not a black-box model:
//   +2 if the bounty's category is one you've marked as preferred
//   +1 per past win in that category (capped at 3) -- "you've done well here before"
// Signed-out visitors just get a plain listing sorted by end date.
router.get("/browse", (req, res) => {
  const status = ["open", "closed", "all"].includes(req.query.status) ? req.query.status : "all";
  const categories = (req.query.categories || "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const bounties = store.listBrowseBounties({ status, categories });

  let preferred = [];
  let winCounts = {};
  if (req.user) {
    preferred = usersStore.getPreferredCategories(req.user.address);
    winCounts = store.getCategoryWinCounts(req.user.address);
  }
  const preferredSet = new Set(preferred);

  const scored = bounties.map((b) => {
    let score = 0;
    if (b.category && preferredSet.has(b.category)) score += 2;
    if (b.category && winCounts[b.category]) score += Math.min(winCounts[b.category], 3);
    return { ...b, recommendedScore: score };
  });

  scored.sort((a, b) => {
    if (b.recommendedScore !== a.recommendedScore) return b.recommendedScore - a.recommendedScore;
    return (b.endDate || 0) - (a.endDate || 0);
  });

  res.json({
    bounties: scored,
    personalized: Boolean(req.user),
    availableCategories: store.listDistinctCategories(),
    cacheSize: store.countCachedBounties(),
    lastSyncAt: store.getSyncMeta("lastSyncAt"),
    apiConfigured: za.isConfigured(),
  });
});

// GET /api/bounties/stats/:address
router.get("/stats/:address", (req, res) => {
  const address = req.params.address.toUpperCase();
  if (!ADDRESS_PATTERN.test(address)) {
    return res.status(400).json({ error: "Provide a valid Stacks address" });
  }
  const wins = store.listWonBounties(address);
  const submissions = store.listSubmittedBounties(address);
  const completedCount = submissions.filter((s) => s.bountyCompleted).length;

  res.json({
    address,
    winsCount: wins.length,
    submissionsCount: submissions.length,
    completedCount,
    wins,
    submissions,
    cacheSize: store.countCachedBounties(),
    lastSyncAt: store.getSyncMeta("lastSyncAt"),
    apiConfigured: za.isConfigured(),
  });
});

// GET /api/bounties/sync-status
router.get("/sync-status", (req, res) => {
  res.json({
    apiConfigured: za.isConfigured(),
    cacheSize: store.countCachedBounties(),
    lastSyncAt: store.getSyncMeta("lastSyncAt"),
    lastSyncSummary: JSON.parse(store.getSyncMeta("lastSyncSummary") || "null"),
  });
});

// POST /api/bounties/sync -- manual trigger, useful for a first run or a demo
router.post("/sync", async (req, res) => {
  if (!za.isConfigured()) {
    return res.status(501).json({
      error: "Zero Authority API key is not configured. Set ZERO_AUTHORITY_API_KEY (see .env.example) and restart the server.",
    });
  }
  try {
    const summary = await syncBounties({ maxPages: 5 });
    res.json({ ok: true, summary });
  } catch (err) {
    res.status(500).json({ error: err.message || "Sync failed" });
  }
});

module.exports = router;
