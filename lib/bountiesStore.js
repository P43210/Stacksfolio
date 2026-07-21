const db = require("./db");

function toPipeList(addresses) {
  const clean = (addresses || []).filter(Boolean).map((a) => a.toUpperCase());
  return clean.length ? `|${clean.join("|")}|` : "";
}

function upsertBounty(bounty, winnerAddresses, submitterAddresses = []) {
  db.prepare(
    `INSERT INTO bounties (id, name, status, bounty_completed, winners_count, submissions_count, total_payment, winner_addresses, submitter_addresses, end_date, category, synced_at)
     VALUES (@id, @name, @status, @bountyCompleted, @winnersCount, @submissionsCount, @totalPayment, @winnerAddresses, @submitterAddresses, @endDate, @category, @syncedAt)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       status = excluded.status,
       bounty_completed = excluded.bounty_completed,
       winners_count = excluded.winners_count,
       submissions_count = excluded.submissions_count,
       total_payment = excluded.total_payment,
       winner_addresses = excluded.winner_addresses,
       submitter_addresses = excluded.submitter_addresses,
       end_date = excluded.end_date,
       category = excluded.category,
       synced_at = excluded.synced_at`
  ).run({
    id: bounty.id,
    name: bounty.name || null,
    status: bounty.status || null,
    bountyCompleted: bounty.bountyCompleted ? 1 : 0,
    winnersCount: bounty.winnersCount ?? winnerAddresses.length,
    submissionsCount: bounty.submissionsCount ?? submitterAddresses.length,
    totalPayment: bounty.totalPayment ?? null,
    winnerAddresses: toPipeList(winnerAddresses),
    submitterAddresses: toPipeList(submitterAddresses),
    endDate: bounty.endDate ?? null,
    // The API has returned this as either a plain string or a {name} object
    // in different places we've observed -- normalize defensively.
    category: (typeof bounty.category === "string" ? bounty.category : bounty.category?.name) || null,
    syncedAt: new Date().toISOString(),
  });
}

function isCachedComplete(id) {
  const row = db.prepare("SELECT bounty_completed as bc FROM bounties WHERE id = ?").get(id);
  return Boolean(row && row.bc === 1);
}

/** True if this bounty is cached AND already has category data. Used to
 *  avoid permanently skipping re-fetch of bounties that were cached by an
 *  older version of this schema, before the category column existed. */
function isCachedCompleteWithCategory(id) {
  const row = db.prepare("SELECT bounty_completed as bc, category FROM bounties WHERE id = ?").get(id);
  return Boolean(row && row.bc === 1 && row.category);
}

/** Every cached bounty where this address appears in the winners list. */
function listWonBounties(address) {
  const needle = `%|${address.toUpperCase()}|%`;
  return db
    .prepare(
      `SELECT id, name, status, winners_count as winnersCount, submissions_count as submissionsCount,
              total_payment as totalPayment, end_date as endDate, synced_at as syncedAt
       FROM bounties
       WHERE winner_addresses LIKE ?
       ORDER BY end_date DESC`
    )
    .all(needle);
}

/** Every cached bounty this address submitted an entry to (won or not). */
function listSubmittedBounties(address) {
  const needle = `%|${address.toUpperCase()}|%`;
  return db
    .prepare(
      `SELECT id, name, status, bounty_completed as bountyCompleted, winners_count as winnersCount,
              submissions_count as submissionsCount, total_payment as totalPayment,
              end_date as endDate, winner_addresses as winnerAddresses, synced_at as syncedAt
       FROM bounties
       WHERE submitter_addresses LIKE ?
       ORDER BY end_date DESC`
    )
    .all(needle)
    .map((row) => ({
      ...row,
      won: row.winnerAddresses.includes(`|${address.toUpperCase()}|`),
    }));
}

function countCachedBounties() {
  return db.prepare("SELECT COUNT(*) as count FROM bounties").get().count;
}

/** Every distinct, non-null category currently in the cache -- used to build
 *  the preference checkboxes dynamically rather than hardcoding a list that
 *  could drift from what Zero Authority actually uses. */
function listDistinctCategories() {
  return db
    .prepare("SELECT DISTINCT category FROM bounties WHERE category IS NOT NULL ORDER BY category ASC")
    .all()
    .map((r) => r.category);
}

/** Browse listing with optional status/category filters. `status` is
 *  "open" | "closed" | "all". Sorting/scoring is applied by the caller
 *  (route layer), since it depends on the viewer's preferences/history. */
function listBrowseBounties({ status = "all", categories = [] } = {}) {
  const clauses = [];
  const params = {};

  if (status === "open") {
    clauses.push("bounty_completed = 0");
  } else if (status === "closed") {
    clauses.push("bounty_completed = 1");
  }

  if (categories.length > 0) {
    const placeholders = categories.map((_, i) => `@cat${i}`).join(", ");
    categories.forEach((c, i) => { params[`cat${i}`] = c; });
    clauses.push(`category IN (${placeholders})`);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return db
    .prepare(
      `SELECT id, name, status, category, bounty_completed as bountyCompleted, winners_count as winnersCount,
              submissions_count as submissionsCount, total_payment as totalPayment,
              end_date as endDate, synced_at as syncedAt
       FROM bounties
       ${where}
       ORDER BY end_date DESC
       LIMIT 300`
    )
    .all(params);
}

/** How many bounties this address has won, grouped by category -- the input
 *  to the "you've done well in X before" part of the recommendation score. */
function getCategoryWinCounts(address) {
  const needle = `%|${address.toUpperCase()}|%`;
  const rows = db
    .prepare(
      `SELECT category, COUNT(*) as count
       FROM bounties
       WHERE winner_addresses LIKE ? AND category IS NOT NULL
       GROUP BY category`
    )
    .all(needle);
  const counts = {};
  rows.forEach((r) => { counts[r.category] = r.count; });
  return counts;
}

function getSyncMeta(key) {
  const row = db.prepare("SELECT value FROM sync_meta WHERE key = ?").get(key);
  return row ? row.value : null;
}

function setSyncMeta(key, value) {
  db.prepare(
    `INSERT INTO sync_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

module.exports = {
  upsertBounty,
  listWonBounties,
  listSubmittedBounties,
  listBrowseBounties,
  listDistinctCategories,
  getCategoryWinCounts,
  isCachedComplete,
  isCachedCompleteWithCategory,
  countCachedBounties,
  getSyncMeta,
  setSyncMeta,
};
