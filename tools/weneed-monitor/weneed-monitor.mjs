#!/usr/bin/env node
/*
 * 위닛 독립 모니터 (weneed-monitor) v1.0.0
 * ─────────────────────────────────────────────────────────────
 * 가게 피클(위닛)이 스스로 돌리는 순수 스크립트 모니터.
 *
 * 원칙
 *  1) OpenAI / Gemini / Cloudflare Worker 를 절대 부르지 않는다. (AI 호출 0회)
 *     - 이 파일에는 그 세 서비스의 주소가 하나도 없다. 네트워크는 '감시 대상'과 Firebase RTDB 두 곳뿐이다.
 *  2) 변화가 없으면 Firebase에 무변화 카운터만 +1 한다.
 *  3) 변화가 있으면 reportedToGpt:false 로 Firebase에 먼저 저장한다. GPT는 나중에 정상일 때 가져간다.
 *  4) 같은 변화(dedupeKey = 대상+상태해시)는 쿨다운 안에서 다시 보고하지 않는다.
 *  5) 오류(CAPTCHA/LOGIN_EXPIRED/401/403/429/NETWORK…)는 재시도 없이 즉시 멈추고 원인을 남긴다.
 *  6) Firebase에 못 쓰면 로컬 outbox(.state/outbox)에 보관했다가 다음 실행 때 재전송한다(멱등 id).
 *  7) ID 토큰은 만료 전에 refresh token 으로 자동 갱신하고, 그것도 실패하면 1회 재로그인한다.
 *
 * 사용법
 *   node weneed-monitor.mjs --config monitor.config.json
 *   node weneed-monitor.mjs --config monitor.config.json --once --target wineed-cafe
 *   node weneed-monitor.mjs --selftest            (네트워크 없이 로직 자체 점검)
 *
 * 환경변수
 *   OFFICE_EMAIL / OFFICE_PASSWORD : Firebase 계정 (가게 계정)
 *   MONITOR_STATE_DIR              : 상태·토큰·outbox 보관 폴더 (기본 ./.state)
 *   MONITOR_BLOCK_HOSTS            : 쉼표로 구분한 호스트 차단(장애 시뮬레이션·AI 미의존 증명용)
 *   MONITOR_STORE                  : firebase(기본) | file
 *   MONITOR_FILE_DIR               : store=file 일 때 저장 폴더
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const VERSION = "1.0.0";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const KST = "Asia/Seoul";

/* ── 오류 코드 ─────────────────────────────────────────────── */
export const ERROR_CODES = {
  CAPTCHA: "CAPTCHA",
  LOGIN_EXPIRED: "LOGIN_EXPIRED",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  RATE_LIMITED: "RATE_LIMITED",
  NETWORK: "NETWORK",
  HTTP_ERROR: "HTTP_ERROR",
  PARSE_ERROR: "PARSE_ERROR",
  COMMAND_FAILED: "COMMAND_FAILED",
  CONFIG_ERROR: "CONFIG_ERROR",
  UNKNOWN: "UNKNOWN",
};
const FATAL_AUTH = new Set(["LOGIN_EXPIRED", "UNAUTHORIZED", "FORBIDDEN"]);

const CAPTCHA_MARKERS = [
  "captcha", "recaptcha", "hcaptcha", "자동입력 방지", "자동 입력 방지",
  "로봇이 아닙니다", "로봇이 아닙니다.", "cf-challenge", "just a moment",
  "접속이 일시적으로 제한", "비정상적인 접근",
];
const LOGIN_MARKERS = [
  "로그인이 필요", "로그인 후 이용", "login required", "login_required",
  "session expired", "세션이 만료", "다시 로그인",
];

const UA_DEFAULT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/* ── 작은 도구 ─────────────────────────────────────────────── */
const now = () => Date.now();
const kstDay = (ms = Date.now()) =>
  new Date(ms).toLocaleDateString("sv-SE", { timeZone: KST });
const sha = (s, n = 16) => crypto.createHash("sha256").update(String(s)).digest("hex").slice(0, n);
const clamp = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const rid = () => crypto.randomBytes(4).toString("hex");

let QUIET_LOG = false;
function log(...a) {
  const t = new Date().toISOString().slice(11, 19);
  (QUIET_LOG ? console.error : console.log)(`[${t}]`, ...a);
}

