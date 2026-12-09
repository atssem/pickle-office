#!/usr/bin/env node
/*
 * weneed-monitor 셀프테스트 — 네트워크·Firebase 없이 로직만 점검한다.
 *   node test/selftest.mjs
 * 확인: 추출·해시, 무변화 카운터, 변화 리포트(reportedToGpt:false), dedupeKey 중복 차단,
 *       오류 코드 분류(401/403/429/CAPTCHA/NETWORK), outbox 보관→재전송(멱등), AI 호출 0회
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { Monitor, FileStore, normalizeExtract, ERROR_CODES } from "../weneed-monitor.mjs";

let pass = 0, fail = 0;
const ok = (name, fn) => {
  try { fn(); pass += 1; console.log(`  ✓ ${name}`); }
  catch (e) { fail += 1; console.log(`  ✗ ${name} — ${e.message}`); }
};
async function okAsync(name, fn) {
  try { await fn(); pass += 1; console.log(`  ✓ ${name}`); }
  catch (e) { fail += 1; console.log(`  ✗ ${name} — ${e.message}`); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wm-test-"));
const stateDir = path.join(tmp, "state");
const dataFile = path.join(tmp, "target.txt");
const storeDir = path.join(tmp, "store");
fs.writeFileSync(dataFile, "창가 자리 2 남음");

const base = {
  version: 1,
  firebase: { root: "office", apiKey: "", databaseURL: "" },
  defaults: { timeoutMs: 3000, cooldownMinutes: 60, scheduleMinutes: 5 },
};

/* ── 1. 추출 ─────────────────────────────────────────────── */
console.log("\n[1] 추출·정규화");
ok("text: 공백 정리", () => assert.equal(normalizeExtract("  a\n b   c "), "a b c"));
ok("json: 경로 추출", () => assert.equal(normalizeExtract('{"a":{"b":[{"c":1}]}}', { type: "json", path: "a.b.0.c" }), "1"));
ok("json: pluck", () => assert.equal(normalizeExtract('{"l":[{"v":"x"},{"v":"y"}]}', { type: "json", path: "l", pluck: "v" }), "x,y"));
ok("regex: 캡처", () => assert.equal(normalizeExtract("잔여 3석", { type: "regex", pattern: "잔여 (\\d+)석" }), "3"));
ok("html: 태그 제거", () => assert.equal(normalizeExtract("<b>안녕</b><script>x()</script>하세요", { type: "html" }), "안녕 하세요"));

