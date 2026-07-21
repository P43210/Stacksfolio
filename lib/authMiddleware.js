const jwt = require("jsonwebtoken");
const { getJwtSecret } = require("./jwtSecret");

const COOKIE_NAME = "stacksfolio_session";
const SECRET = getJwtSecret();

function issueSessionCookie(res, address) {
  const token = jwt.sign({ address }, SECRET, { expiresIn: "30d" });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME);
}

// Attaches req.user = { address } if a valid session cookie is present.
// Does NOT reject the request if absent -- routes decide what to require.
function attachUser(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (token) {
    try {
      const payload = jwt.verify(token, SECRET);
      req.user = { address: payload.address };
    } catch {
      // invalid/expired token: treat as logged out
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Connect your wallet to use this feature" });
  }
  next();
}

module.exports = { COOKIE_NAME, issueSessionCookie, clearSessionCookie, attachUser, requireAuth };