/* ── 설정 ─────────────────────────────────────────────────── */
export function loadConfig(file, { allowMissingFile = false } = {}) {
  const p = path.isAbsolute(file) ? file : path.resolve(process.cwd(), file);
  let raw = {};
  if (fs.existsSync(p)) raw = JSON.parse(fs.readFileSync(p, "utf8"));
  else if (!allowMissingFile) throw Object.assign(new Error(`설정 파일이 없어요: ${p}`), { code: ERROR_CODES.CONFIG_ERROR });
  const env = process.env;
  const office = raw.office || {};
  const cfg = {
    file: p,
    version: raw.version || 1,
    firebase: {
      databaseURL: office.databaseURL || "https://pickle-shared-office-2d0f0-default-rtdb.asia-southeast1.firebasedatabase.app",
      apiKey: office.apiKey || "AIzaSyAPRCuURJX3BsgjAoEH2rBXGlPH-GqZmyE",
      root: office.root || "office",
      email: env.OFFICE_EMAIL || office.email || "",
      password: env.OFFICE_PASSWORD || "",
    },
    defaults: {
      timeoutMs: 15000,
      maxBytes: 400000,
      cooldownMinutes: 360,
      userAgent: UA_DEFAULT,
      scheduleMinutes: 60,
      ...(raw.defaults || {}),
    },
    targets: Array.isArray(raw.targets) ? raw.targets : [],
  };
  if (!cfg.targets.length) throw Object.assign(new Error("targets 가 비어 있어요"), { code: ERROR_CODES.CONFIG_ERROR });
  for (const t of cfg.targets) {
    if (!t.id || !/^[a-zA-Z0-9_-]{2,40}$/.test(t.id)) {
      throw Object.assign(new Error(`target id 가 올바르지 않아요: ${t.id}`), { code: ERROR_CODES.CONFIG_ERROR });
    }
    if (t.type !== "command" && !t.url) {
      throw Object.assign(new Error(`target ${t.id}: url 이 없어요`), { code: ERROR_CODES.CONFIG_ERROR });
    }
  }
  return cfg;
}

/* ── Firebase 인증 (ID 토큰 + 자동 refresh/재로그인) ───────── */
export class Auth {
  constructor(fb, stateDir) {
    this.fb = fb;
    this.file = path.join(stateDir, "auth.json");
    this.cache = null;
    this.hosts = new Set();
    try { this.cache = JSON.parse(fs.readFileSync(this.file, "utf8")); } catch (e) { this.cache = null; }
  }
  _save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.cache), { mode: 0o600 });
    try { fs.chmodSync(this.file, 0o600); } catch (e) {}
  }
  async _post(url, body, form = false) {
    this.hosts.add(new URL(url).host);
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": form ? "application/x-www-form-urlencoded" : "application/json",
        "User-Agent": UA_DEFAULT,
      },
      body: form ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.code = /INVALID_LOGIN|EMAIL_NOT_FOUND|INVALID_PASSWORD/.test(msg)
        ? ERROR_CODES.LOGIN_EXPIRED
        : ERROR_CODES.UNAUTHORIZED;
      err.status = res.status;
      throw err;
    }
    return data;
  }
  async _signIn() {
    const { apiKey, email, password } = this.fb;
    if (!email || !password) {
      throw Object.assign(new Error("OFFICE_EMAIL / OFFICE_PASSWORD 가 없어 새로 로그인할 수 없어요"), { code: ERROR_CODES.LOGIN_EXPIRED });
    }
    const d = await this._post(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
      email, password, returnSecureToken: true,
    });
    this.cache = {
      idToken: d.idToken, refreshToken: d.refreshToken, uid: d.localId, email,
      expiresAt: now() + (Number(d.expiresIn || 3600) - 120) * 1000, refreshedAt: now(),
    };
    this._save();
    log(`로그인 완료 · ${email} (${d.localId})`);
    return this.cache.idToken;
  }
  async _refresh() {
    if (!this.cache?.refreshToken) return this._signIn();
    const d = await this._post(
      `https://securetoken.googleapis.com/v1/token?key=${this.fb.apiKey}`,
      `grant_type=refresh_token&refresh_token=${encodeURIComponent(this.cache.refreshToken)}`,
      true,
    );
    this.cache = {
      ...this.cache,
      idToken: d.id_token, refreshToken: d.refresh_token || this.cache.refreshToken,
      uid: d.user_id || this.cache.uid,
      expiresAt: now() + (Number(d.expires_in || 3600) - 120) * 1000, refreshedAt: now(),
    };
    this._save();
    log("ID 토큰 자동 갱신 완료");
    return this.cache.idToken;
  }
  async token({ force = false } = {}) {
    if (!force && this.cache?.idToken && this.cache.expiresAt > now()) return this.cache.idToken;
    if (this.cache?.refreshToken) {
      try { return await this._refresh(); }
      catch (e) { log("refresh 실패 → 재로그인 시도:", e.message); }
    }
    return this._signIn();
  }
  get uid() { return this.cache?.uid || ""; }
}

