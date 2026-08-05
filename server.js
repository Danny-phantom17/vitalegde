/* ============================================================
   server.js — VitalEdge Medical backend
   Plain Node.js http server, no framework, flat-file JSON DB.
   Run: node server.js
   Default port: 4000 (change PORT below or via env var)
   ============================================================ */

const fs = require("fs");
const http = require("http");
const path = require("path");
const routes = require("./routes");
const auth = require("./auth");
const adminAuth = require("./adminAuth");

const PORT = process.env.PORT || 4000;
const STATIC_DIR = path.join(__dirname, "..");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;

  const decodedPath = decodeURIComponent(pathname);
  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const normalizedPath = path.normalize(relativePath);

  if (
    normalizedPath.startsWith("..") ||
    path.isAbsolute(normalizedPath) ||
    normalizedPath.split(path.sep).includes("vitaledge-backend") ||
    normalizedPath.split(path.sep).some(part => part.startsWith("."))
  ) {
    routes.sendJSON(res, 403, { error: "Forbidden" });
    return true;
  }

  const ext = path.extname(normalizedPath).toLowerCase();
  if (!CONTENT_TYPES[ext]) return false;

  const file = path.join(STATIC_DIR, normalizedPath);
  if (!file.startsWith(STATIC_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return false;
  }

  res.writeHead(200, {
    "Content-Type": CONTENT_TYPES[ext],
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
  });

  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  // Modern WHATWG URL API (replaces the deprecated url.parse())
  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = parsed.pathname;
  const query = Object.fromEntries(parsed.searchParams);

  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-token, x-auth-token",
    });
    return res.end();
  }

  // Log every request so you can see exactly what's coming in
  console.log(`${req.method} ${pathname}`);

  try {
    if (pathname === "/api/health" && req.method === "GET") {
      return routes.sendJSON(res, 200, { status: "ok" });
    }

    // ---------- PRODUCTS ----------
    if (pathname === "/api/products" && req.method === "GET") {
      return routes.getProducts(req, res, query);
    }

    const productMatch = pathname.match(/^\/api\/products\/(\d+)$/);
    if (productMatch && req.method === "GET") {
      return routes.getProductById(req, res, productMatch[1]);
    }

    const stockMatch = pathname.match(/^\/api\/products\/(\d+)\/stock$/);
    if (stockMatch && req.method === "PATCH") {
      return routes.updateProductStock(req, res, stockMatch[1]);
    }

    if (pathname === "/api/products" && req.method === "POST") {
      return routes.createProduct(req, res);
    }

    if (productMatch && req.method === "PUT") {
      return routes.updateProduct(req, res, productMatch[1]);
    }

    if (productMatch && req.method === "DELETE") {
      return routes.deleteProduct(req, res, productMatch[1]);
    }

    // ---------- ADMIN AUTH (real accounts, hashed passwords) ----------
    if (pathname === "/api/admin/login" && req.method === "POST") {
      return adminAuth.adminLogin(req, res);
    }
    if (pathname === "/api/admin/logout" && req.method === "POST") {
      return adminAuth.adminLogout(req, res);
    }
    if (pathname === "/api/admin/me" && req.method === "GET") {
      return adminAuth.adminMe(req, res);
    }

    // ---------- CUSTOMER AUTH ----------
    if (pathname === "/api/auth/register" && req.method === "POST") {
      return auth.register(req, res);
    }
    if (pathname === "/api/auth/login" && req.method === "POST") {
      return auth.login(req, res);
    }
    if (pathname === "/api/auth/me" && req.method === "GET") {
      return auth.me(req, res);
    }
    if (pathname === "/api/auth/logout" && req.method === "POST") {
      return auth.logout(req, res);
    }

    // ---------- CHECKOUT / ORDERS ----------
    if (pathname === "/api/checkout" && req.method === "POST") {
      return routes.checkout(req, res);
    }

    if (pathname === "/api/orders" && req.method === "GET") {
      return routes.getOrders(req, res);
    }

    if (pathname === "/api/admin/customers" && req.method === "GET") {
      return routes.getCustomers(req, res);
    }

    if (pathname === "/api/orders/mine" && req.method === "GET") {
      return routes.getMyOrders(req, res);
    }

    const orderMatch = pathname.match(/^\/api\/orders\/([\w-]+)$/);
    if (orderMatch && req.method === "GET") {
      return routes.getOrderById(req, res, orderMatch[1]);
    }

    const paymentClaimMatch = pathname.match(/^\/api\/orders\/([\w-]+)\/payment-claim$/);
    if (paymentClaimMatch && req.method === "PATCH") {
      return routes.markPaymentClaimed(req, res, paymentClaimMatch[1]);
    }

    const orderStatusMatch = pathname.match(/^\/api\/orders\/([\w-]+)\/status$/);
    if (orderStatusMatch && req.method === "PATCH") {
      return routes.updateOrderStatus(req, res, orderStatusMatch[1]);
    }

    // ---------- STATIC FRONTEND ----------
    if (!pathname.startsWith("/api/") && serveStatic(req, res, pathname)) {
      return;
    }

    // ---------- FALLBACK ----------
    routes.sendJSON(res, 404, { error: "Route not found" });
  } catch (err) {
    console.error("Server error:", err);
    routes.sendJSON(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`VitalEdge Medical API running at http://localhost:${PORT}`);
});
