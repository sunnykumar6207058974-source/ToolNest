import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { createApp } from "../app.js";
import { loadConfig } from "../config/env.js";
import { openDatabase } from "../db/connection.js";
import { runMigrations } from "../db/migrate.js";

function dispatchAppRequest(app, method, urlPath, headers = {}, bodyStr = "") {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    Object.assign(socket, {
      remoteAddress: "127.0.0.1",
      encrypted: false,
      destroy() {
        socket.end();
      },
    });

    const normalizedHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined) {
        normalizedHeaders[k.toLowerCase()] = String(v);
      }
    }
    if (!normalizedHeaders.host) {
      normalizedHeaders.host = "127.0.0.1:4000";
    }

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = urlPath;
    req.headers = normalizedHeaders;

    if (bodyStr.length > 0) {
      req.headers["content-length"] = String(Buffer.byteLength(bodyStr));
      req.push(bodyStr);
    }
    req.push(null);

    const res = new http.ServerResponse(req);
    const chunks = [];
    let settled = false;

    res.assignSocket(socket);
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      if (!settled) {
        settled = true;
        const setCookie = res.getHeader("set-cookie");
        const setCookieList = Array.isArray(setCookie)
          ? setCookie.map(String)
          : setCookie
            ? [String(setCookie)]
            : [];
        const rawText = Buffer.concat(chunks).toString("utf8");
        resolve({
          status: res.statusCode,
          setCookie: setCookieList,
          data: (() => {
            try {
              return JSON.parse(rawText);
            } catch {
              return rawText;
            }
          })(),
        });
      }
      return res;
    };

    try {
      app(req, res, (err) => {
        if (err && !settled) {
          settled = true;
          reject(err);
        }
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
}

class TestClient {
  constructor(app) {
    this.app = app;
    this.cookies = new Map();
    this.rawSetCookies = [];
  }

  captureCookies(setCookieList) {
    this.rawSetCookies.push(...setCookieList);
    for (const line of setCookieList) {
      const [pair] = line.split(";");
      const eqIdx = pair.indexOf("=");
      if (eqIdx <= 0) continue;
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      const lower = line.toLowerCase();
      if (!val || lower.includes("max-age=0") || lower.includes("expires=thu, 01 jan 1970")) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  async ensureCsrf() {
    if (!this.cookies.get("toolnest_csrf")) {
      await this.get("/api/auth/csrf");
    }
    return this.cookies.get("toolnest_csrf") || "";
  }

  async request(method, urlPath, { body, headers = {}, skipCsrf = false } = {}) {
    const reqHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      reqHeaders[k.toLowerCase()] = v;
    }
    if (this.cookies.size > 0 && !reqHeaders.cookie) {
      reqHeaders.cookie = this.cookieHeader();
    }

    if (!["GET", "HEAD", "OPTIONS"].includes(method) && !skipCsrf) {
      if (!reqHeaders["x-csrf-token"]) {
        reqHeaders["x-csrf-token"] = await this.ensureCsrf();
        if (this.cookies.size > 0) {
          reqHeaders.cookie = this.cookieHeader();
        }
      }
    }

    const bodyStr =
      body === undefined
        ? ""
        : typeof body === "string"
          ? body
          : JSON.stringify(body);
    if (body !== undefined && !reqHeaders["content-type"]) {
      reqHeaders["content-type"] = "application/json";
    }

    const res = await dispatchAppRequest(
      this.app,
      method,
      urlPath,
      reqHeaders,
      bodyStr
    );
    this.captureCookies(res.setCookie);
    return res;
  }

  get(urlPath, opts) {
    return this.request("GET", urlPath, opts);
  }
  post(urlPath, body, opts) {
    return this.request("POST", urlPath, { ...opts, body });
  }
  patch(urlPath, body, opts) {
    return this.request("PATCH", urlPath, { ...opts, body });
  }
  delete(urlPath, opts) {
    return this.request("DELETE", urlPath, opts);
  }
}

function createTestInstance(dbPath, overrides = {}) {
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_PATH: dbPath,
    SESSION_SECRET: "test-session-secret-0123456789abcdef",
    CSRF_SECRET: "test-csrf-secret-0123456789abcdef01",
    BCRYPT_ROUNDS: "4",
    AUTH_RATE_LIMIT_MAX: "50",
    CORS_ORIGIN: "http://localhost:3000",
    ...overrides,
  });

  const db = openDatabase(config.databasePath);
  runMigrations(db);
  const app = createApp({ db, config });

  let closed = false;
  return {
    app,
    db,
    config,
    close: () => {
      if (!closed) {
        closed = true;
        db.close();
      }
    },
  };
}

test("production config requires strong secrets and rejects missing values", () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: "production",
        SESSION_SECRET: "short",
        CSRF_SECRET: "0123456789abcdef0123456789abcdef",
      }),
    /SESSION_SECRET/
  );
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: "production",
        SESSION_SECRET: "0123456789abcdef0123456789abcdef",
        CSRF_SECRET: "",
      }),
    /CSRF_SECRET/
  );
  const normalized = loadConfig({
    CORS_ORIGIN: "https://app.example.com/, https://www.example.com/",
    TRUST_PROXY: "2",
  });
  assert.deepEqual(normalized.allowedOrigins, [
    "https://app.example.com",
    "https://www.example.com",
  ]);
  assert.equal(normalized.trustProxy, 2);
});

