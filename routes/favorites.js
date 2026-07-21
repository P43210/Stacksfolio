const express = require("express");
const { requireAuth } = require("../lib/authMiddleware");
const favorites = require("../lib/favoritesStore");

const router = express.Router();

const ADDRESS_PATTERN = /^(SP|ST)[0-9A-Z]{20,}$/i;

router.use(requireAuth);

// GET /api/favorites
router.get("/", (req, res) => {
  res.json({ favorites: favorites.listFavorites(req.user.address) });
});

// POST /api/favorites  { address, label? }
router.post("/", (req, res) => {
  const address = (req.body?.address || "").trim().toUpperCase();
  const label = (req.body?.label || "").trim() || null;

  if (!ADDRESS_PATTERN.test(address)) {
    return res.status(400).json({ error: "Provide a valid Stacks address (SP.../ST...)" });
  }

  const list = favorites.addFavorite(req.user.address, address, label);
  res.json({ favorites: list });
});

// DELETE /api/favorites/:address
router.delete("/:address", (req, res) => {
  const list = favorites.removeFavorite(req.user.address, req.params.address.toUpperCase());
  res.json({ favorites: list });
});

module.exports = router;
