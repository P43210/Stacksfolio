const db = require("./db");

function listFavorites(userAddress) {
  return db
    .prepare(
      "SELECT wallet_address as address, label, created_at as createdAt FROM favorites WHERE user_address = ? ORDER BY created_at ASC"
    )
    .all(userAddress);
}

function addFavorite(userAddress, walletAddress, label) {
  db.prepare(
    `INSERT INTO favorites (user_address, wallet_address, label, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_address, wallet_address) DO UPDATE SET label = excluded.label`
  ).run(userAddress, walletAddress, label || null, new Date().toISOString());
  return listFavorites(userAddress);
}

function removeFavorite(userAddress, walletAddress) {
  db.prepare(
    "DELETE FROM favorites WHERE user_address = ? AND wallet_address = ?"
  ).run(userAddress, walletAddress);
  return listFavorites(userAddress);
}

module.exports = { listFavorites, addFavorite, removeFavorite };
