const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8080);
const HOST = "0.0.0.0";
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const sessions = new Map();

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({
    admin: null,
    profile: { name: "Sheraa ID", username: "@sheraaid", bio: "Temukan semua link saya di sini.", avatar: "", theme: "dark" },
    links: [],
    clicks: []
  }, null, 2));
}

function readDB() { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
function writeDB(db) { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }
function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}
function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf("="); return [x.slice(0, i), decodeURIComponent(x.slice(i + 1))];
  }));
}
function isAdmin(req) {
  const token = parseCookies(req).sheraa_session;
  return !!token && sessions.has(token);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => { body += chunk; if (body.length > 1e6) reject(new Error("Data terlalu besar")); });
    req.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error("Format JSON tidak valid")); }
    });
    req.on("error", reject);
  });
}
function safeText(value, max = 300) { return String(value ?? "").trim().slice(0, max); }
function publicProfile(db) {
  return { ...db.profile, links: db.links.filter(x => x.active).sort((a,b) => a.order - b.order) };
}
function serveFile(req, res, pathname) {
  let file = pathname === "/" ? "index.html" : pathname.slice(1);
  file = path.normalize(file).replace(/^(\.\.[/\\])+/, "");
  const full = path.join(PUBLIC, file);
  if (!full.startsWith(PUBLIC)) return send(res, 403, { error: "Forbidden" });
  fs.readFile(full, (err, data) => {
    if (err) return send(res, 404, { error: "File tidak ditemukan" });
    const ext = path.extname(full);
    const types = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp" };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = url.pathname;
  try {
    if (req.method === "GET" && p === "/api/public") return send(res, 200, publicProfile(readDB()));
    if (req.method === "GET" && p.startsWith("/go/")) {
      const id = p.slice(4);
      const db = readDB();
      const link = db.links.find(x => x.id === id && x.active);
      if (!link) return send(res, 404, { error: "Link tidak ditemukan" });
      db.clicks.push({ id, at: new Date().toISOString() });
      if (db.clicks.length > 20000) db.clicks = db.clicks.slice(-20000);
      writeDB(db);
      res.writeHead(302, { Location: link.url }); return res.end();
    }
    if (req.method === "GET" && p === "/api/setup-status") return send(res, 200, { needsSetup: !readDB().admin });
    if (req.method === "POST" && p === "/api/setup") {
      const db = readDB();
      if (db.admin) return send(res, 400, { error: "Admin sudah dibuat." });
      const b = await readBody(req);
      const username = safeText(b.username, 40);
      const password = String(b.password || "");
      if (username.length < 3 || password.length < 8) return send(res, 400, { error: "Username minimal 3 karakter dan password minimal 8 karakter." });
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync(password, salt, 64).toString("hex");
      db.admin = { username, salt, hash }; writeDB(db);
      const token = crypto.randomBytes(32).toString("hex"); sessions.set(token, true);
      res.writeHead(200, { "Content-Type":"application/json", "Set-Cookie":`sheraa_session=${token}; HttpOnly; SameSite=Strict; Path=/` });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (req.method === "POST" && p === "/api/login") {
      const db = readDB(), b = await readBody(req);
      if (!db.admin || safeText(b.username, 40) !== db.admin.username) return send(res, 401, { error: "Username atau password salah." });
      const hash = crypto.scryptSync(String(b.password || ""), db.admin.salt, 64).toString("hex");
      if (hash !== db.admin.hash) return send(res, 401, { error: "Username atau password salah." });
      const token = crypto.randomBytes(32).toString("hex"); sessions.set(token, true);
      res.writeHead(200, { "Content-Type":"application/json", "Set-Cookie":`sheraa_session=${token}; HttpOnly; SameSite=Strict; Path=/` });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (req.method === "POST" && p === "/api/logout") {
      const token = parseCookies(req).sheraa_session; if (token) sessions.delete(token);
      res.writeHead(200, { "Content-Type":"application/json", "Set-Cookie":"sheraa_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
      return res.end(JSON.stringify({ ok: true }));
    }
    if (p.startsWith("/api/admin")) {
      if (!isAdmin(req)) return send(res, 401, { error: "Silakan login sebagai admin." });
      const db = readDB();
      if (req.method === "GET" && p === "/api/admin/data") {
        const today = new Date().toISOString().slice(0,10);
        const total = db.clicks.length;
        const todayCount = db.clicks.filter(x => x.at.slice(0,10) === today).length;
        const links = db.links.map(l => ({ ...l, clicks: db.clicks.filter(c => c.id === l.id).length }));
        return send(res, 200, { profile: db.profile, links, stats: { total, today: todayCount } });
      }
      if (req.method === "POST" && p === "/api/admin/profile") {
        const b = await readBody(req);
        db.profile = {
          name: safeText(b.name, 70) || "Sheraa ID",
          username: safeText(b.username, 70),
          bio: safeText(b.bio, 240),
          avatar: safeText(b.avatar, 1000),
          theme: "dark"
        };
        writeDB(db); return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && p === "/api/admin/links") {
        const b = await readBody(req);
        const title = safeText(b.title, 80), target = safeText(b.url, 1000);
        if (!title || !/^https?:\/\//i.test(target)) return send(res, 400, { error: "Isi judul dan URL yang diawali http:// atau https://." });
        const link = { id: crypto.randomBytes(8).toString("hex"), title, url: target, active: true, order: db.links.length };
        db.links.push(link); writeDB(db); return send(res, 200, link);
      }
      if (req.method === "PUT" && p.startsWith("/api/admin/links/")) {
        const id = p.split("/").pop(), b = await readBody(req);
        const link = db.links.find(x => x.id === id);
        if (!link) return send(res, 404, { error: "Link tidak ditemukan." });
        const title = safeText(b.title, 80), target = safeText(b.url, 1000);
        if (!title || !/^https?:\/\//i.test(target)) return send(res, 400, { error: "Judul atau URL tidak valid." });
        link.title = title; link.url = target; link.active = !!b.active;
        writeDB(db); return send(res, 200, { ok: true });
      }
      if (req.method === "DELETE" && p.startsWith("/api/admin/links/")) {
        const id = p.split("/").pop(); db.links = db.links.filter(x => x.id !== id); writeDB(db);
        return send(res, 200, { ok: true });
      }
      if (req.method === "POST" && p === "/api/admin/reorder") {
        const b = await readBody(req);
        (b.ids || []).forEach((id, i) => { const l = db.links.find(x => x.id === id); if (l) l.order = i; });
        writeDB(db); return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: "API tidak ditemukan." });
    }
    if (req.method === "GET") return serveFile(req, res, p);
    return send(res, 405, { error: "Method tidak didukung." });
  } catch (e) { return send(res, 500, { error: e.message || "Terjadi kesalahan." }); }
});

server.listen(PORT, HOST, () => console.log(`Sheraa ID aktif: http://127.0.0.1:${PORT} | Admin: http://127.0.0.1:${PORT}/admin.html`));