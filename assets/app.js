// 합동 비서실 · 메인 피클 & 가게 피클
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase, ref, onValue, set, update, remove, get, push
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig, OFFICE_ROOT, DEFAULT_PIN } from "./firebase-config.js";

/* ===================== 기본 정의 ===================== */
const ROLES = {
  main: { label: "메인 피클", sub: "엣셈의 개인 비서", tint: "rgba(111,163,200,.22)" },
  shop: { label: "가게 피클", sub: "가게 서브폰 비서", tint: "rgba(217,148,91,.22)" },
};
const STATES = ["대기중", "작업중", "자리비움"];
const COLS = [
  { id: "todo", name: "대기", color: "var(--todo)" },
  { id: "doing", name: "진행 중", color: "var(--doing)" },
  { id: "done", name: "완료", color: "#B9C4A0" },
];
const OWNERS = { main: "메인", shop: "가게", both: "공동" };
const NEXT_COL = { todo: "doing", doing: "done", done: "todo" };
const PREV_COL = { todo: "done", doing: "todo", done: "doing" };

const $ = (id) => document.getElementById(id);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

const state = {
  role: ROLES[localStorage.getItem("office.role")] ? localStorage.getItem("office.role") : "main",
  connected: false,
  authOk: false,
  pinHash: null,
  defaultHash: null,
  unlocked: false,
  seeded: false,
  status: {},
  tasks: {},
  memos: {},
  editing: { main: false, shop: false },
};

