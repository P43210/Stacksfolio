const db = require("./db");

function listWatched(userAddress) {
  return db
    .prepare(
      "SELECT name, created_at as createdAt FROM watchlist WHERE user_address = ? ORDER BY created_at ASC"
    )
    .all(userAddress)
    .map((row) => row.name);
}

function addWatched(userAddress, name) {
  db.prepare(
    "INSERT OR IGNORE INTO watchlist (user_address, name, created_at) VALUES (?, ?, ?)"
  ).run(userAddress, name, new Date().toISOString());
  return listWatched(userAddress);
}

function removeWatched(userAddress, name) {
  db.prepare("DELETE FROM watchlist WHERE user_address = ? AND name = ?").run(
    userAddress,
    name
  );
  return listWatched(userAddress);
}

module.exports = { listWatched, addWatched, removeWatched };
