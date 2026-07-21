// lib/zeroAuthority.js
// Client for Zero Authority DAO's public bounties API (zeroauthoritydao.com).
//
// Confirmed live (fetched and inspected during development):
//   GET /api/bounties/{id} -> full bounty detail, including `winners` (each
//   with a `.address`), `submissions`, `status`, `bountyCompleted`, etc.
//   No API key required for this endpoint.
//
// NOT independently confirmed (this sandbox's network policy blocks
// zeroauthoritydao.com, so this could only be verified via search/fetch
// tools, not a live integration test):
//   GET /api/bounties -> a list endpoint almost certainly exists (standard
//   REST convention, and the Swagger operation naming implies it), but its
//   exact shape (pagination style, field names) is assumed here. The code
//   below is written defensively to handle a few common shapes; if it
//   doesn't match once you run this for real, check the actual response at
//   https://zeroauthoritydao.com/api-docs and adjust `parseListResponse`.

const NodeCache = require("node-cache");

const ZA_BASE = process.env.ZERO_AUTHORITY_API_BASE || "https://zeroauthoritydao.com/api";
const ZA_API_KEY = process.env.ZERO_AUTHORITY_API_KEY || "";
// Header name and optional scheme prefix are both configurable since the
// exact convention this API expects hasn't been confirmed against a live
// call from this environment -- see the note above and .env.example.
const ZA_API_KEY_HEADER = process.env.ZERO_AUTHORITY_API_KEY_HEADER || "x-api-key";
const ZA_API_KEY_SCHEME = process.env.ZERO_AUTHORITY_API_KEY_SCHEME || "";

const cache = new NodeCache({ stdTTL: 45, checkperiod: 60 });

function isConfigured() {
  return Boolean(ZA_API_KEY);
}

function authHeaders() {
  if (!ZA_API_KEY) return {};
  const value = ZA_API_KEY_SCHEME ? `${ZA_API_KEY_SCHEME} ${ZA_API_KEY}` : ZA_API_KEY;
  return { [ZA_API_KEY_HEADER]: value };
}

async function zaFetch(path, { ttl = 45, useCache = true } = {}) {
  if (!isConfigured()) {
    const err = new Error(
      "Zero Authority API key is not configured. Set ZERO_AUTHORITY_API_KEY (see .env.example)."
    );
    err.status = 501;
    throw err;
  }

  if (useCache) {
    const cached = cache.get(path);
    if (cached) return cached;
  }

  const res = await fetch(`${ZA_BASE}${path}`, {
    headers: { Accept: "application/json", ...authHeaders() },
  });
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      // ignore
    }
    const err = new Error(
      `Zero Authority API ${res.status} for ${path}${detail ? `: ${detail}` : ""}. If this is 401/403, double-check ZERO_AUTHORITY_API_KEY_HEADER / ZERO_AUTHORITY_API_KEY_SCHEME against the "Authorize" button at https://zeroauthoritydao.com/api-docs.`
    );
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  if (useCache) cache.set(path, data, ttl);
  return data;
}

/** Fetch full detail for one bounty. Confirmed shape. */
async function getBounty(id) {
  return zaFetch(`/bounties/${encodeURIComponent(id)}`);
}

/** Normalize a handful of plausible list-response shapes into a common form. */
function parseListResponse(raw) {
  if (Array.isArray(raw)) {
    return { items: raw, hasMore: false };
  }
  if (Array.isArray(raw?.data)) {
    return {
      items: raw.data,
      hasMore: Boolean(raw.hasMore) || (raw.page != null && raw.totalPages != null && raw.page < raw.totalPages),
    };
  }
  if (Array.isArray(raw?.bounties)) {
    return { items: raw.bounties, hasMore: Boolean(raw.hasMore) };
  }
  if (Array.isArray(raw?.items)) {
    return { items: raw.items, hasMore: Boolean(raw.hasMore) };
  }
  // Unknown shape: surface it clearly rather than silently returning nothing.
  const err = new Error(
    "Unrecognized bounty list response shape from Zero Authority API -- check /api-docs and update parseListResponse()"
  );
  err.rawSample = JSON.stringify(raw).slice(0, 500);
  throw err;
}

/** Fetch one page of the bounty list. */
async function listBountiesPage(page = 1, limit = 50) {
  const raw = await zaFetch(`/bounties?page=${page}&limit=${limit}`);
  return parseListResponse(raw);
}

/** Fetch up to `maxPages` pages of bounties (safety cap so a sync job can never run away). */
async function listAllBounties({ maxPages = 20, limit = 50 } = {}) {
  const all = [];
  let page = 1;
  while (page <= maxPages) {
    const { items, hasMore } = await listBountiesPage(page, limit);
    all.push(...items);
    if (!hasMore || items.length === 0) break;
    page += 1;
  }
  return all;
}

/** Extract winner Stacks addresses from a full bounty detail object. */
function extractWinnerAddresses(bounty) {
  if (!Array.isArray(bounty?.winners)) return [];
  return bounty.winners.map((w) => w.address).filter(Boolean);
}

/** Extract every submitter's Stacks address from a full bounty detail object. */
function extractSubmitterAddresses(bounty) {
  if (!Array.isArray(bounty?.submissions)) return [];
  return bounty.submissions.map((s) => s?.submitter?.address).filter(Boolean);
}

module.exports = {
  isConfigured,
  getBounty,
  listBountiesPage,
  listAllBounties,
  extractWinnerAddresses,
  extractSubmitterAddresses,
};