/* ── Firebase RTDB REST 저장소 ─────────────────────────────── */
export class FirebaseStore {
  constructor(auth, root, stateDir) {
    this.auth = auth;
    this.root = "/" + String(root || "office").replace(/^\/+|\/+$/g, "");
    this.dir = stateDir;
    this.hosts = new Set();
  }
  url(p) { return `${this.auth.fb.databaseURL}${p}.json`; }
  async req(method, p, body, { etag = false, ifMatch = "", retryAuth = true } = {}) {
    const host = new URL(this.url(p)).host;
    this.hosts.add(host);
    if (blockedHost(host)) {
      const e = new Error(`차단된 호스트: ${host}`);
      e.code = ERROR_CODES.NETWORK;
      throw e;
    }
    const tok = await this.auth.token();
    const headers = { "User-Agent": UA_DEFAULT };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (etag) headers["X-Firebase-ETag"] = "true";
    if (ifMatch) headers["if-match"] = ifMatch;
    const res = await fetch(`${this.url(p)}?auth=${encodeURIComponent(tok)}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401 && retryAuth) {
      await this.auth.token({ force: true });
      return this.req(method, p, body, { etag, ifMatch, retryAuth: false });
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
      const e = new Error(data?.error || `Firebase HTTP ${res.status}`);
      e.status = res.status;
      e.code = res.status === 401 ? ERROR_CODES.LOGIN_EXPIRED
        : res.status === 403 ? ERROR_CODES.FORBIDDEN
        : res.status === 429 ? ERROR_CODES.RATE_LIMITED
        : ERROR_CODES.UNKNOWN;
      throw e;
    }
    if (etag) return { data, etag: res.headers.get("ETag") || "" };
    return { data };
  }
  async getStats() {
    const { data } = await this.req("GET", `${this.root}/monitorStats`);
    return data || {};
  }
  /* 낙관적 동시성(ETag) — 읽고-고치고-쓰기 사이에 다른 기기가 썼으면 다시. 최대 3회(무한 재시도 금지) */
  async updateStats(mutator) {
    for (let i = 0; i < 3; i += 1) {
      const { data, etag } = await this.req("GET", `${this.root}/monitorStats`, undefined, { etag: true });
      const next = mutator(structuredClone(data || {}));
      const res = await fetch(`${this.url(`${this.root}/monitorStats`)}?auth=${encodeURIComponent(await this.auth.token())}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "if-match": etag, "User-Agent": UA_DEFAULT },
        body: JSON.stringify(next),
      });
      if (res.status === 412) continue;                    // 다른 기기가 먼저 씀 → 다시 읽는다
      if (!res.ok) {
        const body = await res.text();
        throw Object.assign(new Error(`monitorStats 저장 실패 HTTP ${res.status} ${body.slice(0, 200)}`), { code: ERROR_CODES.UNKNOWN });
      }
      return next;
    }
    throw Object.assign(new Error("monitorStats 경합이 3회 계속되어 이번 실행은 통계를 남기지 못했어요"), { code: ERROR_CODES.UNKNOWN });
  }
  async putReport(id, report) {
    await this.req("PUT", `${this.root}/monitorReports/${id}`, report);
    return id;
  }
}

/* ── 파일 저장소 (셀프테스트·오프라인 점검용) ─────────────── */
export class FileStore {
  constructor(dir, host) { this.dir = dir; this.hosts = new Set(); fs.mkdirSync(dir, { recursive: true }); }
  _statsFile() { return path.join(this.dir, "monitorStats.json"); }
  async getStats() { try { return JSON.parse(fs.readFileSync(this._statsFile(), "utf8")); } catch (e) { return {}; } }
  async updateStats(fn) {
    const next = fn(await this.getStats());
    fs.writeFileSync(this._statsFile(), JSON.stringify(next, null, 1));
    return next;
  }
  async putReport(id, report) {
    fs.mkdirSync(path.join(this.dir, "monitorReports"), { recursive: true });
    fs.writeFileSync(path.join(this.dir, "monitorReports", `${id}.json`), JSON.stringify(report, null, 1));
    return id;
  }
}

