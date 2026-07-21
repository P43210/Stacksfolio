// lib/hiro.js
// Thin client around Hiro's public Stacks Blockchain API + BNS endpoints.
// Docs: https://docs.stacks.co/reference/api/stacks-blockchain-api
//       Base URL: https://api.hiro.so  (no API key required for basic usage)

const NodeCache = require("node-cache");

const HIRO_BASE = process.env.HIRO_API_BASE || "https://api.hiro.so";

// Short-lived cache so repeated lookups (e.g. re-rendering the dashboard)
// don't hammer the public API or trip rate limits.
const cache = new NodeCache({ stdTTL: 30, checkperiod: 60 });

const MICROSTX_PER_STX = 1_000_000;

async function hiroFetch(path, { ttl = 30 } = {}) {
  const cacheKey = path;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const url = `${HIRO_BASE}${path}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!res.ok) {
    const err = new Error(`Hiro API ${res.status} for ${path}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  cache.set(cacheKey, data, ttl);
  return data;
}

/** Resolve a query string into a Stacks principal address.
 *  Accepts either a raw SP/ST address or a BNS name (e.g. "muneeb.btc").
 */
async function resolveToAddress(query) {
  const trimmed = query.trim();

  // Looks like a Stacks address already (mainnet SP.. / testnet ST..)
  if (/^(SP|ST)[0-9A-Z]{20,}$/i.test(trimmed)) {
    return { address: trimmed.toUpperCase(), name: null };
  }

  // Otherwise treat as a BNS name lookup
  const name = trimmed.toLowerCase();
  const details = await hiroFetch(`/v1/names/${encodeURIComponent(name)}`, {
    ttl: 60,
  });

  if (!details || !details.address) {
    const err = new Error(`Could not resolve "${query}" to a Stacks address`);
    err.status = 404;
    throw err;
  }

  return { address: details.address, name };
}

/** STX + fungible token + NFT balances for an address. */
async function getBalances(address) {
  return hiroFetch(`/extended/v1/address/${address}/balances`, { ttl: 20 });
}

/** STX-specific detail: locked amount, unlock height, total sent/received. */
async function getStxDetail(address) {
  return hiroFetch(`/extended/v1/address/${address}/stx`, { ttl: 20 });
}

/** Current PoX (stacking) protocol parameters: cycle length, min threshold, current cycle. */
async function getPoxInfo() {
  return hiroFetch(`/v2/pox`, { ttl: 60 });
}

/** Names owned by an address (BNS). */
async function getNamesOwned(address) {
  const data = await hiroFetch(`/v1/addresses/stacks/${address}`, {
    ttl: 60,
  });
  return data && Array.isArray(data.names) ? data.names : [];
}

/** Detail for a single BNS name: owner address, expire_block, status. */
async function getNameDetail(name) {
  return hiroFetch(`/v1/names/${encodeURIComponent(name)}`, { ttl: 60 });
}

/** Checks whether a BNS name is currently registered or free to claim.
 *  A 404 from the names endpoint means the name has never been registered
 *  (or has expired and grace-period lapsed), which we treat as "available".
 */
async function checkNameAvailability(name) {
  try {
    const detail = await getNameDetail(name);
    return {
      name,
      available: false,
      status: detail.status || "registered",
      owner: detail.address || null,
      expireBlock: detail.expire_block ?? null,
    };
  } catch (err) {
    if (err.status === 404) {
      return { name, available: true, status: "available", owner: null, expireBlock: null };
    }
    throw err;
  }
}

/** Core chain tip info, used to estimate real-world dates from block heights. */
async function getStatus() {
  return hiroFetch(`/extended/v1/status`, { ttl: 30 });
}

/** Total + unlocked STX supply, and (best-effort) sBTC fungible token supply. */
async function getStxSupply() {
  return hiroFetch(`/extended/v1/stx_supply`, { ttl: 60 });
}

/** Recent confirmed transactions for an address (used to surface sBTC mint/redeem activity). */
async function getRecentTransactions(address, limit = 20) {
  return hiroFetch(
    `/extended/v1/address/${address}/transactions?limit=${limit}`,
    { ttl: 20 }
  );
}

module.exports = {
  MICROSTX_PER_STX,
  resolveToAddress,
  getBalances,
  getStxDetail,
  getPoxInfo,
  getNamesOwned,
  getNameDetail,
  checkNameAvailability,
  getStatus,
  getStxSupply,
  getRecentTransactions,
};
