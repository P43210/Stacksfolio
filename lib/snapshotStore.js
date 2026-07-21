const db = require("./db");

const MIN_INTERVAL_MS = 5 * 60 * 1000; // don't record more than once per 5 min per wallet

function recordIfStale(walletAddress, { stxBalance, lockedStx, sbtcBalance }) {
  const last = db
    .prepare(
      "SELECT captured_at as capturedAt FROM snapshots WHERE wallet_address = ? ORDER BY captured_at DESC LIMIT 1"
    )
    .get(walletAddress);

  if (last && Date.now() - new Date(last.capturedAt).getTime() < MIN_INTERVAL_MS) {
    return false; // too soon, skip
  }

  db.prepare(
    `INSERT INTO snapshots (wallet_address, captured_at, stx_balance, locked_stx, sbtc_balance)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    walletAddress,
    new Date().toISOString(),
    stxBalance ?? null,
    lockedStx ?? null,
    sbtcBalance ?? null
  );
  return true;
}

function getHistory(walletAddress, days = 30) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  return db
    .prepare(
      `SELECT captured_at as capturedAt, stx_balance as stxBalance, locked_stx as lockedStx, sbtc_balance as sbtcBalance
       FROM snapshots
       WHERE wallet_address = ? AND captured_at >= ?
       ORDER BY captured_at ASC`
    )
    .all(walletAddress, cutoff);
}

function listTrackedWallets() {
  return db
    .prepare("SELECT DISTINCT wallet_address as address FROM snapshots")
    .all()
    .map((r) => r.address);
}

module.exports = { recordIfStale, getHistory, listTrackedWallets };