/* ── 호스트 차단(장애 시뮬레이션) ─────────────────────────── */
function blockedHost(host) {
  const list = (process.env.MONITOR_BLOCK_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const h = String(host).split(":")[0];
  return list.some((b) => h === b || h.endsWith(`.${b}`));
}

/* ── 상태 해시·추출 ───────────────────────────────────────── */
export function normalizeExtract(text, extract = { type: "text" }, contentType = "") {
  const type = extract.type || "text";
  if (type === "json") {
    let obj;
    try { obj = JSON.parse(text); } catch (e) {
      throw Object.assign(new Error("JSON 으로 읽지 못했어요"), { code: ERROR_CODES.PARSE_ERROR });
    }
    let cur = obj;
    for (const key of String(extract.path || "").split(".").filter(Boolean)) {
      cur = cur?.[key];
      if (cur === undefined) {
        throw Object.assign(new Error(`JSON 경로 없음: ${extract.path}`), { code: ERROR_CODES.PARSE_ERROR });
      }
    }
    if (Array.isArray(cur) && extract.pluck) cur = cur.map((x) => x?.[extract.pluck]).join(",");
    if (cur && typeof cur === "object") cur = JSON.stringify(cur, Object.keys(cur).sort());
    return clamp(cur, extract.maxChars || 2000);
  }
  if (type === "regex") {
    const m = text.match(new RegExp(extract.pattern, extract.flags || "s"));
    if (!m) throw Object.assign(new Error(`정규식과 맞지 않아요: ${extract.pattern}`), { code: ERROR_CODES.PARSE_ERROR });
    return clamp(m[extract.group ?? 1] ?? m[0], extract.maxChars || 2000);
  }
  if (type === "html") {  // 태그만 걷어 낸 텍스트 (간단한 공개 페이지용)
    return clamp(String(text).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), extract.maxChars || 2000);
  }
  return clamp(text, extract.maxChars || 2000);
}

function detectBlock(text, status) {
  const low = String(text || "").toLowerCase();
  if (CAPTCHA_MARKERS.some((m) => low.includes(m.toLowerCase()))) return { code: ERROR_CODES.CAPTCHA, msg: "CAPTCHA/봇 차단 화면이 감지됐어요" };
  if (LOGIN_MARKERS.some((m) => low.includes(m.toLowerCase()))) return { code: ERROR_CODES.LOGIN_EXPIRED, msg: "로그인 만료/로그인 필요 화면이 감지됐어요" };
  if (status === 401) return { code: ERROR_CODES.LOGIN_EXPIRED, msg: "대상이 401(인증 필요)을 돌려줬어요" };
  if (status === 403) return { code: ERROR_CODES.FORBIDDEN, msg: "대상이 403(접근 거부)을 돌려줬어요" };
  if (status === 429) return { code: ERROR_CODES.RATE_LIMITED, msg: "대상이 429(요청 제한)을 돌려줬어요" };
  if (status >= 400) return { code: ERROR_CODES.HTTP_ERROR, msg: `대상이 HTTP ${status} 를 돌려줬어요` };
  return null;
}