/* ===================== 작은 도구들 ===================== */
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 1800);
}
function timeLabel(at) {
  if (!at) return "";
  const diff = Date.now() - at;
  if (diff < 60e3) return "방금 전";
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)}분 전`;
  const d = new Date(at);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return sameDay ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

/* 피클 아바타 (메인 = 파란 스카프, 가게 = 주황 앞치마) */
function avatar(kind, cls = "") {
  const body = kind === "shop" ? "#9FC4A8" : "#A9C982";
  const bodyD = kind === "shop" ? "#74A07F" : "#84A95C";
  const acc = kind === "shop" ? "#E4A85F" : "#7BA7C9";
  const accD = kind === "shop" ? "#C98B44" : "#6C97B8";
  return `<svg class="avatar ${cls}" viewBox="0 0 60 68" aria-hidden="true">
    <defs><linearGradient id="g-${kind}-${cls}" x1="0" y1="0" x2=".3" y2="1">
      <stop offset="0" stop-color="${body}"/><stop offset="1" stop-color="${bodyD}"/>
    </linearGradient></defs>
    <ellipse cx="30" cy="63" rx="16" ry="4" fill="#8E6B44" opacity=".16"/>
    <rect x="12" y="4" width="36" height="60" rx="18" fill="url(#g-${kind}-${cls})"/>
    <circle cx="19" cy="20" r="2.4" fill="#5E7F3F" opacity=".35"/>
    <circle cx="41" cy="26" r="2" fill="#5E7F3F" opacity=".32"/>
    <circle cx="20" cy="40" r="2" fill="#5E7F3F" opacity=".28"/>
    <circle cx="40" cy="44" r="2.2" fill="#5E7F3F" opacity=".3"/>
    <ellipse cx="24" cy="30" rx="3" ry="3.8" fill="#3C3327"/>
    <ellipse cx="36" cy="30" rx="3" ry="3.8" fill="#3C3327"/>
    <circle cx="25" cy="28.6" r="1.1" fill="#FFF9EC"/>
    <circle cx="37" cy="28.6" r="1.1" fill="#FFF9EC"/>
    <path d="M26 38 q4 3.2 8 0" stroke="#3C3327" stroke-width="1.9" fill="none" stroke-linecap="round"/>
    <ellipse cx="18" cy="36" rx="2.6" ry="1.7" fill="#E8A99A" opacity=".45"/>
    <ellipse cx="42" cy="36" rx="2.6" ry="1.7" fill="#E8A99A" opacity=".45"/>
    ${kind === "shop"
      ? `<path d="M17 48 h26 v8 a13 13 0 0 1 -26 0 z" fill="${acc}" opacity=".92"/><circle cx="30" cy="51" r="1.5" fill="${accD}"/>`
      : `<rect x="11" y="45" width="38" height="7" rx="3.5" fill="${acc}"/><rect x="39" y="49" width="8" height="11" rx="3" fill="${accD}"/>`}
  </svg>`;
}

/* ===================== Firebase 초기화 ===================== */
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const O = OFFICE_ROOT;

onValue(ref(db, ".info/connected"), (snap) => {
  state.connected = snap.val() === true;
  renderConn();
});

onAuthStateChanged(auth, (user) => {
  state.authOk = !!user;
  renderConn();
  if (user) startListening();
});

(async () => {
  state.defaultHash = await sha256(DEFAULT_PIN);
  try {
    await signInAnonymously(auth);
  } catch (e) {
    setLockMsg("연결에 실패했어요: " + (e?.code || e?.message || "알 수 없는 오류"));
    renderConn();
  }
})();

/* ===================== 실시간 구독 ===================== */
let listening = false;
function startListening() {
  if (listening) return;
  listening = true;

  onValue(ref(db, `${O}/config`), (snap) => {
    const cfg = snap.val();
    if (!cfg || !cfg.pinHash) {
      if (!state.seeded) seedOffice();
      return;
    }
    applyPinHash(cfg.pinHash);
  });

  onValue(ref(db, `${O}/status`), (snap) => {
    state.status = snap.val() || {};
    renderStatus();
    renderSummary();
  });

  onValue(ref(db, `${O}/tasks`), (snap) => {
    state.tasks = snap.val() || {};
    renderBoard();
    renderSummary();
  });

  onValue(ref(db, `${O}/memos`), (snap) => {
    state.memos = snap.val() || {};
    renderMemos();
    renderSummary();
  });
}

async function seedOffice() {
  state.seeded = true;
  const now = Date.now();
  try {
    const cfg = await get(ref(db, `${O}/config`));
    if (cfg.exists()) return;
    await set(ref(db, `${O}/config`), {
      pinHash: await sha256(DEFAULT_PIN),
      createdAt: now,
      note: "입장 코드는 화면 설정에서 바꿀 수 있습니다.",
    });
    await set(ref(db, `${O}/status`), {
      main: { state: "대기중", message: "가게 피클, 여기서 같이 일해요.", at: now },
      shop: { state: "대기중", message: "잘 부탁해요!", at: now },
    });
    await set(ref(db, `${O}/tasks`), {
      seed1: { title: "오피스 사용법 익히기", owner: "both", col: "todo", note: "", at: now },
      seed2: { title: "주말 재고 확인", owner: "both", col: "todo", note: "", at: now + 1 },
    });
    await set(ref(db, `${O}/memos`), {
      seed1: {
        text: "여기서 업무랑 전달사항을 같이 보자. 필요한 건 메모로 남겨 줘.",
        author: "main", at: now, done: false,
      },
    });
  } catch (e) {
    console.warn("seed failed", e);
    setLockMsg("초기 설정에 실패했어요: " + (e?.code || e?.message || ""));
  }
}

/* ===================== 잠금 화면 ===================== */
function setLockMsg(msg) { $("lockMsg").textContent = msg || ""; }

function applyPinHash(hash) {
  const changed = state.pinHash !== hash;
  state.pinHash = hash;
  $("lockHint").hidden = hash !== state.defaultHash;
  if (state.unlocked) return;
  if (hasUnlock(hash)) unlock(true);
  else if (changed) renderPinDots();
}

const UNLOCK_KEY = "office.unlock";
function saveUnlock(hash) {
  try { localStorage.setItem(UNLOCK_KEY, JSON.stringify({ h: hash, t: Date.now() })); } catch (e) {}
}
function hasUnlock(hash) {
  try {
    const v = JSON.parse(localStorage.getItem(UNLOCK_KEY) || "{}");
    return !!hash && v.h === hash && Date.now() - v.t < 30 * 864e5;
  } catch (e) { return false; }
}

let buf = "";
function renderPinDots() {
  const dots = $("pinDots").querySelectorAll("i");
  dots.forEach((d, i) => d.classList.toggle("on", i < buf.length));
}
function pressKey(k) {
  if (k === "del") buf = buf.slice(0, -1);
  else if (k === "ok") return tryUnlock();
  else if (/^\d$/.test(k) && buf.length < 4) buf += k;
  renderPinDots();
  if (buf.length === 4) tryUnlock();
}
async function tryUnlock() {
  const hash = await sha256(buf);
  if (state.pinHash && hash === state.pinHash) {
    saveUnlock(hash);
    unlock();
  } else {
    $("lockMsg").textContent = "코드가 맞지 않아요. 다시 입력해 주세요.";
    $("pinDots").classList.add("shake");
    setTimeout(() => $("pinDots").classList.remove("shake"), 420);
    buf = "";
    renderPinDots();
  }
}
function unlock(silent) {
  state.unlocked = true;
  buf = "";
  renderPinDots();
  $("lock").hidden = true;
  $("app").hidden = false;
  if (!silent) toast("어서 와요, " + ROLES[state.role].label);
  renderAll();
}

$("keypad").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-key]");
  if (b) pressKey(b.dataset.key);
});
document.addEventListener("keydown", (e) => {
  if (!$("lock").hidden) {
    if (/^\d$/.test(e.key)) pressKey(e.key);
    else if (e.key === "Backspace") pressKey("del");
    else if (e.key === "Enter") pressKey("ok");
    return;
  }
  if (!$("settingsModal").hidden && e.key === "Escape") closeSettings();
});

/* ===================== 렌더: 연결 / 역할 ===================== */
function renderConn() {
  const c = $("conn");
  c.classList.toggle("on", state.connected);
  c.classList.toggle("off", !state.connected);
  c.textContent = state.connected ? "실시간 연결됨" : (state.authOk ? "연결 재시도 중" : "연결 중…");
  $("kvState").textContent = state.connected ? "실시간 연결됨" : "오프라인";
}
function renderRole() {
  $("roleName").textContent = ROLES[state.role].label;
  const from = $("memoFrom");
  if (from) from.textContent = "보내는 사람 · " + ROLES[state.role].label;
  document.querySelectorAll("#roleSeg button").forEach((b) => {
    b.classList.toggle("on", b.dataset.role === state.role);
  });
}

/* ===================== 렌더: 현황 카드 ===================== */
function renderStatus(force = false) {
  if (!force && (state.editing.main || state.editing.shop)) return; // 입력 중에는 새 데이터로 덮어쓰지 않음
  const grid = $("statusGrid");
  grid.innerHTML = "";
  for (const kind of ["main", "shop"]) grid.appendChild(statusCard(kind));
}

function statusCard(kind) {
  const info = ROLES[kind];
  const d = state.status[kind] || { state: "대기중", message: "", at: 0 };
  const st = STATES.includes(d.state) ? d.state : "대기중";
  const wrap = document.createElement("div");
  wrap.className = "status-card";
  wrap.style.setProperty("--tint", info.tint);

  if (state.editing[kind]) {
    wrap.innerHTML = `
      <div class="status-head">
        ${avatar(kind)}
        <div>
          <div class="status-name">${info.label}</div>
          <div class="status-who">${info.sub}</div>
        </div>
      </div>
      <div style="display:grid;gap:8px;margin-top:12px">
        <select class="field" data-edit="state">
          ${STATES.map((s) => `<option ${s === st ? "selected" : ""}>${s}</option>`).join("")}
        </select>
        <input class="field" data-edit="message" maxlength="120"
          placeholder="한 줄 상태 메시지" value="${esc(d.message || "")}">
        <div style="display:flex;gap:6px;justify-content:flex-end">
          <button class="btn tiny ghost" data-act="cancel">취소</button>
          <button class="btn tiny primary" data-act="save">저장</button>
        </div>
      </div>`;
    wrap.querySelector('[data-act="cancel"]').onclick = () => { state.editing[kind] = false; renderStatus(true); };
    wrap.querySelector('[data-act="save"]').onclick = async () => {
      const stEl = wrap.querySelector('[data-edit="state"]');
      const msgEl = wrap.querySelector('[data-edit="message"]');
      const btn = wrap.querySelector('[data-act="save"]');
      btn.disabled = true;
      try {
        await update(ref(db, `${O}/status/${kind}`), {
          state: stEl.value, message: msgEl.value.trim().slice(0, 120), at: Date.now(),
        });
        state.editing[kind] = false;
        renderStatus(true);
        toast("상태를 바꿨어요");
      } catch (e) {
        toast("저장 실패: " + (e?.code || e?.message || ""));
        btn.disabled = false;
      }
    };
    return wrap;
  }

  wrap.innerHTML = `
    <div class="status-head">
      ${avatar(kind)}
      <div>
        <div class="status-name">${info.label}</div>
        <div class="status-who">${info.sub}</div>
      </div>
      <span class="state-chip ${st}">${st}</span>
    </div>
    <div class="status-msg ${d.message ? "" : "empty"}">${d.message ? esc(d.message) : "상태 메시지를 남겨 보세요"}</div>
    <div class="status-foot">
      <span>${d.at ? timeLabel(d.at) + " 업데이트" : "아직 비어 있음"}</span>
      <button class="btn tiny ghost" data-act="edit">✎ 상태 바꾸기</button>
    </div>`;
  wrap.querySelector('[data-act="edit"]').onclick = () => {
    state.editing[kind] = true;
    renderStatus(true);
    const inp = $("statusGrid").querySelector('[data-edit="message"]');
    if (inp) inp.focus();
  };
  return wrap;
}

/* ===================== 렌더: 한눈에 보기 ===================== */
function renderSummary() {
  const tasks = Object.values(state.tasks || {});
  const doing = tasks.filter((t) => t.col === "doing").length;
  const todo = tasks.filter((t) => t.col === "todo").length;
  const done = tasks.filter((t) => t.col === "done").length;
  const openMemos = Object.values(state.memos || {}).filter((m) => !m.done).length;

  const tile = (n, label, color) => `
    <div style="flex:1;min-width:78px;text-align:center;padding:10px 6px;background:var(--cream-2);
      border:1px solid var(--line);border-radius:14px">
      <div style="font-size:20px;font-weight:700;color:${color};line-height:1.2">${n}</div>
      <div style="font-size:11.5px;color:var(--ink-3)">${label}</div>
    </div>`;
  $("summary").innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${tile(doing, "진행 중 업무", "var(--doing)")}
      ${tile(todo, "대기 업무", "var(--todo)")}
      ${tile(done, "완료", "#8FA06C")}
      ${tile(openMemos, "확인할 메모", "var(--wood-2)")}
    </div>`;
  const badge = $("memoBadge");
  badge.hidden = openMemos === 0;
  badge.textContent = openMemos;
}

