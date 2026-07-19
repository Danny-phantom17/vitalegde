/* ============================================================
   db.js — All flat-file JSON reads/writes go through here.
   Same pattern as your Sirlife backend: isolating DB access in
   one place means swapping to MySQL later only means rewriting
   THIS file, not every route.
   ============================================================ */

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");

function filePath(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

// Read a JSON "table" (e.g. readDb("products") -> array/object from data/products.json)
function readDb(name) {
  const file = filePath(name);
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, "utf-8");
  try {
    return JSON.parse(raw || "[]");
  } catch (err) {
    console.error(`Failed to parse ${name}.json:`, err.message);
    return [];
  }
}

// Write a JSON "table" back to disk (pretty-printed so it's still
// readable/editable by hand if you ever need to).
function writeDb(name, data) {
  const file = filePath(name);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8");
}

module.exports = { readDb, writeDb, DATA_DIR };