/* ── 대상 하나 읽기 (재시도 없음) ─────────────────────────── */
export async function readTarget(target, cfg, hosts) {
  const t = { ...cfg.defaults, ...target };
  const startedAt = now();
  try {
    if (t.type === "command") {
      const out = await new Promise((resolve, reject) => {
        execFile(t.command, t.args || [], { timeout: t.timeoutMs, maxBuffer: t.maxBytes, cwd: t.cwd || process.cwd() },
          (err, stdout, stderr) => {
            if (err) {
              const e = new Error(`명령 실패: ${err.message}${stderr ? ` · ${String(stderr).slice(0, 200)}` : ""}`);
              e.code = err.killed ? ERROR_CODES.NETWORK : ERROR_CODES.COMMAND_FAILED;
              return reject(e);
            }
            resolve(stdout);
          });
      });
      if (t.expectStatus) { /* command targets don't have HTTP status */ }
      const blocked = detectBlock(out, 200);
      if (blocked) throw Object.assign(new Error(blocked.msg), { code: blocked.code });
      return { value: normalizeExtract(out, t.extract, "text"), status: 0, ms: now() - startedAt };
    }

    const host = new URL(t.url).host;
    hosts.add(host);
    if (blockedHost(host)) throw Object.assign(new Error(`차단된 호스트: ${host}`), { code: ERROR_CODES.NETWORK });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), t.timeoutMs);
    let res, text = "";
    try {
      res = await fetch(t.url, {
        method: t.method || "GET",
        headers: { "User-Agent": t.userAgent, ...(t.headers || {}) },
        body: t.body,
        redirect: t.redirect || "follow",
        signal: ctrl.signal,
      });
      text = (await res.text()).slice(0, t.maxBytes);
    } finally { clearTimeout(timer); }

    const blocked = detectBlock(text, res.status);
    if (blocked) throw Object.assign(new Error(blocked.msg), { code: blocked.code, status: res.status });
    return {
      value: normalizeExtract(text, t.extract, res.headers.get("content-type") || ""),
      status: res.status, ms: now() - startedAt,
    };
  } catch (e) {
    const err = e?.name === "AbortError"
      ? Object.assign(new Error(`대상 응답이 ${t.timeoutMs}ms 안에 오지 않았어요`), { code: ERROR_CODES.NETWORK })
      : e;
    if (!err.code) {
      err.code = /ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|fetch failed/i.test(String(err.message))
        ? ERROR_CODES.NETWORK : ERROR_CODES.UNKNOWN;
    }
    throw err;
  }
}

/* ── 통계 모양 ─────────────────────────────────────────────── */
const zeroCounts = () => ({ runs: 0, unchanged: 0, changed: 0, errors: 0, duplicatesBlocked: 0, queued: 0, flushed: 0 });

export function bumpStats(stats, run, targetId, key, n = 1) {
  stats.total = stats.total || zeroCounts();
  stats.byDay = stats.byDay || {};
  stats.byMonitor = stats.byMonitor || {};
  const day = stats.byDay[run.day] = stats.byDay[run.day] || zeroCounts();
  const mon = stats.byMonitor[targetId] = stats.byMonitor[targetId] || zeroCounts();
  for (const box of [stats.total, day, mon]) box[key] = (box[key] || 0) + n;
  return stats;
}