/* ===================== 렌더: 업무 보드 ===================== */
function renderBoard() {
  const board = $("board");
  const tasks = Object.entries(state.tasks || {})
    .map(([id, t]) => ({ id, ...t }))
    .sort((a, b) => (a.at || 0) - (b.at || 0));

  board.innerHTML = COLS.map((col) => {
    const items = tasks.filter((t) => (t.col || "todo") === col.id);
    return `
      <div class="col" data-col="${col.id}">
        <div class="col-head">
          <span class="dot"></span>${col.name}
          <span class="count">${items.length}</span>
        </div>
        ${items.map(taskCard).join("") || `<div class="empty">${col.id === "done" ? "끝난 일이 여기 쌓여요" : "아직 없어요"}</div>`}
      </div>`;
  }).join("");

  board.querySelectorAll("[data-task]").forEach((el) => {
    const id = el.dataset.task;
    const act = el.dataset.act;
    el.onclick = () => taskAction(id, act);
  });
}

function taskCard(t) {
  const owner = OWNERS[t.owner] ? t.owner : "both";
  return `
    <div class="task" data-owner="${owner}">
      <div class="task-top">
        <span class="owner-chip" data-o="${owner}">${OWNERS[owner]}</span>
        <span style="margin-left:auto;font-size:10.5px;color:var(--ink-3)">${timeLabel(t.at)}</span>
      </div>
      <div class="task-title">${esc(t.title || "(제목 없음)")}</div>
      ${t.note ? `<div class="task-note">${esc(t.note)}</div>` : ""}
      <div class="task-actions">
        <button class="mini" data-task="${t.id}" data-act="prev" title="이전 단계로">◀</button>
        <button class="mini" data-task="${t.id}" data-act="next" title="다음 단계로">▶</button>
        <button class="mini del" data-task="${t.id}" data-act="del" title="삭제">✕</button>
      </div>
    </div>`;
}

