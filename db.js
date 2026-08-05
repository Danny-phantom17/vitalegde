/* ============================================================
   db.js — All flat-file JSON reads/writes go through here.
   Same pattern as your Sirlife backend: isolating DB access in
   one place means swapping to MySQL later only means rewriting
   THIS file, not every route.
   ============================================================ */

const fs = require("fs");
const path = require("path");

const SEED_DATA_DIR = path.join(__dirname, "data");
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : SEED_DATA_DIR;

function filePath(name) {
  return path.join(DATA_DIR, `${name}.json`);
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function seedFileIfNeeded(name) {
  ensureDataDir();

  const target = filePath(name);
  if (fs.existsSync(target)) return target;

  const seed = path.join(SEED_DATA_DIR, `${name}.json`);
  if (DATA_DIR !== SEED_DATA_DIR && fs.existsSync(seed)) {
    fs.copyFileSync(seed, target);
  }

  return target;
}

// Read a JSON "table" (e.g. readDb("products") -> array/object from data/products.json)
function readDb(name) {
  const file = seedFileIfNeeded(name);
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
  const file = seedFileIfNeeded(name);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8");
}

module.exports = { readDb, writeDb, DATA_DIR, SEED_DATA_DIR };
