const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const DATA_DIR = path.join(__dirname, "..", "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, "stacksfolio.sqlite3"));
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    address TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_address TEXT NOT NULL,
    wallet_address TEXT NOT NULL,
    label TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(user_address, wallet_address)
  );

  CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_address TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_address, name)
  );

  CREATE TABLE IF NOT EXISTS snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wallet_address TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    stx_balance REAL,
    locked_stx REAL,
    sbtc_balance REAL
  );
  CREATE INDEX IF NOT EXISTS idx_snapshots_wallet ON snapshots(wallet_address, captured_at);

  CREATE TABLE IF NOT EXISTS auth_nonces (
    nonce TEXT PRIMARY KEY,
    message TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bounties (
    id TEXT PRIMARY KEY,
    name TEXT,
    status TEXT,
    bounty_completed INTEGER,
    winners_count INTEGER,
    submissions_count INTEGER,
    total_payment REAL,
    -- Pipe-delimited, upper-cased addresses e.g. "|SP123...|SP456...|",
    -- so "did this address win/submit" is a simple, index-friendly LIKE
    -- match without needing a JSON1 extension dependency.
    winner_addresses TEXT DEFAULT '',
    submitter_addresses TEXT DEFAULT '',
    end_date INTEGER,
    synced_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_bounties_winner_addresses ON bounties(winner_addresses);
  CREATE INDEX IF NOT EXISTS idx_bounties_submitter_addresses ON bounties(submitter_addresses);

  CREATE TABLE IF NOT EXISTS sync_meta (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

// Guarded migrations for columns added after the table may already have been
// created on disk by an earlier version of this schema. SQLite has no
// "ADD COLUMN IF NOT EXISTS", so we probe and swallow the duplicate-column
// error instead.
function addColumnIfMissing(table, columnDef) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  } catch (err) {
    if (!/duplicate column/i.test(err.message)) throw err;
  }
}
addColumnIfMissing("bounties", "submitter_addresses TEXT DEFAULT ''");
addColumnIfMissing("bounties", "end_date INTEGER");
addColumnIfMissing("bounties", "category TEXT");
addColumnIfMissing("users", "preferred_categories TEXT DEFAULT ''");
db.exec(`CREATE INDEX IF NOT EXISTS idx_bounties_category ON bounties(category)`);

// Sweep expired auth nonces occasionally so the table doesn't grow forever.
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000; // 10 minutes
  db.prepare("DELETE FROM auth_nonces WHERE created_at < ?").run(cutoff);
}, 5 * 60 * 1000).unref();

module.exports = db;