/* ── 본체 ─────────────────────────────────────────────────── */
export class Monitor {
  constructor({ cfg, store, auth, stateDir, quiet = false }) {
    this.cfg = cfg;
    this.store = store;
    this.auth = auth;
    this.stateDir = stateDir;
    this.quiet = quiet;
    this.hosts = new Set();
    this.outboxDir = path.join(stateDir, "outbox");
    this.stateFile = path.join(stateDir, "state.json");
    fs.mkdirSync(this.outboxDir, { recursive: true });
    this.state = this._loadState();
  }
  _loadState() {
    try { return JSON.parse(fs.readFileSync(this.stateFile, "utf8")); }
    catch (e) { return { version: 1, targets: {} }; }
  }
  _saveState() {
    fs.mkdirSync(this.stateDir, { recursive: true });
    fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 1));
  }

  /* 밀린 outbox 재전송 — 멱등 id라 같은 리포트는 두 번 만들어지지 않는다 */
  async flushOutbox() {
    const files = fs.readdirSync(this.outboxDir).filter((f) => f.endsWith(".json")).sort();
    const result = { attempted: files.length, flushed: 0, failed: 0 };
    for (const f of files) {
      const full = path.join(this.outboxDir, f);
      let item;
      try { item = JSON.parse(fs.readFileSync(full, "utf8")); } catch (e) { fs.unlinkSync(full); continue; }
      try {
        await this.store.putReport(item.id, item.report);
        fs.unlinkSync(full);
        result.flushed += 1;
      } catch (e) {
        result.failed += 1;
        if (!this.quiet) log(`outbox 재전송 실패(${f}): ${e.message} — 다음 실행에서 다시`);
        break;                                   // 네트워크가 죽었으면 나머지도 실패한다. 반복하지 않는다.
      }
    }
    return result;
  }

  async run({ targets } = {}) {
    const runId = `${kstDay()}-${rid()}`;
    const day = kstDay();
    const startedAt = now();
    const out = { version: VERSION, runId, day, startedAt, uid: this.auth?.uid || "", results: [], counts: { unchanged: 0, changed: 0, errors: 0, duplicatesBlocked: 0, queued: 0 }, flushed: null };

    /* 1) 밀린 것 먼저 */
    try {
      out.flushed = await this.flushOutbox();
    } catch (e) {
      if (!this.quiet) log("outbox 처리 실패:", e.message);
      out.flushed = { attempted: 0, flushed: 0, failed: 1, error: e.message };
    }

    const list = (targets && targets.length)
      ? this.cfg.targets.filter((t) => targets.includes(t.id))
      : this.cfg.targets;

    for (const target of list) {
      const t = { ...this.cfg.defaults, ...target };
      const r = { id: t.id, name: t.name || t.id, at: now() };
      let value = null;
      try {
        const read = await readTarget(t, this.cfg, this.hosts);
        value = read.value;
        r.ms = read.ms;
        r.status = read.status;
      } catch (e) {
        /* 오류 — 즉시 중단(재시도 없음) 하고 원인 기록 */
        const errorCode = e.code || ERROR_CODES.UNKNOWN;
        const errorMessage = clamp(e.message, 300);
        r.result = "error";
        r.errorCode = errorCode;
        r.errorMessage = errorMessage;
        out.counts.errors += 1;
        this.state.targets[t.id] = { ...(this.state.targets[t.id] || {}), lastErrorAt: r.at, lastErrorCode: errorCode };
        await this._recordError(target, t, { errorCode, errorMessage, at: r.at, runId, day });
        out.results.push(r);
        if (FATAL_AUTH.has(errorCode) && !/대상이/.test(errorMessage)) {
          out.aborted = true;
          out.abortReason = `${errorCode}: ${errorMessage}`;
          if (!this.quiet) log(`치명적 인증 오류 → 이번 실행 중단 (${errorCode})`);
          break;
        }
        continue;
      }

      const hash = sha(value, 16);
      const prev = this.state.targets[t.id] || {};
      const prevHash = prev.hash || "";
      const dedupeKey = `mon:${t.id}:${hash}`;

      if (prevHash && prevHash === hash) {
        r.result = "unchanged";
        r.hash = hash;
        out.counts.unchanged += 1;
        this.state.targets[t.id] = { ...prev, hash, lastRunAt: r.at, lastValue: clamp(value, 400), lastResult: "unchanged" };
      } else {
        /* Firebase가 잠시 안 될 때는 로컬 dedupe 기록만으로 판단하고 계속 진행한다 */
        let stats = {};
        try { stats = await this.store.getStats(); } catch (e) { stats = { dedupe: this.state.dedupe || {} }; }
        const last = stats.dedupe?.[dedupeKey] || 0;
        const cooldownMs = Math.max(1, t.cooldownMinutes) * 60e3;
        const suppressed = last && (r.at - last) < cooldownMs;
        if (suppressed) {
          r.result = "duplicate";
          r.hash = hash;
          r.dedupeKey = dedupeKey;
          out.counts.duplicatesBlocked += 1;
          this.state.targets[t.id] = { ...prev, hash, lastRunAt: r.at, lastValue: clamp(value, 400), lastResult: "duplicate", lastDuplicateAt: r.at };
        } else {
          const report = {
            monitorId: t.id,
            target: t.name || t.id,
            title: clamp(`${t.name || t.id} 변화 감지`, 120),
            summary: clamp(`${t.name || t.id}: ${prevHash ? shortHash(prevHash) : "첫 관측"} → ${shortHash(hash)} · ${clamp(value, 200)}`, 600),
            stateHash: hash,
            prevHash: prevHash || null,
            dedupeKey,
            status: "new",
            reportedToGpt: false,
            detectedAt: r.at,
            at: r.at,
            source: "wineed-monitor",
            monitorVersion: VERSION,
            reportedByUid: this.auth?.uid || "",
            runId,
            url: t.url ? safeUrl(t.url) : `${t.command || ""} ${(t.args || []).join(" ")}`.trim(),
            firstSeen: !prevHash,
          };
          const id = `${t.id}-${hash}-${r.at}`;
          try {
            await this.store.putReport(id, report);
            r.result = "changed";
            r.reportId = id;
            r.dedupeKey = dedupeKey;
            out.counts.changed += 1;
            this.state.targets[t.id] = { ...prev, hash, lastRunAt: r.at, lastValue: clamp(value, 400), lastResult: "changed", lastReportId: id, lastDedupeKey: dedupeKey };
            this.state.dedupe = { ...(this.state.dedupe || {}), [dedupeKey]: r.at };
          } catch (e) {
            /* Firebase에 못 쓰면 로컬에 보관 → 다음 실행 때 멱등 재전송 */
            const file = path.join(this.outboxDir, `${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`);
            fs.writeFileSync(file, JSON.stringify({ id, report, queuedAt: r.at, error: clamp(e.message, 200) }));
            r.result = "queued";
            r.reportId = id;
            r.queueError = clamp(e.message, 200);
            out.counts.queued += 1;
            this.state.targets[t.id] = { ...prev, hash, lastRunAt: r.at, lastValue: clamp(value, 400), lastResult: "queued", lastReportId: id };
          }
        }
      }
      this._saveState();
      out.results.push(r);
    }

    /* 2) 통계 한 번에 반영 (ETag 낙관적 동시성) */
    try {
      const patch = {
        version: 2,
        updatedAt: now(),
        aiCalls: 0,
        runner: { source: "wineed-monitor", version: VERSION, uid: this.auth?.uid || "", host: process.env.HOSTNAME || "" },
      };
      const stats = await this.store.updateStats((s) => {
        s.version = 2;
        s.updatedAt = now();
        s.total = s.total || zeroCounts();
        s.byDay = s.byDay || {};
        s.byMonitor = s.byMonitor || {};
        s.dedupe = s.dedupe || {};
        const dayBox = (s.byDay[day] = s.byDay[day] || zeroCounts());
        for (const box of [s.total, dayBox]) {
          box.runs += 1;
          box.unchanged += out.counts.unchanged;
          box.changed += out.counts.changed;
          box.errors += out.counts.errors;
          box.duplicatesBlocked += out.counts.duplicatesBlocked;
          box.queued += out.counts.queued;
          box.flushed += out.flushed?.flushed || 0;
          box.aiCalls = 0;
        }
        for (const r of out.results) {
          const m = (s.byMonitor[r.id] = s.byMonitor[r.id] || zeroCounts());
          m.lastRunAt = r.at;
          m.runs += 1;
          if (r.result === "unchanged") m.unchanged += 1;
          if (r.result === "changed") m.changed += 1;
          if (r.result === "duplicate") m.duplicatesBlocked += 1;
          if (r.result === "queued") { m.changed += 1; m.queued += 1; }
          if (r.result === "error") { m.errors += 1; m.lastErrorCode = r.errorCode; m.lastErrorAt = r.at; }
          m.aiCalls = 0;
        }
        if (out.counts.changed || out.counts.duplicatesBlocked) {
          for (const r of out.results) if (r.dedupeKey) s.dedupe[r.dedupeKey] = r.at;
        }
        /* dedupe 기록은 30일만 남긴다 */
        const cutoff = now() - 30 * 864e5;
        for (const [k, v] of Object.entries(s.dedupe)) if ((v || 0) < cutoff) delete s.dedupe[k];
        s.lastRun = {
          at: startedAt, runId, day, uid: this.auth?.uid || "",
          targets: out.results.length, ...out.counts,
          aiCalls: 0, durationMs: now() - startedAt,
          aborted: !!out.aborted, abortReason: out.abortReason || "",
        };
        const err = out.results.find((r) => r.result === "error");
        if (err) s.lastError = { at: err.at, errorCode: err.errorCode, errorMessage: err.errorMessage, monitorId: err.id, runId };
        s.runner = patch.runner;
        return s;
      });
      out.stats = { runs: stats.total.runs, unchanged: stats.total.unchanged, changed: stats.total.changed, errors: stats.total.errors, aiCalls: 0 };
    } catch (e) {
      out.statsError = clamp(e.message, 300);
      if (!this.quiet) log("통계 기록 실패:", e.message);
    }

    out.hosts = [...new Set([...this.hosts, ...(this.store.hosts || [])])].sort();
    out.finishedAt = now();
    out.durationMs = out.finishedAt - startedAt;
    return out;
  }

  async _recordError(target, t, info) {
    /* 통계와 별도로 '오류 리포트'도 남긴다 (dedupeKey 로 같은 오류 반복을 막는다) */
    const dedupeKey = `mon:${t.id}:err:${info.errorCode}`;
    let stats = {};
    try { stats = await this.store.getStats(); } catch (e) {}
    const last = stats.dedupe?.[dedupeKey] || 0;
    const cooldownMs = Math.max(1, t.cooldownMinutes) * 60e3;
    if (last && info.at - last < cooldownMs) return;
    const id = `${t.id}-err-${info.errorCode}-${info.at}`;
    const report = {
      monitorId: t.id,
      target: t.name || t.id,
      title: clamp(`${t.name || t.id} 확인 실패 (${info.errorCode})`, 120),
      summary: clamp(`${t.name || t.id}: ${info.errorCode} · ${info.errorMessage}`, 600),
      errorCode: info.errorCode,
      errorMessage: info.errorMessage,
      status: "error",
      reportedToGpt: false,
      detectedAt: info.at,
      at: info.at,
      source: "wineed-monitor",
      monitorVersion: VERSION,
      reportedByUid: this.auth?.uid || "",
      runId: info.runId,
      dedupeKey,
      url: t.url ? safeUrl(t.url) : `${t.command || ""}`,
    };
    try {
      await this.store.putReport(id, report);
      await this.store.updateStats((s) => {
        s.dedupe = s.dedupe || {};
        s.dedupe[dedupeKey] = info.at;
        return s;
      });
    } catch (e) {
      /* 오류 기록마저 실패하면 조용히 넘어가지 않고 stdout 에 남긴다 */
      if (!this.quiet) log(`오류 리포트 저장 실패(${id}): ${e.message}`);
    }
  }
}