async function taskAction(id, act) {
  const t = state.tasks[id];
  if (!t) return;
  const path = `${O}/tasks/${id}`;
  try {
    if (act === "next") await update(ref(db, path), { col: NEXT_COL[t.col || "todo"] || "doing" });
    else if (act === "prev") await update(ref(db, path), { col: PREV_COL[t.col || "todo"] || "doing" });
    else if (act === "del") {
      if (!confirm(`"${t.title}" 업무를 지울까요?`)) return;
      await remove(ref(db, path));
      toast("지웠어요");
    }
  } catch (e) {
    toast("실패: " + (e?.code || e?.message || ""));
  }
}

$("addTaskForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const titleEl = $("taskTitle");
  const title = titleEl.value.trim();
  if (!title) return titleEl.focus();
  const owner = $("taskOwner").value;
  const col = $("taskCol").value;
  try {
    const r = push(ref(db, `${O}/tasks`));
    await set(r, { title: title.slice(0, 160), owner, col, note: "", at: Date.now() });
    titleEl.value = "";
    titleEl.focus();
    toast("업무를 추가했어요");
  } catch (e) {
    toast("추가 실패: " + (e?.code || e?.message || ""));
  }
});

/* ===================== 렌더: 전달사항 ===================== */
function renderMemos() {
  const list = $("memoList");
  const memos = Object.entries(state.memos || {})
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => (b.at || 0) - (a.at || 0));

  if (!memos.length) {
    list.innerHTML = `<li class="empty card-box">아직 전달사항이 없어요.<br>첫 메모를 남겨 보세요.</li>`;
    return;
  }
  list.innerHTML = memos.map((m) => {
    const author = ROLES[m.author] ? m.author : "main";
    return `
      <li class="memo ${m.done ? "done" : ""}">
        ${avatar(author, "small")}
        <div class="memo-body">
          <div class="memo-head">
            <b>${ROLES[author].label}</b>
            <span>· ${timeLabel(m.at)}</span>
            ${m.done ? `<span>· 확인함 ${timeLabel(m.doneAt)}</span>` : ""}
          </div>
          <div class="memo-text">${esc(m.text || "")}</div>
        </div>
        <div class="memo-actions">
          <button class="check ${m.done ? "on" : ""}" data-memo="${m.id}" data-act="toggle">
            ${m.done ? "확인함 ✓" : "확인"}
          </button>
          <button class="mini del" data-memo="${m.id}" data-act="del" title="삭제">✕</button>
        </div>
      </li>`;
  }).join("");

  list.querySelectorAll("[data-memo]").forEach((el) => {
    el.onclick = () => memoAction(el.dataset.memo, el.dataset.act);
  });
}

