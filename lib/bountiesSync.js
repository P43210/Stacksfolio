const za = require("./zeroAuthority");
const store = require("./bountiesStore");

/** One sync pass: list bounties, refresh anything not already cached as
 *  complete, upsert into the local cache. Returns a small summary so
 *  callers (route or scheduler) can log/report progress.
 */
async function syncBounties({ maxPages = 20, limit = 50 } = {}) {
  const summary = { listed: 0, refreshed: 0, skippedComplete: 0, errors: 0 };

  let list;
  try {
    list = await za.listAllBounties({ maxPages, limit });
  } catch (err) {
    summary.errors += 1;
    summary.listError = err.message;
    return summary;
  }

  summary.listed = list.length;

  for (const item of list) {
    const id = item?.id;
    if (!id) continue;

    if (store.isCachedCompleteWithCategory(id)) {
      summary.skippedComplete += 1;
      continue;
    }

    try {
      const detail = await za.getBounty(id);
      const winnerAddresses = za.extractWinnerAddresses(detail);
      const submitterAddresses = za.extractSubmitterAddresses(detail);
      store.upsertBounty(detail, winnerAddresses, submitterAddresses);
      summary.refreshed += 1;
    } catch (err) {
      summary.errors += 1;
    }
  }

  store.setSyncMeta("lastSyncAt", new Date().toISOString());
  store.setSyncMeta("lastSyncSummary", JSON.stringify(summary));
  return summary;
}

module.exports = { syncBounties };
