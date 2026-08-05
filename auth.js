/* ============================================================
   auth.js - Customer authentication handlers for the API.
   Passwords are stored as scrypt hashes with a per-user salt.
   ============================================================ */

const crypto = require("crypto");
const { readDb, writeDb } = require("./db");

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
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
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

function publicUser(user) {
  const { password, salt, token, ...safe } = user;
  return safe;
}

function findUserByToken(token) {
  if (!token) return null;
  const users = readDb("users");
  return users.find(u => u.token === token) || null;
}

// POST /api/auth/register
async function register(req, res) {
  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (!name || !email || !password) {
    return sendJSON(res, 400, { error: "name, email, and password are required" });
  }
  if (!email.includes("@")) {
    return sendJSON(res, 400, { error: "Enter a valid email address" });
  }
  if (password.length < 6) {
    return sendJSON(res, 400, { error: "Password must be at least 6 characters" });
  }

  const users = readDb("users");
  if (users.some(u => String(u.email).toLowerCase() === email)) {
    return sendJSON(res, 409, { error: "An account with this email already exists" });
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const newUser = {
    id: users.length > 0 ? Math.max(...users.map(u => Number(u.id) || 0)) + 1 : 1,
    name,
    email,
    password: hashPassword(password, salt),
    salt,
    token: generateToken(),
    createdAt: new Date().toISOString(),
  };

  users.push(newUser);
  writeDb("users", users);

  sendJSON(res, 201, { user: publicUser(newUser), token: newUser.token });
}

// POST /api/auth/login
async function login(req, res) {
  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");

  if (!email || !password) {
    return sendJSON(res, 400, { error: "email and password are required" });
  }

  const users = readDb("users");
  const user = users.find(u => String(u.email).toLowerCase() === email);
  if (!user) {
    return sendJSON(res, 401, { error: "Incorrect email or password" });
  }

  const attemptedHash = hashPassword(password, user.salt);
  if (attemptedHash !== user.password) {
    return sendJSON(res, 401, { error: "Incorrect email or password" });
  }

  user.token = generateToken();
  writeDb("users", users);

  sendJSON(res, 200, { user: publicUser(user), token: user.token });
}

// GET /api/auth/me
function me(req, res) {
  const user = findUserByToken(req.headers["x-auth-token"]);
  if (!user) return sendJSON(res, 401, { error: "Invalid or expired session" });

  sendJSON(res, 200, { user: publicUser(user) });
}

// POST /api/auth/logout
function logout(req, res) {
  const token = req.headers["x-auth-token"];
  const users = readDb("users");
  const user = token ? users.find(u => u.token === token) : null;

  if (user) {
    user.token = null;
    writeDb("users", users);
  }

  sendJSON(res, 200, { success: true });
}

module.exports = {
  register,
  login,
  me,
  logout,
  findUserByToken,
  hashPassword,
};