/* ── 2. 로컬 대상 서버 ───────────────────────────────────── */
const mode = { code: 200, body: "재고 5개" };
const server = http.createServer((req, res) => {
  res.writeHead(mode.code, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(mode.body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const httpTarget = { id: "http-t", name: "로컬 대상", type: "http", url: `http://127.0.0.1:${port}/`, cooldownMinutes: 60 };
const cmdTarget = { id: "cmd-t", name: "파일 대상", type: "command", command: "cat", args: [dataFile], cooldownMinutes: 60 };

const newMonitor = (targets, store = null, dir = stateDir) => new Monitor({
  cfg: { ...base, targets },
  store: store || new FileStore(storeDir),
  auth: null, stateDir: dir, quiet: true,
});

/* ── 3. 무변화 10회 ─────────────────────────────────────── */
console.log("\n[2] 첫 관측 → 무변화 10회 (AI 호출 0회)");
const m1 = newMonitor([httpTarget, cmdTarget]);
const runs = [];
runs.push(await m1.run({ targets: ["http-t"] }));          // 첫 관측 = 변화(첫 관측)
for (let i = 0; i < 10; i += 1) runs.push(await m1.run({ targets: ["http-t"] }));
ok("첫 실행은 첫 관측(changed)", () => assert.equal(runs[0].counts.changed, 1));
ok("10회 모두 무변화", () => assert.equal(runs.slice(1).reduce((n, r) => n + r.counts.unchanged, 0), 10));
ok("AI 호출 0회 고정", () => assert.ok(runs.every((r) => (r.stats?.aiCalls ?? 0) === 0)));
ok("접속 호스트는 대상뿐", () => assert.deepEqual(runs[1].hosts, [`127.0.0.1:${port}`]));
ok("리포트는 첫 관측 1건만", () => {
  const files = fs.readdirSync(path.join(storeDir, "monitorReports"));
  assert.equal(files.length, 1);
  const rep = JSON.parse(fs.readFileSync(path.join(storeDir, "monitorReports", files[0]), "utf8"));
  assert.equal(rep.reportedToGpt, false);
  assert.match(rep.dedupeKey, /^mon:http-t:[0-9a-f]{16}$/);
});

/* ── 4. 변화 감지 → 새 리포트 ───────────────────────────── */
console.log("\n[3] 변화 감지·dedupe");
mode.body = "재고 2개";
const rChange = await m1.run({ targets: ["http-t"] });
ok("변화 1건 감지", () => assert.equal(rChange.counts.changed, 1));
ok("리포트 2건째 저장(reportedToGpt:false)", () => {
  const files = fs.readdirSync(path.join(storeDir, "monitorReports")).sort();
  assert.equal(files.length, 2);
  const last = JSON.parse(fs.readFileSync(path.join(storeDir, "monitorReports", files[1]), "utf8"));
  assert.equal(last.reportedToGpt, false);
});
mode.body = "재고 5개";                                    // 예전 상태로 되돌림 → 같은 해시
const rBack = await m1.run({ targets: ["http-t"] });
ok("같은 해시 재등장은 쿨다운으로 차단(중복 0건)", () => assert.equal(rBack.counts.duplicatesBlocked, 1));
ok("차단된 중복은 리포트를 만들지 않음", () => assert.equal(fs.readdirSync(path.join(storeDir, "monitorReports")).length, 2));

/* ── 5. 오류 분류 (재시도 없음) ─────────────────────────── */
console.log("\n[4] 오류 즉시 중단·원인 기록");
const errs = [
  [401, "로그인이 필요합니다", ERROR_CODES.LOGIN_EXPIRED],
  [403, "Access denied", ERROR_CODES.FORBIDDEN],
  [429, "Too many requests", ERROR_CODES.RATE_LIMITED],
  [200, "Please complete the CAPTCHA", ERROR_CODES.CAPTCHA],
];
for (const [code, body, expectCode] of errs) {
  mode.code = code; mode.body = body;
  const r = await newMonitor([httpTarget], new FileStore(path.join(tmp, `s-${code}`)), path.join(tmp, `st-${code}`)).run({ targets: ["http-t"] });
  ok(`HTTP ${code} → ${expectCode}`, () => {
    assert.equal(r.results[0].result, "error");
    assert.equal(r.results[0].errorCode, expectCode);
    assert.equal(r.counts.errors, 1);
  });
}
mode.code = 200; mode.body = "재고 5개";
const rDown = await newMonitor([{ ...httpTarget, id: "down", url: "http://127.0.0.1:1/" }], new FileStore(path.join(tmp, "s-net")), path.join(tmp, "st-net")).run();
ok("연결 실패 → NETWORK 1회 시도(재시도 없음)", () => {
  assert.equal(rDown.results[0].errorCode, ERROR_CODES.NETWORK);
  assert.equal(rDown.counts.errors, 1);
});
const blockedRun = await (async () => {
  process.env.MONITOR_BLOCK_HOSTS = "127.0.0.1";
  const r = await newMonitor([httpTarget], new FileStore(path.join(tmp, "s-block")), path.join(tmp, "st-block")).run({ targets: ["http-t"] });
  delete process.env.MONITOR_BLOCK_HOSTS;
  return r;
})();
ok("호스트 차단(AI 장애 시뮬레이션) → NETWORK", () => assert.equal(blockedRun.results[0].errorCode, ERROR_CODES.NETWORK));

/* ── 6. outbox: 저장 실패 → 다음 실행에서 재전송, 중복 0 ── */
console.log("\n[5] 네트워크 단절 → 큐 보관 → 재전송(멱등)");
class FlakyStore extends FileStore {
  constructor(dir) { super(dir); this.failNext = 2; }
  async putReport(id, report) {
    if (this.failNext > 0) { this.failNext -= 1; const e = new Error("네트워크 끊김"); e.code = ERROR_CODES.NETWORK; throw e; }
    return super.putReport(id, report);
  }
}
const flakyDir = path.join(tmp, "flaky"), flakyState = path.join(tmp, "flaky-state");
const flaky = new FlakyStore(flakyDir);
const mf = newMonitor([cmdTarget], flaky, flakyState);
const q1 = await mf.run({ targets: ["cmd-t"] });           // 첫 관측인데 putReport 실패 → queued
ok("저장 실패 시 queued 로 보관", () => assert.equal(q1.results[0].result, "queued"));
ok("outbox 파일 1건", () => assert.equal(fs.readdirSync(path.join(flakyState, "outbox")).length, 1));
fs.writeFileSync(dataFile, "창가 자리 1 남음");             // 변화 하나 더
const q2 = await mf.run({ targets: ["cmd-t"] });           // flush 실패 → queued 2건
const q3 = await mf.run({ targets: ["cmd-t"] });           // flush 성공 + 무변화
ok("재연결 후 밀린 리포트 전송", () => assert.equal(q3.flushed.flushed, 1));
ok("재연결 후 변화는 바로 저장", () => assert.equal(q2.results[0].result, "changed"));
ok("outbox 비었음", () => assert.equal(fs.readdirSync(path.join(flakyState, "outbox")).length, 0));
ok("리포트 누락 0·중복 0", () => {
  const files = fs.readdirSync(path.join(flakyDir, "monitorReports"));
  const ids = files.map((f) => f.replace(/\.json$/, ""));
  assert.equal(new Set(ids).size, files.length);
  assert.equal(files.length, 2);
});

/* ── 7. 통계 모양 ───────────────────────────────────────── */
console.log("\n[6] 통계 분리 기록");
const st = JSON.parse(fs.readFileSync(path.join(storeDir, "monitorStats.json"), "utf8"));
ok("총 실행/무변화/변화 분리", () => {
  assert.ok(st.total.runs >= 13);
  assert.equal(st.total.unchanged, 10);
  assert.ok(st.total.changed >= 2);
});
ok("일자별·대상별 기록", () => {
  const day = Object.keys(st.byDay)[0];
  assert.ok(day.startsWith("20"));
  assert.equal(st.byDay[day].aiCalls, 0);
  assert.ok(st.byMonitor["http-t"].runs >= 12);
});
ok("lastRun 에 aiCalls 0", () => assert.equal(st.lastRun.aiCalls, 0));

server.close();
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