test("health, auth security, CSRF, session persistence, presets CRUD, ownership, history privacy, and disk persistence", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "toolnest-backend-"));
  const dbPath = path.join(tmpDir, "toolnest.sqlite");

  const srv1 = createTestInstance(dbPath);
  try {
    const userA = new TestClient(srv1.app);
    const userB = new TestClient(srv1.app);

    // 1. Health & readiness
    const health = await userA.get("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.status, "ok");

    const ready = await userA.get("/api/ready");
    assert.equal(ready.status, 200);
    assert.equal(ready.data.status, "ready");
    assert.ok(ready.data.migrationsCount >= 1);

    // 2. CSRF & Origin enforcement
    const noCsrf = await userA.post(
      "/api/auth/register",
      { name: "Alice", email: "alice@example.com", password: "password123" },
      { skipCsrf: true }
    );
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.data.error.code, "CSRF_INVALID");

    const badOrigin = await userA.post(
      "/api/auth/register",
      { name: "Alice", email: "alice@example.com", password: "password123" },
      { headers: { Origin: "https://attacker.example" } }
    );
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.data.error.code, "CORS_FORBIDDEN");

    const badReferer = await userA.post(
      "/api/auth/register",
      { name: "Alice", email: "alice@example.com", password: "password123" },
      { headers: { Referer: "https://attacker.example/form" } }
    );
    assert.equal(badReferer.status, 403);
    assert.equal(badReferer.data.error.code, "ORIGIN_FORBIDDEN");

    // 3. Registration hashes password, sets HttpOnly cookie, and hides sensitive fields
    const regA = await userA.post("/api/auth/register", {
      name: "Alice Morgan",
      email: "ALICE@Example.com",
      password: "Password123!",
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.data.user.email, "alice@example.com");
    assert.equal(regA.data.user.planTier, "free");
    assert.equal(regA.data.user.password_hash, undefined);

    const sessionCookieLine = userA.rawSetCookies.find((c) =>
      c.startsWith("toolnest_session=")
    );
    assert.ok(sessionCookieLine);
    assert.match(sessionCookieLine, /HttpOnly/i);
    assert.match(sessionCookieLine, /SameSite=Lax/i);

    const storedUser = srv1.db
      .prepare("SELECT password_hash FROM users WHERE email = ?")
      .get("alice@example.com");
    assert.ok(storedUser.password_hash.startsWith("$2"));
    assert.notEqual(storedUser.password_hash, "Password123!");

    // Duplicate email rejected
    const dupA = await userB.post("/api/auth/register", {
      name: "Fake Alice",
      email: "alice@example.com",
      password: "Password123!",
    });
    assert.equal(dupA.status, 409);
    assert.equal(dupA.data.error.code, "EMAIL_IN_USE");

    // Register User B
    const regB = await userB.post("/api/auth/register", {
      name: "Bob Stone",
      email: "bob@example.com",
      password: "BobPassword123!",
    });
    assert.equal(regB.status, 201);

    // 4. Logout revokes session; invalid password rejected
    const meBeforeLogout = await userB.get("/api/auth/me");
    assert.equal(meBeforeLogout.status, 200);
    assert.equal(meBeforeLogout.data.authenticated, true);

    const savedCookieForB = userB.cookies.get("toolnest_session");
    const logoutB = await userB.post("/api/auth/logout", {});
    assert.equal(logoutB.status, 200);

    // Replaying old cookie fails because session is revoked in SQLite
    const replayB = await dispatchAppRequest(srv1.app, "GET", "/api/presets", {
      cookie: `toolnest_session=${savedCookieForB}`,
    });
    assert.equal(replayB.status, 401);

    const badLogin = await userB.post("/api/auth/login", {
      email: "bob@example.com",
      password: "WrongPassword!",
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await userB.post("/api/auth/login", {
      email: "bob@example.com",
      password: "BobPassword123!",
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.data.user.email, "bob@example.com");

    // 5. Preset CRUD, versioned validation, and cross-user isolation
    const invalidPreset = await userA.post("/api/presets", {
      toolId: "image-compressor",
      name: "Bad Schema",
      schemaVersion: 99,
      settings: {},
    });
    assert.equal(invalidPreset.status, 400);

    const createCompressPreset = await userA.post("/api/presets", {
      toolId: "image-compressor",
      name: "WebP 120 KB",
      schemaVersion: 1,
      settings: {
        mode: "target-size",
        quality: 80,
        targetSizeValue: 120,
        targetSizeUnit: "KB",
        outputFormat: "image/webp",
        maxWidth: 1600,
        maxHeight: null,
      },
    });
    assert.equal(createCompressPreset.status, 201);
    const presetAId = createCompressPreset.data.preset.id;

    const createResizePreset = await userA.post("/api/presets", {
      toolId: "image-resizer",
      name: "IG Square Cream",
      schemaVersion: 1,
      settings: {
        method: "preset",
        width: 1080,
        height: 1080,
        lockAspectRatio: false,
        aspectAnchor: "width",
        fitMode: "cover",
        percentage: null,
        presetId: "instagram-square",
        outputFormat: "image/jpeg",
        jpegBackgroundColor: "#F2ECE0",
        targetSizeBytes: 100 * 1024,
      },
    });
    assert.equal(createResizePreset.status, 201);
    assert.equal(createResizePreset.data.preset.settings.targetSizeBytes, 100 * 1024);
    const resizeReloaded = await userA.get(`/api/presets/${createResizePreset.data.preset.id}`);
    assert.equal(resizeReloaded.data.preset.settings.targetSizeBytes, 100 * 1024);
    const invalidLimit = await userA.patch(`/api/presets/${createResizePreset.data.preset.id}`, {
      settings: { ...createResizePreset.data.preset.settings, targetSizeBytes: 0 },
    });
    assert.equal(invalidLimit.status, 400);

    // User B cannot read, mutate, use, or delete User A's preset
    const bGetA = await userB.get(`/api/presets/${presetAId}`);
    assert.equal(bGetA.status, 403);
    const bPatchA = await userB.patch(`/api/presets/${presetAId}`, {
      name: "Hacked",
    });
    assert.equal(bPatchA.status, 403);
    const bDelA = await userB.delete(`/api/presets/${presetAId}`);
    assert.equal(bDelA.status, 403);

    // User A updates and marks used
    const aPatch = await userA.patch(`/api/presets/${presetAId}`, {
      name: "WebP 150 KB",
      settings: {
        mode: "target-size",
        quality: 80,
        targetSizeValue: 150,
        targetSizeUnit: "KB",
        outputFormat: "image/webp",
        maxWidth: 1600,
        maxHeight: null,
      },
    });
    assert.equal(aPatch.status, 200);
    assert.equal(aPatch.data.preset.name, "WebP 150 KB");

    const aUse = await userA.post(`/api/presets/${presetAId}/use`, {});
    assert.equal(aUse.status, 200);
    assert.equal(aUse.data.preset.useCount, 1);
    assert.ok(aUse.data.preset.lastUsedAt);

    // 6. History metadata privacy allowlist & ownership
    const leakyHistory = await userA.post("/api/history", {
      toolId: "pdf-merger",
      action: "merge-pdf",
      itemCount: 2,
      summary: { filename: "secret-contract.pdf", totalPages: 4 },
    });
    assert.equal(leakyHistory.status, 400);
    assert.equal(leakyHistory.data.error.code, "PRIVACY_VIOLATION");

    const validHistory = await userA.post("/api/history", {
      toolId: "image-compressor",
      action: "compress-image",
      itemCount: 3,
      presetId: presetAId,
      summary: {
        mode: "target-size",
        outputFormat: "image/webp",
        targetLabel: "150 KB",
        totalOriginalBytes: 900000,
        totalOutputBytes: 310000,
        reductionPercent: 65.6,
      },
    });
    assert.equal(validHistory.status, 201);
    const historyAId = validHistory.data.entry.id;

    // User B cannot delete User A's history
    const bDelHist = await userB.delete(`/api/history/${historyAId}`);
    assert.equal(bDelHist.status, 403);

    // Request payload size limit (>64kb rejected)
    const hugeBody = JSON.stringify({ padding: "a".repeat(80 * 1024) });
    const tooLarge = await userA.post("/api/history", hugeBody);
    assert.equal(tooLarge.status, 413);

    const userACookieSnapshot = new Map(userA.cookies);
    srv1.close();

    // 7. Restart fresh backend on same SQLite file to verify persistent storage across restarts
    const srv2 = createTestInstance(dbPath);
    try {
      const restartedClient = new TestClient(srv2.app);
      restartedClient.cookies = userACookieSnapshot;

      const meAfterRestart = await restartedClient.get("/api/auth/me");
      assert.equal(meAfterRestart.status, 200);
      assert.equal(meAfterRestart.data.authenticated, true);
      assert.equal(meAfterRestart.data.user.email, "alice@example.com");

      const presetsAfterRestart = await restartedClient.get("/api/presets");
      assert.equal(presetsAfterRestart.status, 200);
      assert.equal(presetsAfterRestart.data.presets.length, 2);

      const historyAfterRestart = await restartedClient.get("/api/history");
      assert.equal(historyAfterRestart.status, 200);
      assert.equal(historyAfterRestart.data.history.length, 1);
      assert.equal(
        historyAfterRestart.data.history[0].summary.reductionPercent,
        65.6
      );

      // Delete history and preset cleanly
      const delHist = await restartedClient.delete(`/api/history/${historyAId}`);
      assert.equal(delHist.status, 200);
      const delPreset = await restartedClient.delete(`/api/presets/${presetAId}`);
      assert.equal(delPreset.status, 200);
      const getDeletedPreset = await restartedClient.get(
        `/api/presets/${presetAId}`
      );
      assert.equal(getDeletedPreset.status, 404);
    } finally {
      srv2.close();
    }
  } finally {
    srv1.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("enforces authentication rate limiting on rapid failed logins", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "toolnest-ratelimit-"));
  const dbPath = path.join(tmpDir, "rl.sqlite");
  const srv = createTestInstance(dbPath, { AUTH_RATE_LIMIT_MAX: "3" });

  try {
    const client = new TestClient(srv.app);
    for (let i = 0; i < 3; i += 1) {
      const res = await client.post("/api/auth/login", {
        email: "nobody@example.com",
        password: "WrongPassword!",
      });
      assert.equal(res.status, 401);
    }
    const blocked = await client.post("/api/auth/login", {
      email: "nobody@example.com",
      password: "WrongPassword!",
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.error.code, "RATE_LIMITED");
  } finally {
    srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Pro interest persists explicit consent, deduplicates emails, and keeps submissions private", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "toolnest-interest-"));
  const dbPath = path.join(directory, "interest.sqlite");
  const instance = createTestInstance(dbPath);
  const valid = { email: "  TEST@example.com  ", useCase: "shop", feature: "recipes", consent: true };
  try {
    const client = new TestClient(instance.app);
    const missingCsrf = await client.post("/api/pro-interest", valid, { skipCsrf: true });
    assert.equal(missingCsrf.status, 403);
    const missingConsent = await client.post("/api/pro-interest", { ...valid, consent: false });
    assert.equal(missingConsent.status, 400);
    const invalidEmail = await client.post("/api/pro-interest", { ...valid, email: "invalid" });
    assert.equal(invalidEmail.status, 400);
    const invalidFeature = await client.post("/api/pro-interest", { ...valid, feature: "unknown" });
    assert.equal(invalidFeature.status, 400);
    const accepted = await client.post("/api/pro-interest", valid);
    assert.equal(accepted.status, 202);
    const duplicate = await client.post("/api/pro-interest", { ...valid, email: "test@example.com" });
    assert.deepEqual(duplicate.data, accepted.data);
    assert.equal(duplicate.status, 202);
    assert.equal(instance.db.prepare("SELECT COUNT(*) AS count FROM pro_interest").get().count, 1);
    assert.equal((await client.get("/api/pro-interest")).status, 404);
    const limited = await client.post("/api/pro-interest", valid);
    assert.equal(limited.status, 429);
  } finally { instance.close(); }
  const reopened = createTestInstance(dbPath);
  try {
    const record = reopened.db.prepare("SELECT * FROM pro_interest").get();
    assert.equal(record.email, "test@example.com");
    assert.equal(record.consent_version, "pro-early-access-v1");
    assert.equal(record.requested_feature, "recipes");
  } finally { reopened.close(); fs.rmSync(directory, { recursive: true, force: true }); }
});

test('Pro workspace isolation, paid gates, shared recipes, invitations and removal', async()=>{
 const instance=createTestInstance(':memory:');
 try{
  const owner=new TestClient(instance.app), member=new TestClient(instance.app), stranger=new TestClient(instance.app);
  for(const [client,email] of [[owner,'owner@pro.test'],[member,'member@pro.test'],[stranger,'stranger@pro.test']]){
   assert.equal((await client.post('/api/auth/register',{name:'Pro Tester',email,password:'test-password-123'})).status,201);
  }
  const ws=await owner.post('/api/pro/workspaces',{}); assert.equal(ws.status,201);const id=ws.data.id;
  assert.equal((await stranger.get(`/api/pro/${id}/assets`)).status,403);
  assert.equal((await owner.get(`/api/pro/${id}/assets`)).status,402);
  instance.db.prepare("UPDATE pro_billing SET status='active',current_end=? WHERE workspace_id=?").run(Math.floor(Date.now()/1000)+3600,id);
  const settings={version:1,sizes:[{id:'square',label:'Square',width:600,height:600}],fit:'contain',format:'image/png',quality:.85,background:'#FFFFFF',prefix:'',watermark:''};
  assert.equal((await owner.post(`/api/pro/${id}/assets`)).status,400);
  assert.equal((await owner.post(`/api/pro/${id}/invites`)).status,400);
  assert.equal((await member.post('/api/pro/accept')).status,400);
  assert.equal((await stranger.post('/api/billing/razorpay/webhook','plain',{headers:{'content-type':'text/plain'},skipCsrf:true})).status,400);
  const saved=await owner.post(`/api/pro/${id}/assets`,{kind:'recipe',name:'Team recipe',data:settings});assert.equal(saved.status,201);
  const invitation=await owner.post(`/api/pro/${id}/invites`,{email:'member@pro.test'});assert.equal(invitation.status,201);
  assert.equal((await stranger.post('/api/pro/accept',{token:invitation.data.token})).status,403);
  assert.equal((await member.post('/api/pro/accept',{token:invitation.data.token})).status,200);
  assert.equal((await member.post('/api/pro/accept',{token:invitation.data.token})).data.workspaceId,id);
  assert.equal((await member.get(`/api/pro/${id}/assets`)).data.assets[0].name,'Team recipe');
  assert.equal((await member.post(`/api/pro/${id}/assets`,{kind:'recipe',name:'No',data:settings})).status,403);
  assert.equal((await member.post(`/api/pro/${id}/checkout`,{})).status,403);
  const memberId=instance.db.prepare('SELECT id FROM users WHERE email=?').get('member@pro.test').id;
  assert.equal((await owner.delete(`/api/pro/${id}/members/${memberId}`)).status,200);
  assert.equal((await member.post('/api/pro/accept',{token:invitation.data.token})).status,403);
  assert.equal((await member.get(`/api/pro/${id}/assets`)).status,403);
  instance.db.prepare('UPDATE pro_billing SET current_end=1 WHERE workspace_id=?').run(id);
  assert.equal((await owner.get(`/api/pro/${id}/assets`)).status,402);
 }finally{instance.close();}
});

test("verification is account-bound and password reset is private, expiring and single-use", async t => {
  const instance = createTestInstance(":memory:");
  const { db, config } = instance;
  t.after(instance.close);
  const messages = [], tasks = [];
  const app = createApp({ db, config, accountMail: {
    env: { PUBLIC_APP_URL: "https://toolnest.example", RESEND_API_KEY: "stub", INVITE_FROM_EMAIL: "team@example.test" },
    transport: async (_url, req) => { messages.push(JSON.parse(req.body)); return { ok: true }; },
    defer: task => tasks.push(task),
  } });
  const owner = new TestClient(app), other = new TestClient(app), guest = new TestClient(app);
  const email = "original@example.test", password = "Original-password";
  const signup = await owner.post("/api/auth/register", { email, password, name: "Original" });
  assert.equal(signup.status, 201);
  assert.equal(signup.data.user.emailVerified, false);
  await Promise.all(tasks);
  const token = () => messages.at(-1).text.match(/#token=([\w-]+)/)[1];
  const verify = token();
  assert.ok(!JSON.stringify(signup.data).includes(verify));
  assert.notEqual(db.prepare("SELECT token_hash FROM account_links").get().token_hash, verify);
  assert.equal((await guest.post("/api/auth/verify-email", { token: verify })).status, 401);
  await other.post("/api/auth/register", { email: "other@example.test", password, name: "Other" });
  assert.equal((await other.post("/api/auth/verify-email", { token: verify })).status, 400);
  assert.equal((await owner.post("/api/auth/verify-email", { token: verify })).status, 200);
  assert.equal((await owner.post("/api/auth/verify-email", { token: verify })).status, 400);
  assert.equal((await owner.get("/api/auth/me")).data.user.emailVerified, true);
  const forgot = async address => {
    const r = await guest.post("/api/auth/forgot-password", { email: address });
    assert.equal(r.status, 202);
    await Promise.all(tasks);
    return r.data;
  };
  assert.deepEqual(await forgot("absent@example.test"), await forgot(email));
  const expired = token();
  const reset = value => guest.post("/api/auth/reset-password", { token: value, password: "Different-password" });
  await forgot(email);
  assert.equal(messages.length, 3);
  db.prepare("UPDATE account_links SET expires_at=1 WHERE purpose='reset'").run();
  assert.equal((await reset(expired)).status, 400);
  await forgot(email);
  const valid = token();
  assert.notEqual(valid, expired);
  assert.equal((await owner.post("/api/auth/verify-email", { token: valid })).status, 400);
  assert.equal((await reset(valid)).status, 200);
  assert.equal((await reset(valid)).status, 400);
  assert.equal((await owner.get("/api/auth/me")).data.authenticated, false);
  assert.equal((await other.get("/api/auth/me")).data.authenticated, true);
  assert.equal((await guest.post("/api/auth/login", { email, password })).status, 401);
  const login = await guest.post("/api/auth/login", { email, password: "Different-password" });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.emailVerified, true);
});