const shortHash = (h) => String(h || "").slice(0, 6);
function safeUrl(u) {
  try { const x = new URL(u); return `${x.origin}${x.pathname}`.slice(0, 300); } catch (e) { return String(u).slice(0, 300); }
}

/* ── CLI ───────────────────────────────────────────────────── */
function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const s = argv[i];
    if (s === "--once") a.once = true;
    else if (s === "--json") a.json = true;
    else if (s === "--quiet") a.quiet = true;
    else if (s === "--selftest") a.selftest = true;
    else if (s === "--config") a.config = argv[++i];
    else if (s === "--target") (a.targets = a.targets || []).push(argv[++i]);
    else if (s === "--state-dir") a.stateDir = argv[++i];
    else if (s === "--store") a.store = argv[++i];
    else if (s === "--file-dir") a.fileDir = argv[++i];
    else a._.push(s);
  }
  return a;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  QUIET_LOG = !!(args.json || args.quiet);
  const stateDir = path.resolve(args.stateDir || process.env.MONITOR_STATE_DIR || path.join(HERE, ".state"));
  const cfg = loadConfig(args.config || process.env.MONITOR_CONFIG || path.join(HERE, "monitor.config.json"));
  const storeKind = args.store || process.env.MONITOR_STORE || "firebase";
  let auth = null;
  let store;
  if (storeKind === "file") {
    store = new FileStore(path.resolve(args.fileDir || process.env.MONITOR_FILE_DIR || path.join(stateDir, "file-store")));
  } else {
    auth = new Auth(cfg.firebase, stateDir);
    await auth.token();                      // 여기서 실패하면(로그인 만료 등) 아래에서 원인을 남기고 끝낸다
    store = new FirebaseStore(auth, cfg.firebase.root, stateDir);
  }
  const m = new Monitor({ cfg, store, auth, stateDir, quiet: args.json || args.quiet });
  const res = await m.run({ targets: args.targets });
  if (args.json) console.log(JSON.stringify(res, null, 1));
  else {
    log(`실행 ${res.runId} · 무변화 ${res.counts.unchanged} · 변화 ${res.counts.changed} · 오류 ${res.counts.errors} · 중복차단 ${res.counts.duplicatesBlocked} · AI호출 0`);
    log(`접속한 호스트: ${res.hosts.join(", ") || "없음"}`);
    for (const r of res.results) log(` - ${r.id}: ${r.result}${r.errorCode ? ` (${r.errorCode}: ${r.errorMessage})` : ""}`);
  }
  /* 다음 스케줄이 있으면 알려 준다 (cron/loop 는 check.sh 또는 OS 스케줄러가 담당) */
  const next = Math.min(...cfg.targets.map((t) => Number(t.scheduleMinutes || cfg.defaults.scheduleMinutes)));
  if (!args.json) log(`권장 다음 실행: ${next}분 뒤 (대상별 scheduleMinutes)`);
  process.exitCode = (res.counts.errors && !res.results.some((r) => r.result !== "error")) ? 2 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    console.error(JSON.stringify({ ok: false, errorCode: e.code || "UNKNOWN", errorMessage: e.message }));
    process.exit(1);
  });
}
