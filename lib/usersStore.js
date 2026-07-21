const db = require("./db");

function findOrCreateUser(address) {
  const existing = db.prepare("SELECT * FROM users WHERE address = ?").get(address);
  if (existing) return existing;

  db.prepare("INSERT INTO users (address, created_at) VALUES (?, ?)").run(
    address,
    new Date().toISOString()
  );
  return db.prepare("SELECT * FROM users WHERE address = ?").get(address);
}

function getUser(address) {
  return db.prepare("SELECT * FROM users WHERE address = ?").get(address);
}

function getPreferredCategories(address) {
  const row = db.prepare("SELECT preferred_categories as pc FROM users WHERE address = ?").get(address);
  if (!row || !row.pc) return [];
  return row.pc.split("|").filter(Boolean);
}

function setPreferredCategories(address, categories) {
  findOrCreateUser(address);
  const clean = (categories || []).filter(Boolean);
  const pipeJoined = clean.length ? `|${clean.join("|")}|` : "";
  db.prepare("UPDATE users SET preferred_categories = ? WHERE address = ?").run(pipeJoined, address);
  return clean;
}

module.exports = { findOrCreateUser, getUser, getPreferredCategories, setPreferredCategories };
