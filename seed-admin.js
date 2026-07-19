/* ============================================================
   seed-admin.js — Create an admin account from the terminal.

   Run it like this:
     node seed-admin.js "Daniel Joseph" daniel@vitaledge.com mypassword123

   There is no API route to create admin accounts — this keeps
   admin signup out of reach of anyone hitting your backend over
   the network. Run this script directly on the server/your machine
   whenever you need to add a new admin.
   ============================================================ */

const crypto = require("crypto");
const { readDb, writeDb } = require("./db");

const [, , name, email, password] = process.argv;

if (!name || !email || !password) {
  console.log("Usage: node seed-admin.js \"Full Name\" email@example.com password");
  process.exit(1);
}

if (password.length < 6) {
  console.log("Password must be at least 6 characters.");
  process.exit(1);
}

const admins = readDb("admins");

const exists = admins.some(a => a.email.toLowerCase() === email.toLowerCase());
if (exists) {
  console.log(`An admin with email "${email}" already exists.`);
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString("hex");
const hashed = crypto.scryptSync(password, salt, 64).toString("hex");

const newAdmin = {
  id: admins.length > 0 ? Math.max(...admins.map(a => a.id)) + 1 : 1,
  name,
  email: email.toLowerCase(),
  password: hashed,
  salt,
  token: null,
  createdAt: new Date().toISOString(),
};

admins.push(newAdmin);
writeDb("admins", admins);

console.log(`✅ Admin account created for ${name} (${email})`);
console.log("You can now log in at admin.html with this email and password.");