async function memoAction(id, act) {
  const m = state.memos[id];
  if (!m) return;
  const path = `${O}/memos/${id}`;
  try {
    if (act === "toggle") {
      await update(ref(db, path), m.done ? { done: false, doneAt: 0 } : { done: true, doneAt: Date.now() });
    } else if (act === "del") {
      if (!confirm("이 메모를 지울까요?")) return;
      await remove(ref(db, path));
      toast("지웠어요");
    }
  } catch (e) {
    toast("실패: " + (e?.code || e?.message || ""));
  }
}

$("addMemoForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const ta = $("memoText");
  const text = ta.value.trim();
  if (!text) return ta.focus();
  try {
    const r = push(ref(db, `${O}/memos`));
    await set(r, { text: text.slice(0, 600), author: state.role, at: Date.now(), done: false, doneAt: 0 });
    ta.value = "";
    toast("남겼어요");
  } catch (e2) {
    toast("전송 실패: " + (e2?.code || e2?.message || ""));
  }
});

/* ===================== 탭 ===================== */
$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest(".tab");
  if (!b) return;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === b));
  ["desk", "board", "memo", "api"].forEach((k) => {
    $("panel-" + k).hidden = k !== b.dataset.tab;
  });
});

/* ===================== 설정 모달 ===================== */
function openSettings() {
  $("kvProject").textContent = firebaseConfig.projectId;
  $("kvDb").textContent = firebaseConfig.databaseURL;
  $("settingsMsg").textContent = "";
  $("newPin").value = "";
  $("newPin2").value = "";
  $("settingsModal").hidden = false;
  renderRole();
}
function closeSettings() { $("settingsModal").hidden = true; }

