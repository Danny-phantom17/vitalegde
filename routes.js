/* ============================================================
   routes.js — Request handlers for the VitalEdge Medical API.
   Plain vanilla Node (no framework), same style as Sirlife.
   ============================================================ */

const { readDb, writeDb } = require("./db");
const { isAdmin } = require("./adminAuth");

function sendJSON(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*", // allow your front end (Live Server, different port) to call this
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-admin-token, x-auth-token",
  });
  res.end(body);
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

// ---------- PRODUCTS ----------

// GET /api/products  — optional ?category= and ?search= query params
function getProducts(req, res, query) {
  let products = readDb("products");

  if (query.category && query.category !== "All") {
    products = products.filter(p => p.category === query.category);
  }
  if (query.search) {
    const term = query.search.toLowerCase();
    products = products.filter(p =>
      p.name.toLowerCase().includes(term) ||
      p.sub.toLowerCase().includes(term) ||
      p.category.toLowerCase().includes(term)
    );
  }

  sendJSON(res, 200, products);
}

// GET /api/products/:id
function getProductById(req, res, id) {
  const products = readDb("products");
  const product = products.find(p => p.id === Number(id));
  if (!product) return sendJSON(res, 404, { error: "Product not found" });
  sendJSON(res, 200, product);
}

// PATCH /api/products/:id/stock   body: { stock: 25 }  (set stock directly)
async function updateProductStock(req, res, id) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });

  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  if (typeof body.stock !== "number" || body.stock < 0) {
    return sendJSON(res, 400, { error: "stock must be a non-negative number" });
  }

  const products = readDb("products");
  const product = products.find(p => p.id === Number(id));
  if (!product) return sendJSON(res, 404, { error: "Product not found" });

  product.stock = body.stock;
  writeDb("products", products);

  sendJSON(res, 200, product);
}

// ---------- ORDERS / CHECKOUT ----------

// POST /api/checkout
// body: { items: [{ id, qty }], customer: { name, email, address } }
// Validates stock for every line, decrements stock, writes an order record.
// This is the ONE place stock actually changes — keeping it server-side
// (instead of trusting the browser) is what prevents overselling.
async function checkout(req, res) {
  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    return sendJSON(res, 400, { error: "No items in checkout request" });
  }

  const products = readDb("products");

  // 1. Validate every line BEFORE changing anything (all-or-nothing)
  const errors = [];
  for (const line of items) {
    const product = products.find(p => p.id === Number(line.id));
    if (!product) {
      errors.push(`Product ${line.id} not found`);
      continue;
    }
    if (line.qty <= 0) {
      errors.push(`Invalid quantity for ${product.name}`);
      continue;
    }
    if (product.stock < line.qty) {
      errors.push(`${product.name} only has ${product.stock} in stock (requested ${line.qty})`);
    }
  }

  if (errors.length > 0) {
    return sendJSON(res, 409, { error: "Stock validation failed", details: errors });
  }

  // 2. Decrement stock now that we know every line is valid
  let subtotal = 0;
  const orderLines = items.map(line => {
    const product = products.find(p => p.id === Number(line.id));
    product.stock -= line.qty;
    const lineTotal = product.price * line.qty;
    subtotal += lineTotal;
    return {
      id: product.id,
      name: product.name,
      price: product.price,
      qty: line.qty,
      lineTotal: Number(lineTotal.toFixed(2)),
    };
  });

  writeDb("products", products);

  // 3. Identify the logged-in customer (if any) via x-auth-token,
  //    so the order can be traced back to a real account for the
  //    dashboard's order history. Falls back to whatever the
  //    request body sent if nobody's logged in.
  let customer = body.customer || {};
  let userId = null;
  const authToken = req.headers["x-auth-token"];
  if (authToken) {
    const users = readDb("users");
    const user = users.find(u => u.token === authToken);
    if (user) {
      userId = user.id;
      customer = { name: user.name, email: user.email };
    }
  }

  // 4. Record the order
  const orders = readDb("orders");
  const newOrder = {
    id: `VE-${10000 + orders.length + 1}`,
    date: new Date().toISOString(),
    userId,
    customer,
    items: orderLines,
    subtotal: Number(subtotal.toFixed(2)),
    status: "Processing",
  };
  orders.push(newOrder);
  writeDb("orders", orders);

  sendJSON(res, 201, newOrder);
}

// GET /api/orders/mine
// header: x-auth-token — returns only the orders belonging to the
// logged-in customer making the request. Used by dashboard.html to
// show a real, personal order history instead of demo data.
function getMyOrders(req, res) {
  const authToken = req.headers["x-auth-token"];
  if (!authToken) return sendJSON(res, 401, { error: "Not logged in" });

  const users = readDb("users");
  const user = users.find(u => u.token === authToken);
  if (!user) return sendJSON(res, 401, { error: "Invalid or expired session" });

  const orders = readDb("orders");
  const myOrders = orders.filter(o => o.userId === user.id);
  sendJSON(res, 200, myOrders);
}

// GET /api/orders   (admin-only — this lists EVERY customer's orders,
// so it must never be reachable by a plain logged-in customer)
function getOrders(req, res) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });
  sendJSON(res, 200, readDb("orders"));
}

