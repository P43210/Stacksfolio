require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const { attachUser } = require("./lib/authMiddleware");
const { getBalances, MICROSTX_PER_STX } = require("./lib/hiro");
const snapshots = require("./lib/snapshotStore");

const lookupRoutes = require("./routes/lookup");
const portfolioRoutes = require("./routes/portfolio");
const stackingRoutes = require("./routes/stacking");
const bnsRoutes = require("./routes/bns");
const sbtcRoutes = require("./routes/sbtc");
const watchlistRoutes = require("./routes/watchlist");
const authRoutes = require("./routes/auth");
const favoritesRoutes = require("./routes/favorites");
const historyRoutes = require("./routes/history");
const bountiesRoutes = require("./routes/bounties");
const { syncBounties } = require("./lib/bountiesSync");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(attachUser);

// --- API routes ---
app.use("/api/lookup", lookupRoutes);
app.use("/api/portfolio", portfolioRoutes);
app.use("/api/stacking", stackingRoutes);
app.use("/api/bns", bnsRoutes);
app.use("/api/sbtc", sbtcRoutes);
app.use("/api/watchlist", watchlistRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/favorites", favoritesRoutes);
app.use("/api/history", historyRoutes);
app.use("/api/bounties", bountiesRoutes);

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "stacksfolio-api" });
});

// --- Static frontend ---
app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// --- Central error handler ---
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Unexpected server error" });
});

// --- Background history sweep ---
// Keeps building history for every wallet that already has at least one
// snapshot (e.g. favorited or previously viewed), even when nobody is
// actively looking at the dashboard right now.
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
async function sweepHistory() {
  const wallets = snapshots.listTrackedWallets();
  for (const address of wallets) {
    try {
      const balances = await getBalances(address);
      const stxBalance = Number(balances.stx?.balance || 0) / MICROSTX_PER_STX;
      const lockedStx = Number(balances.stx?.locked || 0) / MICROSTX_PER_STX;
      const ftEntries = Object.entries(balances.fungible_tokens || {});
      const sbtcEntry = ftEntries.find(([id]) => id.toLowerCase().includes("sbtc"));
      const sbtcBalance = sbtcEntry ? Number(sbtcEntry[1].balance || 0) / 1e8 : 0;
      snapshots.recordIfStale(address, { stxBalance, lockedStx, sbtcBalance });
    } catch {
      // Skip this wallet this round; try again next sweep.
    }
  }
}
setInterval(sweepHistory, SWEEP_INTERVAL_MS).unref();

// --- Background bounty sync ---
// Keeps the local bounty cache warm so wins lookups are instant. Runs once
// shortly after boot (so a fresh install has data quickly) and then on a
// regular interval. Capped per run (maxPages) to stay a well-behaved client
// of Zero Authority's API. Skipped entirely if no API key is configured.
const BOUNTY_SYNC_INTERVAL_MS = 30 * 60 * 1000;
if (require("./lib/zeroAuthority").isConfigured()) {
  setTimeout(() => {
    syncBounties({ maxPages: 10 }).catch(() => {});
  }, 5000).unref();
  setInterval(() => {
    syncBounties({ maxPages: 10 }).catch(() => {});
  }, BOUNTY_SYNC_INTERVAL_MS).unref();
} else {
  console.log("Zero Authority API key not configured -- skipping bounty sync (see .env.example).");
}

app.listen(PORT, () => {
  console.log(`Stacksfolio running at http://localhost:${PORT}`);
});
