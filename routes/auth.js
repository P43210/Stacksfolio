const express = require("express");
const crypto = require("crypto");
const { verifyMessageSignatureRsv } = require("@stacks/encryption");
const { publicKeyToAddress } = require("@stacks/transactions");

const db = require("../lib/db");
const { findOrCreateUser } = require("../lib/usersStore");
const {
  issueSessionCookie,
  clearSessionCookie,
} = require("../lib/authMiddleware");

const router = express.Router();

const NONCE_TTL_MS = 5 * 60 * 1000;

// GET /api/auth/challenge
// Issues a one-time message for the wallet to sign, proving address ownership.
router.get("/challenge", (req, res) => {
  const nonce = crypto.randomBytes(16).toString("hex");
  const message = `Sign in to Stacksfolio\n\nThis signature only proves you control this address. It does not authorize any transaction.\n\nNonce: ${nonce}`;

  db.prepare(
    "INSERT INTO auth_nonces (nonce, message, created_at) VALUES (?, ?, ?)"
  ).run(nonce, message, Date.now());

  res.json({ nonce, message });
});

function strip0x(hex) {
  return typeof hex === "string" && hex.startsWith("0x") ? hex.slice(2) : hex;
}

// POST /api/auth/verify  { address, publicKey, signature, nonce }
router.post("/verify", (req, res) => {
  const { address, nonce } = req.body || {};
  const publicKey = strip0x(req.body?.publicKey);
  const signature = strip0x(req.body?.signature);
  if (!address || !publicKey || !signature || !nonce) {
    return res.status(400).json({ error: "Missing address, publicKey, signature, or nonce" });
  }

  const record = db
    .prepare("SELECT * FROM auth_nonces WHERE nonce = ?")
    .get(nonce);

  if (!record) {
    return res.status(400).json({ error: "Sign-in request expired or already used. Try connecting again." });
  }
  // Single-use: consume immediately regardless of outcome below.
  db.prepare("DELETE FROM auth_nonces WHERE nonce = ?").run(nonce);

  if (Date.now() - record.created_at > NONCE_TTL_MS) {
    return res.status(400).json({ error: "Sign-in request expired. Try connecting again." });
  }

  let signatureValid = false;
  try {
    signatureValid = verifyMessageSignatureRsv({
      message: record.message,
      publicKey,
      signature,
    });
  } catch (err) {
    return res.status(400).json({ error: "Could not verify signature" });
  }

  if (!signatureValid) {
    return res.status(401).json({ error: "Signature did not match the sign-in request" });
  }

  // Confirm the public key actually derives the claimed address (mainnet or testnet).
  const derivedMainnet = publicKeyToAddress(publicKey, "mainnet");
  const derivedTestnet = publicKeyToAddress(publicKey, "testnet");
  if (address !== derivedMainnet && address !== derivedTestnet) {
    return res.status(401).json({ error: "Public key does not match the provided address" });
  }

  findOrCreateUser(address);
  issueSessionCookie(res, address);
  res.json({ address });
});

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// GET /api/auth/me
router.get("/me", (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Not signed in" });
  res.json({ address: req.user.address });
});

module.exports = router;
