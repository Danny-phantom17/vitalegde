/* ============================================================
   adminAuth.js — Real admin accounts (replaces the shared
   ADMIN_KEY system). Same hashing approach as auth.js (customer
   accounts): scrypt + per-admin salt, never stored/returned in
   plain text. Issues a token on login that admin.html sends back
   as "x-admin-token" on every write request.

   There is NO public "register" endpoint for admins on purpose —
   admin accounts are created via the one-time seed script
   (seed-admin.js) so randos can't create themselves an admin
   account through the API.
   ============================================================ */

const crypto = require("crypto");
const { readDb, writeDb } = require("./temp");

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function generateToken() {
  return crypto.randomBytes(32).toString("hex");
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => { raw += chunk; });
    req.on("end", () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

function sendJSON(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-admin-token, x-auth-token",
  });
  res.end(JSON.stringify(payload));
}

function publicAdmin(admin) {
  const { password, salt, ...safe } = admin;
  return safe;
}

// Checks the x-admin-token header against stored admin tokens.
// Used by routes.js to protect product/order write endpoints.
function isAdmin(req) {
  const token = req.headers["x-admin-token"];
  if (!token) return false;
  const admins = readDb("admins");
  return admins.some(a => a.token === token);
}

// ---------- POST /api/admin/login ----------
// body: { email, password }
async function adminLogin(req, res) {
  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const { email, password } = body;
  if (!email || !password) {
    return sendJSON(res, 400, { error: "email and password are required" });
  }

  const admins = readDb("admins");
  const admin = admins.find(a => a.email.toLowerCase() === email.toLowerCase());
  if (!admin) {
    return sendJSON(res, 401, { error: "Incorrect email or password" });
  }

  const attemptedHash = hashPassword(password, admin.salt);
  if (attemptedHash !== admin.password) {
    return sendJSON(res, 401, { error: "Incorrect email or password" });
  }

  admin.token = generateToken();
  writeDb("admins", admins);

  sendJSON(res, 200, { admin: publicAdmin(admin), token: admin.token });
}

// ---------- POST /api/admin/logout ----------
function adminLogout(req, res) {
  const token = req.headers["x-admin-token"];
  const admins = readDb("admins");
  const admin = admins.find(a => a.token === token);
  if (admin) {
    admin.token = null;
    writeDb("admins", admins);
  }
  sendJSON(res, 200, { success: true });
}

// ---------- GET /api/admin/me ----------
function adminMe(req, res) {
  const token = req.headers["x-admin-token"];
  if (!token) return sendJSON(res, 401, { error: "No token provided" });

  const admins = readDb("admins");
  const admin = admins.find(a => a.token === token);
  if (!admin) return sendJSON(res, 401, { error: "Invalid or expired token" });

  sendJSON(res, 200, { admin: publicAdmin(admin) });
}

module.exports = {
  isAdmin,
  adminLogin,
  adminLogout,
  adminMe,
  hashPassword, // exported so seed-admin.js can reuse it
};