$("settingsBtn").onclick = openSettings;
$("closeSettings").onclick = closeSettings;
$("settingsModal").addEventListener("click", (e) => { if (e.target === $("settingsModal")) closeSettings(); });
$("roleBtn").onclick = openSettings;
$("roleSeg").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-role]");
  if (!b) return;
  state.role = b.dataset.role;
  localStorage.setItem("office.role", state.role);
  renderRole();
  toast("이 기기를 " + ROLES[state.role].label + "로 설정했어요");
});

$("savePin").onclick = async () => {
  const a = $("newPin").value.trim();
  const b = $("newPin2").value.trim();
  const msg = $("settingsMsg");
  msg.classList.remove("err");
  if (!/^\d{4}$/.test(a)) { msg.classList.add("err"); msg.textContent = "숫자 4자리로 정해 주세요."; return; }
  if (a !== b) { msg.classList.add("err"); msg.textContent = "두 입력이 달라요. 다시 확인해 주세요."; return; }
  try {
    const hash = await sha256(a);
    await update(ref(db, `${O}/config`), { pinHash: hash, updatedAt: Date.now() });
    state.pinHash = hash;
    saveUnlock(hash);
    $("newPin").value = "";
    $("newPin2").value = "";
    msg.textContent = "새 코드로 바꿨어요. 두 기기 모두 새 코드로 입장합니다.";
    toast("입장 코드를 바꿨어요");
  } catch (e) {
    msg.classList.add("err");
    msg.textContent = "변경 실패: " + (e?.code || e?.message || "");
  }
};

/* ===================== 연동 안내 / 기타 ===================== */
$("cfgTree").textContent =
  `apiKey      : ${firebaseConfig.apiKey}\n` +
  `authDomain  : ${firebaseConfig.authDomain}\n` +
  `databaseURL : ${firebaseConfig.databaseURL}\n` +
  `projectId   : ${firebaseConfig.projectId}\n` +
  `appId       : ${firebaseConfig.appId}`;

document.querySelectorAll(".code-block").forEach((block) => {
  const text = block.textContent.trim();
  const btn = document.createElement("button");
  btn.className = "copy";
  btn.type = "button";
  btn.textContent = "복사";
  btn.onclick = async () => {
    try { await navigator.clipboard.writeText(text); toast("복사했어요"); }
    catch (e) { toast("복사가 막혀 있어요"); }
  };
  block.appendChild(btn);
});

function renderAll() {
  renderRole();
  renderConn();
  renderStatus(true);
  renderBoard();
  renderMemos();
  renderSummary();
}
renderRole();
renderPinDots();