// GET /api/admin/customers  (admin-only)
// Lists every registered customer account, with real order count and
// total spend computed from the orders that were actually synced to
// this backend (see cart.js's best-effort checkout sync).
function getCustomers(req, res) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });

  const users = readDb("users");
  const orders = readDb("orders");

  const customers = users.map(u => {
    const userOrders = orders.filter(o => o.userId === u.id);
    const totalSpent = userOrders.reduce((sum, o) => sum + (o.subtotal || 0), 0);
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      joined: u.createdAt,
      orderCount: userOrders.length,
      totalSpent: Number(totalSpent.toFixed(2)),
    };
  });

  sendJSON(res, 200, customers);
}

// GET /api/orders/:id
// Allowed for: the admin, OR the customer who actually placed this
// order (their x-auth-token must resolve to the order's userId).
// Order IDs are sequential (VE-10001, VE-10002...) and easy to guess,
// so without this check anyone could read any other customer's
// name/email/items just by walking the ID sequence.
function getOrderById(req, res, id) {
  const orders = readDb("orders");
  const order = orders.find(o => o.id === id);
  if (!order) return sendJSON(res, 404, { error: "Order not found" });

  if (isAdmin(req)) return sendJSON(res, 200, order);

  const authToken = req.headers["x-auth-token"];
  const users = readDb("users");
  const user = authToken ? users.find(u => u.token === authToken) : null;

  if (!user || order.userId !== user.id) {
    return sendJSON(res, 401, { error: "Unauthorized" });
  }

  sendJSON(res, 200, order);
}

// PATCH /api/orders/:id/payment-claim
// Customer-facing (no admin auth needed) — just records that the
// customer says they've sent payment. This is NOT verified proof;
// it just flags the order for the admin to manually check their
// bank account against and confirm before shipping.
function markPaymentClaimed(req, res, id) {
  const orders = readDb("orders");
  const order = orders.find(o => o.id === id);
  if (!order) return sendJSON(res, 404, { error: "Order not found" });

  order.paymentClaimed = true;
  order.paymentClaimedAt = new Date().toISOString();
  writeDb("orders", orders);

  sendJSON(res, 200, order);
}

// POST /api/products   (admin) — create a new product
async function createProduct(req, res) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });

  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const required = ["name", "category", "sub", "price", "img"];
  const missing = required.filter(field => body[field] === undefined);
  if (missing.length > 0) {
    return sendJSON(res, 400, { error: `Missing fields: ${missing.join(", ")}` });
  }

  const products = readDb("products");
  const nextId = products.length > 0 ? Math.max(...products.map(p => p.id)) + 1 : 1;

  const newProduct = {
    id: nextId,
    name: body.name,
    category: body.category,
    sub: body.sub,
    price: Number(body.price),
    oldPrice: body.oldPrice ? Number(body.oldPrice) : null,
    rating: body.rating ? Number(body.rating) : 0,
    img: body.img,
    stock: body.stock !== undefined ? Number(body.stock) : 0,
    featured: Boolean(body.featured),
  };

  products.push(newProduct);
  writeDb("products", products);
  sendJSON(res, 201, newProduct);
}

// PUT /api/products/:id   (admin) — replace/update product fields
async function updateProduct(req, res, id) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });

  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const products = readDb("products");
  const product = products.find(p => p.id === Number(id));
  if (!product) return sendJSON(res, 404, { error: "Product not found" });

  // Only overwrite fields that were actually sent
  const editableFields = ["name", "category", "sub", "price", "oldPrice", "rating", "img", "stock", "featured"];
  editableFields.forEach(field => {
    if (body[field] !== undefined) product[field] = body[field];
  });

  writeDb("products", products);
  sendJSON(res, 200, product);
}

// DELETE /api/products/:id   (admin)
function deleteProduct(req, res, id) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });

  const products = readDb("products");
  const index = products.findIndex(p => p.id === Number(id));
  if (index === -1) return sendJSON(res, 404, { error: "Product not found" });

  const [removed] = products.splice(index, 1);
  writeDb("products", products);
  sendJSON(res, 200, { deleted: removed });
}

// PATCH /api/orders/:id/status   (admin)   body: { status: "Delivered" }
async function updateOrderStatus(req, res, id) {
  if (!isAdmin(req)) return sendJSON(res, 401, { error: "Unauthorized" });

  let body;
  try {
    body = await readRequestBody(req);
  } catch {
    return sendJSON(res, 400, { error: "Invalid JSON body" });
  }

  const validStatuses = ["Processing", "In Transit", "Delivered", "Cancelled"];
  if (!validStatuses.includes(body.status)) {
    return sendJSON(res, 400, { error: `status must be one of: ${validStatuses.join(", ")}` });
  }

  const orders = readDb("orders");
  const order = orders.find(o => o.id === id);
  if (!order) return sendJSON(res, 404, { error: "Order not found" });

  // If cancelling, restock the items automatically
  if (body.status === "Cancelled" && order.status !== "Cancelled") {
    const products = readDb("products");
    order.items.forEach(line => {
      const product = products.find(p => p.id === line.id);
      if (product) product.stock += line.qty;
    });
    writeDb("products", products);
  }

  order.status = body.status;
  writeDb("orders", orders);
  sendJSON(res, 200, order);
}

module.exports = {
  sendJSON,
  isAdmin,
  getProducts,
  getProductById,
  updateProductStock,
  createProduct,
  updateProduct,
  deleteProduct,
  checkout,
  getOrders,
  getCustomers,
  getOrderById,
  getMyOrders,
  markPaymentClaimed,
  updateOrderStatus,
};