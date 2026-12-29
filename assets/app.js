// 모두의 오피스 · 메인 피클 & 가게 피클
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
  setPersistence, browserLocalPersistence,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase, ref, onValue, set, update, remove, get, push
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig, OFFICE_ROOT, ROLE_BY_UID } from "./firebase-config.js?v=41";

/* ===================== 기본 정의 ===================== */
const ROLES = {
  main: { label: "메인 피클", sub: "엣셈의 개인 비서", tint: "rgba(111,163,200,.22)" },
  shop: { label: "가게 피클", sub: "가게 서브폰 비서", tint: "rgba(217,148,91,.22)" },
  /* v39: 이벤트 피클 — 공모전·체험단·설문·이벤트·무료 샘플 수집 전담 */
  minit: { label: "이벤트 피클", sub: "공모전·체험단·이벤트 수집", tint: "rgba(59,165,140,.22)" },
  /* v41: 쇼핑 피클 — 쿠팡·제휴몰·웹탐색·트렌드 조사 전담 */
  muse: { label: "쇼핑 피클", sub: "쿠팡·제휴몰·웹탐색·트렌드", tint: "rgba(126,140,232,.24)" },
};
const STATES = ["대기중", "작업중", "자리비움"];
const COLS = [
  { id: "todo", name: "대기", color: "var(--todo)" },
  { id: "doing", name: "진행 중", color: "var(--doing)" },
  { id: "done", name: "완료", color: "#B9C4A0" },
  { id: "failed", name: "실패", color: "#C0553F" },
];
const OWNERS = { main: "엣셈", shop: "위닛", minit: "미닛", muse: "뮤즈", gemini: "제미나이", gpt: "GPT", gemi: "제미", both: "공동" };
const CATS = {
  personal: { label: "개인 · 캠핑", short: "개인" },
  shop: { label: "가게 · 위니드", short: "가게" },
  reminder: { label: "알림 · 리마인더", short: "알림" },
};
const CAT_ORDER = ["personal", "shop", "reminder"];
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const NEXT_COL = { todo: "doing", doing: "done", done: "todo", failed: "todo" };
const PREV_COL = { todo: "failed", doing: "todo", done: "doing", failed: "doing" };

/* 팀 현황판 · 활동·대화 */
const TEAM_NAME = { main: "엣셈", shop: "위닛", minit: "미닛", muse: "뮤즈", gemini: "제미나이", gpt: "GPT", gemi: "제미" };
const TEAM = [
  {
    label: "총괄 팀장",
    members: [
      { key: "gpt", name: "GPT", sub: "총괄 팀장 · 판단/기획/조율", proxy: true },
    ],
  },
  {
    label: "피클 팀",
    members: [
      { key: "main", name: "엣셈", avatar: "main", sub: "메인 피클 · 5분 주기 @엣셈 감시 가동 중", live: true },
      { key: "shop", name: "위닛", avatar: "shop", sub: "가게 피클 · 상태 연동", live: true },
      /* v40: 미닛 — 이벤트·0원 샘플 수집 전담 피클 */
      { key: "minit", name: "미닛", avatar: "minit", sub: "이벤트 피클 · 공모전/체험단/0원 샘플", live: true },
      /* v41: 뮤즈 — 쿠팡·제휴몰·웹탐색·트렌드 전담 피클 */
      { key: "muse", name: "뮤즈", avatar: "muse", sub: "쇼핑 피클 · 쿠팡/제휴몰/트렌드", live: true },
    ],
  },
  {
    label: "AI 팀",
    members: [
      { key: "gemini", name: "제미나이", sub: "Cloudflare 보안 프록시", proxy: true },
      /* v45.0: 제미 — 폴드3 Pro(Antigravity CLI 브릿지) 기반 두 번째 AI 팀원 */
      { key: "gemi", name: "제미", sub: "Pro · office-mini 브릿지", proxy: true },
    ],
  },
];
/* AI 호출은 Cloudflare 보안 프록시를 통해서만 나간다. 브라우저에는 API 키를 저장하지 않는다.
   프록시가 Firebase ID 토큰으로 사용자를 확인하고, Gemini·OpenAI 키는 Cloudflare Secret 에만 있다. */
const PROXY_BASE = "https://pickle-office-proxy.atssem.workers.dev";
const PROXY_USAGE_REFRESH_MS = 60 * 1000;
/* 선호 모델 순서 — 없거나 종료(404)면 프록시가 자기 기본·대체 모델로 넘어간다.
   v61: 1순위를 gemini-helium(사고 레벨 HIGH, Worker 가 thinkingConfig.thinkingLevel="HIGH" 명시)으로 올린다.
   이 모델도 내부 추론(thinking) 토큰이 maxOutputTokens 에 포함돼서 1000 으로 두면 빈 응답이 온다 —
   반드시 4000 을 보낸다. 응답은 15~20초대라 타임아웃은 45초 유지.
   예비는 gemini-4-hydrogen → 3.8-flash → 3.5-flash-lite 순서. */
const GEMINI_MODELS = ["gemini-helium", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"];
const GEMINI_MODEL_OK_STORAGE = "office.geminiModel";
/* 총괄 팀장 GPT — 같은 보안 프록시의 /api/openai 로 호출한다
   v43.4: gpt-4o-mini → gpt-6-luna. 이 모델은 max_tokens·temperature(기본값 1 이외)를
   보내면 400 이라서 max_completion_tokens 만 쓰고 temperature 는 싣지 않는다. */
const GPT_MODEL = "gpt-6-luna";
const GPT_TIMEOUT_MS = 45000;
/* v46.1: @제미-클로드 — 같은 폴드3 브릿지에 Claude Opus 5.5 High 모델을 지정해 부른다.
   게시되는 메시지는 author(sender)=gemi 그대로이고 senderName·roleBadge 로 구분한다. */
const GEMI_CLAUDE_MODEL = "claude-opus-5-5-high";
const GEMI_CLAUDE_NAME = "제미 (클로드)";
const GEMI_CLAUDE_BADGE = "Claude Opus 5.5";
/* 이전 버전이 이 브라우저에 저장하던 API 키·모델 캐시는 흔적도 남기지 않는다. */
try {
  localStorage.removeItem("office.geminiKey");
  localStorage.removeItem("office.geminiModels");
} catch (e) {}

const $ = (id) => document.getElementById(id);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

const state = {
  role: "main",          // 로그인한 계정(UID)으로 정해집니다
  user: null,
  connected: false,
  authOk: false,
  seeded: false,
  status: {},
  tasks: {},
  memos: {},
  events: {},
  chat: {},
  monitorStats: {},
  monitorReports: {},
  /* v44.6: 공용 이력(/office/entries) — 위닛·미닛·뮤즈가 함께 쌓는 응모·퀴즈·샘플·설문·링크 */
  entries: {},
  monitor: { collecting: false, attempts: 0, nextAttemptAt: 0, lastResult: "" },
  chatFilter: "",
  geminiChain: Promise.resolve(),
  gptChain: Promise.resolve(),
  gemiChain: Promise.resolve(),
  socialChain: Promise.resolve(),
  proxy: { connected: false, error: "", usageAt: 0, data: null, loading: false },
  calY: null,
  calM: null,
  calSel: "",
  editing: { main: false, shop: false },
  briefing: null,          // /office/briefing/today (없으면 null)
  briefingLoaded: false,
  /* v43.0: 캐시노트 매출 입금 예정(/office/cashnote) — 로그인 후에만 읽힌다 */
  cashnote: null,
  /* v43.1: 적립금 대시보드(/office/rewards) — 폰별(p1 본인 / p2 가족)로 나눠 본다 */
  rewards: null,
  rewardsPhone: "p1",
  /* v43.7: 정기 감시·루틴 상태판(/office/schedules) + 뮤즈 VM 하트비트 — 읽기 전용 */
  schedules: {},
  museHeartbeat: null,
  scheduleFilter: "all",
  tab: "map",
  /* v43.8: 🍽️ 창원 맛집(/office/places) — 목록(items)·방문 기록(visits)·지도 상태 */
  places: { items: {}, visits: {} },
  plRegion: "전체",
  plCat: "전체",
  plUnvisited: true,
  plShowHidden: false,
  plSelected: "",
  /* v44.0: 게시판형 목록 — 검색어 · 현재 페이지 · 펼친 행 */
  plQuery: "",
  plPage: 1,
  plOpen: {},
  plRadius: 2,
  plLightbox: false,
  plCourse: [],
  plSeededThisSession: false,
  plMoreOpen: false,
  map: { move: true, started: false },
  /* v36: GPT 장기기억(/office/gptMemory) 7개 버킷 */
  memory: { profile: {}, rules: {}, lessons: {}, examples: {}, feedback: {}, summaries: {}, meta: {} },
  memoryFilter: "",
  lastMemory: null,        // 최근 @GPT 응답의 meta.memory 요약
  /* v42: 채팅에 붙일 파일(전송 전 미리보기) — 전송하면 비운다 */
  pendingFiles: [],
  /* v44.5: 업무보드 '지난 카드' 묶음 펼침 상태 (기본은 접힘) */
  boardOldOpen: false,
};

/* ===================== 작은 도구들 ===================== */
/* ---------- v36 · 화면 테마 (라이트 / 다크) ---------- */
const THEME_KEY = "pickle_office_theme";
function currentTheme() {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}
function syncThemeButton() {
  const dark = currentTheme() === "dark";
  const btn = $("themeToggle");
  if (btn) btn.setAttribute("aria-pressed", dark ? "true" : "false");
  const ico = $("themeIco");
  if (ico) ico.textContent = dark ? "🌙" : "☀️";
  const name = $("themeName");
  if (name) name.textContent = dark ? "다크 모드 켜짐" : "다크 모드 꺼짐";
  const desc = $("themeDesc");
  if (desc) desc.textContent = dark ? "탭하면 라이트(화이트·민트)로" : "탭하면 차콜 다크로";
  const meta = document.getElementById("themeColor");
  if (meta) meta.setAttribute("content", dark ? "#161618" : "#F6FAF8");
}
function setTheme(mode, { persist = true } = {}) {
  const dark = mode === "dark";
  document.documentElement.classList.toggle("dark", dark);
  if (persist) { try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch (e) {} }
  syncThemeButton();
  /* v44.3: 맛집 지도 타일도 다크/라이트에 맞춰 바로 교체 (네이티브 다크 타일이라 반전 필터 없음) */
  if (typeof plSyncTileTheme === "function") plSyncTileTheme();
}

/* ---------- v42.4 · 🎄 크리스마스 에디션 (오피스 맵 + 산타·루돌프 6인) · v42.5 움직이는 WebP 캐릭터 · v42.6 뮤즈 원래 캐릭터 복구 · v42.7 서비스명 '모두의 오피스' ---------- */
const XMAS_KEY = "pickle_office_xmas";
const XMAS_VER = "43.7";
function currentXmas() {
  return document.documentElement.dataset.xmas !== "off";
}
function syncXmasButton() {
  const on = currentXmas();
  const btn = $("xmasToggle");
  if (!btn) return;
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.title = on
    ? "크리스마스 에디션 켜짐 — 누르면 평상시 오피스로"
    : "크리스마스 에디션 꺼짐 — 누르면 크리스마스 오피스로";
}
function applyXmas(on, { persist = false } = {}) {
  document.documentElement.dataset.xmas = on ? "on" : "off";
  const map = on ? "christmas" : "mint";
  document.querySelectorAll("picture[data-season-map]").forEach((pic) => {
    const src = pic.querySelector("source");
    const img = pic.querySelector("img");
    if (src) src.srcset = `assets/office-map-${map}.webp?v=${XMAS_VER}`;
    if (img) {
      img.src = `assets/office-map-${map}.png?v=${XMAS_VER}`;
      if (img.classList.contains("map-img")) {
        img.alt = on
          ? "크리스마스 16비트 6인 오픈 오피스 — 엣셈 비서석, GPT 팀장석, 제미나이 리서치석, 미닛 이벤트존, 위닛 모니터링·카페존, 가운데 뮤즈 라운지"
          : "화이트·민트 16비트 6인 오픈 오피스 — 엣셈 비서석, GPT 팀장석, 제미나이 리서치석, 미닛 이벤트존, 위닛 모니터링·카페존, 가운데 뮤즈 라운지";
      }
    }
  });
  applyCharImages();
  document.querySelectorAll("img[data-face-season]").forEach((img) => {
    img.src = `assets/face-${img.dataset.faceSeason}${on ? "-xmas" : ""}.png?v=${XMAS_VER}`;
  });
  if (persist) { try { localStorage.setItem(XMAS_KEY, on ? "on" : "off"); } catch (e) {} }
  syncXmasButton();
}
function savedXmas() {
  try { return localStorage.getItem(XMAS_KEY) !== "off"; } catch (e) { return true; }
}
/* v42.5: 맵 위 6인 — 움직임 ON이면 투명 WebP 애니메이션, OFF면 기존 정적 PNG.
   시즌(🎄)과 움직임 토글 어느 쪽을 눌러도 바로 바뀌도록 applyXmas·setMapMovement가 같이 부른다. */
function charImgSrc(key, animate) {
  const xmas = currentXmas() ? "-xmas" : "";
  /* v42.6: 평상시(🎄 OFF) 뮤즈는 v42.5 애니메이션(char-muse-anim.webp)이 원래 뮤즈와 다른
     얼굴·자세라서, 투명 처리한 원래 캐릭터(char-muse.png)를 움직임 설정과 상관없이 쓴다.
     크리스마스 뮤즈(char-muse-xmas-anim.webp)는 원래 캐릭터라 그대로 애니메이션을 쓴다. */
  const staticOnly = !currentXmas() && key === "muse";
  return animate && !staticOnly
    ? `assets/char-${key}${xmas}-anim.webp?v=${XMAS_VER}`
    : `assets/char-${key}${xmas}.png?v=${XMAS_VER}`;
}
function applyCharImages() {
  const animate = !!state.map.move;
  document.querySelectorAll(".char .sprite img[data-char-season]").forEach((img) => {
    const key = img.dataset.charSeason;
    const src = charImgSrc(key, animate);
    if (img.getAttribute("src") === src) return;
    if (animate) {
      /* 애니메이션 WebP를 못 읽는 브라우저는 정적 PNG로 조용히 되돌린다 */
      img.onerror = () => { img.onerror = null; img.src = charImgSrc(key, false); };
    } else {
      img.onerror = null;
    }
    img.src = src;
  });
  /* 로그인 배너 쪽 작은 캐릭터는 자기 바운스 애니메이션이 있어 정적 PNG로 둔다 */
  document.querySelectorAll(".lock-team img[data-char-season]").forEach((img) => {
    const src = charImgSrc(img.dataset.charSeason, false);
    if (img.getAttribute("src") !== src) img.src = src;
  });
}
/* 기본값은 켜짐 — 저장된 선택을 곧바로 적용하고, 헤더 🎄 버튼에 연결 */
applyXmas(savedXmas());
const xmasToggleBtn = $("xmasToggle");
if (xmasToggleBtn) {
  xmasToggleBtn.onclick = () => {
    const next = !currentXmas();
    applyXmas(next, { persist: true });
    toast(next ? "🎄 크리스마스 에디션을 켰어요" : "평상시 오피스로 돌아왔어요");
  };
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

/* 저장된 로그인을 이 기기에 유지 (새로고침해도 로그인 유지) */
setPersistence(auth, browserLocalPersistence).catch(() => {});

onAuthStateChanged(auth, (user) => {
  /* 예전 익명 세션 등 허용된 두 계정이 아니면 즉시 로그아웃시킨다 */
  if (user && !ROLE_BY_UID[user.uid]) {
    signOut(auth).catch(() => {});
    return;
  }
  state.user = user || null;
  state.authOk = !!user;
  if (user) {
    state.role = roleOf(user);
    try { localStorage.setItem("office.email", user.email || ""); } catch (e) {}
    closeLock();
    startListening();
    startProxyWatch();
  } else {
    stopListening();
    stopProxyWatch();
    showLock();
  }
  renderConn();
  renderRole();
});

/* 로그인한 계정으로 역할을 정한다 (메인 = main@, 가게 = shop@) */
function roleOf(user) {
  if (user && ROLE_BY_UID[user.uid]) return ROLE_BY_UID[user.uid];
  const email = (user?.email || "").toLowerCase();
  return email.startsWith("shop") ? "shop" : "main";
}

/* ===================== 실시간 구독 ===================== */
let listening = false;
let unsubs = [];
function startListening() {
  if (listening) return;
  listening = true;
  unsubs = [];

  unsubs.push(onValue(ref(db, `${O}/config`), (snap) => {
    if (!snap.exists() && !state.seeded) seedOffice();
  }));

  unsubs.push(onValue(ref(db, `${O}/status`), (snap) => {
    state.status = snap.val() || {};
    renderStatus();
    renderSummary();
  }));

  unsubs.push(onValue(ref(db, `${O}/tasks`), (snap) => {
    state.tasks = snap.val() || {};
    renderBoard();
    renderSummary();
    renderMonitorWidget();
    if (state.map.started) refreshBubbles();
  }));

  unsubs.push(onValue(ref(db, `${O}/memos`), (snap) => {
    state.memos = snap.val() || {};
    renderMemos();
    renderSummary();
    renderBriefing();
  }));

  /* 오늘의 아침 브리핑 — 아직 쓰이지 않았거나 규칙상 막혀 있으면 조용히 넘어간다 */
  unsubs.push(onValue(ref(db, `${O}/briefing/today`), (snap) => {
    state.briefing = snap.exists() ? snap.val() : null;
    state.briefingLoaded = true;
    renderBriefing();
  }, () => {
    state.briefing = null;
    state.briefingLoaded = true;
    renderBriefing();
  }));

  unsubs.push(onValue(ref(db, `${O}/events`), (snap) => {
    state.events = snap.val() || {};
    renderCalendar();
    renderDay();
    renderUpcoming();
    renderSummary();
  }));

  /* v43.0: 캐시노트 매출 입금 예정 — 로그인해야 읽히는 경로를 실시간 구독 */
  unsubs.push(onValue(ref(db, `${O}/cashnote`), (snap) => {
    state.cashnote = snap.exists() ? snap.val() : null;
    renderCashnote();
  }, () => {
    state.cashnote = null;
    renderCashnote();
  }));

  /* v43.1: 적립금(/office/rewards) — 6인 오피스 계정이 함께 읽고 쓴다 */
  unsubs.push(onValue(ref(db, `${O}/rewards`), (snap) => {
    state.rewards = snap.exists() ? snap.val() : null;
    renderRewards();
  }, () => {
    state.rewards = null;
    renderRewards();
  }));

  /* v43.8: 🍽️ 창원 맛집 — 목록(items)과 방문 기록(visits)을 따로 구독한다.
     목록이 통째로 갱신돼도 방문 기록은 visits 노드에 남아 있으므로 사라지지 않는다. */
  unsubs.push(onValue(ref(db, `${O}/places/items`), (snap) => {
    state.places.items = snap.val() || {};
    if (!snap.exists()) plSeedIfEmpty();
    renderPlaces();
  }, () => {
    state.places.items = {};
    renderPlaces();
  }));
  unsubs.push(onValue(ref(db, `${O}/places/visits`), (snap) => {
    state.places.visits = snap.val() || {};
    renderPlaces();
  }, () => {
    state.places.visits = {};
    renderPlaces();
  }));

  unsubs.push(onValue(ref(db, `${O}/chat`), (snap) => {
    state.chat = snap.val() || {};
    renderChat();
  }));

  /* 위닛 독립 모니터가 AI 없이 남기는 통계·리포트 */
  unsubs.push(onValue(ref(db, `${O}/monitorStats`), (snap) => {
    state.monitorStats = snap.val() || {};
    renderMonitor();
    renderMonitorWidget();
  }));
  unsubs.push(onValue(ref(db, `${O}/monitorReports`), (snap) => {
    state.monitorReports = snap.val() || {};
    renderMonitor();
    maybeCollectMonitorReports();
  }));

  /* v44.6: 공용 이력 — 0건이면 카드째 숨기므로 규칙이 열리기 전에도 화면은 그대로다 */
  unsubs.push(onValue(ref(db, `${O}/entries`), (snap) => {
    state.entries = snap.val() || {};
    renderEntries();
  }, () => {
    state.entries = {};
    renderEntries();
  }));

  /* v43.7: 정기 감시·루틴 상태판 — 6인 오피스 계정이 함께 읽고, 쓰기는 각 담당만(규칙 v40) */
  unsubs.push(onValue(ref(db, `${O}/schedules`), (snap) => {
    state.schedules = snap.val() || {};
    renderSchedules();
    renderMonitorWidget();          /* v44.2: 헤더 플립 위젯도 같이 갱신 */
  }, () => {
    state.schedules = {};
    renderSchedules();
    renderMonitorWidget();
  }));
  /* 뮤즈 VM 하트비트 — 2분마다 갱신. 10분 넘게 끊기면 상태판에 공백으로 표시한다 */
  unsubs.push(onValue(ref(db, `${O}/heartbeat/muse`), (snap) => {
    state.museHeartbeat = snap.exists() ? snap.val() : null;
    renderSchedules();
    renderMonitorWidget();          /* v44.2: 뮤즈 생존 신호도 위젯에 바로 */
  }, () => {
    state.museHeartbeat = null;
    renderSchedules();
    renderMonitorWidget();
  }));

  /* v36: GPT 장기기억 — 버킷 7개를 따로 구독하고 _init(placeholder)·archived 는 화면에서 거른다 */
  MEMORY_PATHS.forEach((p) => {
    unsubs.push(onValue(ref(db, `${O}/gptMemory/${p}`), (snap) => {
      state.memory[p] = snap.val() || {};
      renderMemory();
      renderMonitorWidget();
    }, () => {
      state.memory[p] = state.memory[p] || {};
      renderMemory();
    }));
  });
}

function stopListening() {
  unsubs.forEach((fn) => { try { fn(); } catch (e) {} });
  unsubs = [];
  listening = false;
  state.seeded = false;
  state.status = {};
  state.tasks = {};
  state.memos = {};
  state.events = {};
  state.chat = {};
  state.monitorStats = {};
  state.monitorReports = {};
  state.entries = {};
  renderEntries();
  state.monitor = { collecting: false, attempts: 0, nextAttemptAt: 0, lastResult: "" };
  state.briefing = null;
  state.briefingLoaded = false;
  state.cashnote = null;
  renderCashnote();
  state.rewards = null;
  renderRewards();
  state.places = { items: {}, visits: {} };
  state.plSelected = "";
  state.plSeededThisSession = false;
  renderPlaces();
  state.schedules = {};
  state.museHeartbeat = null;
  renderSchedules();
  state.memory = { profile: {}, rules: {}, lessons: {}, examples: {}, feedback: {}, summaries: {}, meta: {} };
  state.lastMemory = null;
  renderMemory();
}

async function seedOffice() {
  state.seeded = true;
  const now = Date.now();
  try {
    const cfg = await get(ref(db, `${O}/config`));
    if (cfg.exists()) return;
    await set(ref(db, `${O}/config`), {
      createdAt: now,
      note: "모두의 오피스 공용 데이터베이스",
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

/* ===================== 로그인 ===================== */
function setLockMsg(msg) { $("lockMsg").textContent = msg || ""; }

function showLock() {
  $("lock").hidden = false;
  $("app").hidden = true;
  $("loginBtn").disabled = false;
  try { $("loginEmail").value = localStorage.getItem("office.email") || ""; } catch (e) {}
  $("loginPass").value = "";
  setLockMsg("");
  renderConn();
}

function closeLock() {
  $("lock").hidden = true;
  $("app").hidden = false;
  renderAll();
}

function loginError(err) {
  const code = err?.code || "";
  if (code.includes("invalid-credential") || code.includes("invalid-login-credentials")
      || code.includes("user-not-found") || code.includes("wrong-password")) {
    return "이메일이나 비밀번호가 맞지 않아요.";
  }
  if (code.includes("too-many-requests")) return "시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.";
  if (code.includes("network-request-failed")) return "네트워크에 연결하지 못했어요.";
  if (code.includes("user-disabled")) return "이 계정은 사용이 중지되어 있어요.";
  return "로그인하지 못했어요: " + (code || err?.message || "알 수 없는 오류");
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("loginEmail").value.trim();
  const pass = $("loginPass").value;
  if (!email || !pass) return;
  const btn = $("loginBtn");
  btn.disabled = true;
  setLockMsg("");
  try {
    await signInWithEmailAndPassword(auth, email, pass);
    $("loginPass").value = "";
    toast("어서 와요, " + ROLES[state.role].label);
  } catch (err) {
    setLockMsg(loginError(err));
    $("loginPass").value = "";
    $("loginPass").focus();
  } finally {
    btn.disabled = false;
  }
});

async function logout() {
  try {
    await signOut(auth);
    toast("로그아웃했어요");
  } catch (e) {
    toast("로그아웃 실패: " + (e?.code || e?.message || ""));
  }
}
$("logoutBtn").onclick = logout;
$("logoutBtnHero").onclick = logout;

document.addEventListener("keydown", (e) => {
  if (!$("settingsModal").hidden && e.key === "Escape") closeSettings();
  if (e.key === "Escape" && $("approvalModal") && !$("approvalModal").hidden) cancelPending();
});

/* ===================== 렌더: 연결 / 역할 ===================== */
/* v42.8: 텍스트형 '실시간 연결됨' 배지 자리를 헤더 원형 아이콘(#connBtn)이 맡는다.
   점 색 = 초록(연결됨) · 노랑(연결 중·재시도) · 빨강(오프라인) */
function connInfo() {
  if (!state.authOk) return { label: "로그인 필요", cls: "off", icon: "🔴" };
  if (state.connected) return { label: "실시간 연결됨", cls: "on", icon: "🟢" };
  return { label: "연결 중 · 재시도 중", cls: "wait", icon: "🟡" };
}
function renderConn() {
  const info = connInfo();
  const dot = $("connDot");
  if (dot) dot.className = "conn-dot " + info.cls;
  const btn = $("connBtn");
  if (btn) {
    btn.classList.toggle("is-on", info.cls === "on");
    btn.classList.toggle("is-off", info.cls === "off");
    btn.title = info.label;
    btn.setAttribute("aria-label", `실시간 연결 상태 — ${info.label}`);
  }
  $("kvState").textContent = !state.authOk ? "로그아웃" : (state.connected ? "실시간 연결됨" : "오프라인");
}

/* v43.0: 헤더 캐시노트 '매출 입금 예정' 배지 — 값이 없으면 조용히 숨긴다 */
function cashnoteLabel(c) {
  if (c.label) return String(c.label);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(c.date || ""));
  if (!m) return String(c.date || "");
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${Number(m[2])}/${Number(m[3])}(${DOW[d.getDay()]})`;
}
function renderCashnote() {
  const box = $("cashnoteBadge");
  if (!box) return;
  const c = state.cashnote;
  const amt = c && (c.formatted ||
    (typeof c.amount === "number" ? "￦" + c.amount.toLocaleString("ko-KR") : ""));
  if (!c || !amt) { box.hidden = true; return; }
  const label = cashnoteLabel(c);
  $("cashnoteDate").textContent = label;
  $("cashnoteAmt").textContent = amt;
  box.hidden = false;
  box.title = `캐시노트 매출 입금 예정 · ${label} · ${amt}`;
  box.setAttribute("aria-label", `캐시노트 매출 입금 예정 ${label} ${amt}`);
}
/* ===================== v43.1 · 🎁 적립금 ===================== */
const RW_ORDER = ["nownsurvey", "lime", "3ha", "kiwisurvey", "esurvey"];
const RW_PHONES = ["p1", "p2"];
const RW_FALLBACK_LABEL = { p1: "1번 폰 (본인)", p2: "2번 폰 (가족)" };
const RW_CODE_MAX = 40;

function rwPhoneLabel(p) {
  const d = state.rewards && state.rewards.phones && state.rewards.phones[p];
  return (d && String(d.label || "").trim()) || RW_FALLBACK_LABEL[p] || p;
}
function rwToday() {
  return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
}
/* v44.5: 값이 `YYYY-MM-DD` 뿐 아니라 `YYYY-MM-DD HH:MM`(미닛 sync_rewards)·`YYYY-MM-DDTHH:MM`·
   `YYYY.MM.DD` 로 들어와도 날짜 부분만 읽는다. 예전에는 시간이 붙으면 파싱이 실패해
   적립금 카드의 '마지막 확인'이 빈칸으로 그려졌다. */
function rwDateOnly(s) {
  const m = /^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/.exec(String(s || "").trim());
  if (!m) return "";
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function rwParseDate(s) {
  const only = rwDateOnly(s);
  if (!only) return null;
  const [y, mo, d] = only.split("-").map(Number);
  return Date.UTC(y, mo - 1, d);
}
function rwDateLabel(s) {
  const ms = rwParseDate(s);
  if (ms === null) return "";
  const d = new Date(ms);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${DOW[d.getUTCDay()]})`;
}
function rwAddDays(s, days) {
  const ms = rwParseDate(s);
  if (ms === null) return "";
  return new Date(ms + Math.round(days) * 86400e3).toISOString().slice(0, 10);
}
function rwDDay(s) {
  const ms = rwParseDate(s);
  if (ms === null) return "";
  const diff = Math.round((ms - rwParseDate(rwToday())) / 86400e3);
  if (diff === 0) return "D-DAY";
  return diff > 0 ? `D-${diff}` : `D+${-diff}`;
}
function rwMoney(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  return "￦" + v.toLocaleString("ko-KR");
}
function rwSites() {
  const d = state.rewards;
  if (!d || !d.sites || typeof d.sites !== "object") return [];
  const list = Object.values(d.sites).filter((s) => s && typeof s === "object");
  list.sort((a, b) => {
    const ia = RW_ORDER.indexOf(a.id), ib = RW_ORDER.indexOf(b.id);
    if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return String(a.name || "").localeCompare(String(b.name || ""), "ko");
  });
  return list;
}
function rwPhoneState(site, phone) {
  const p = site && site[phone];
  return {
    joined: !!(p && p.joined),
    balance: Math.max(0, Math.round(Number(p && p.balance) || 0)),
    myCode: (p && p.myCode) || "",
    usedCode: (p && p.usedCode) || "",
    lastChecked: (p && p.lastChecked) || "",
  };
}
function rwTotals() {
  const list = rwSites();
  const t = { p1: 0, p2: 0, all: 0, joined1: 0, joined2: 0, total: list.length, connected: 0 };
  list.forEach((s) => {
    const a = rwPhoneState(s, "p1"), b = rwPhoneState(s, "p2");
    t.p1 += a.balance;
    t.p2 += b.balance;
    if (a.joined) t.joined1 += 1;
    if (b.joined) t.joined2 += 1;
    if (a.joined || b.joined || a.balance > 0 || b.balance > 0) t.connected += 1;
  });
  t.all = t.p1 + t.p2;
  return t;
}
function rwHost(url) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch (e) { return String(url || ""); }
}
function rwSiteUrl(url) {
  const s = String(url || "");
  return /^https?:\/\//i.test(s) ? s : "";
}

let rwPendingRender = false;
function renderRewards() {
  const panel = $("panel-rewards");
  if (!panel) return;
  const ae = document.activeElement;
  if (ae && panel.contains(ae) && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) {
    rwPendingRender = true;
    return;
  }
  rwPendingRender = false;
  renderRewardStats();
  renderRewardRemind();
  renderRewardSites();
  renderRewardLinks();
  syncRwPhoneBar();
}

function renderRewardStats() {
  const box = $("rwStats");
  if (!box) return;
  if (!state.authOk) {
    box.innerHTML = `<div class="rw-stat"><span>상태</span><b>로그인 필요</b><em>로그인하면 적립금을 불러와요</em></div>`;
    return;
  }
  const t = rwTotals();
  box.innerHTML = `
    <div class="rw-stat p1"><span>1번 폰 <i>본인</i></span><b>${rwMoney(t.p1)}</b><em>가입 ${t.joined1}/${t.total}곳</em></div>
    <div class="rw-stat p2"><span>2번 폰 <i>가족</i></span><b>${rwMoney(t.p2)}</b><em>가입 ${t.joined2}/${t.total}곳</em></div>
    <div class="rw-stat sum"><span>합계</span><b>${rwMoney(t.all)}</b><em>두 폰 더한 값</em></div>
    <div class="rw-stat conn"><span>연결된 사이트</span><b>${t.connected}<small>/${t.total}</small></b><em>가입·잔액 있는 곳</em></div>`;
}

/* v44.5: 카드에 적힌 마지막 확인일 중 가장 최근 값 — reminder 저장값이 비었을 때 대신 쓴다 */
function rwLatestSiteChecked() {
  let best = "", bestMs = null;
  for (const site of rwSites()) {
    for (const phone of RW_PHONES) {
      const v = rwDateOnly(rwPhoneState(site, phone).lastChecked);
      const ms = rwParseDate(v);
      if (ms !== null && (bestMs === null || ms > bestMs)) { best = v; bestMs = ms; }
    }
  }
  return best;
}

function renderRewardRemind() {
  const box = $("rwRemind");
  if (!box) return;
  if (!state.authOk) { box.textContent = "로그인하면 다음 확인일을 계산해요"; return; }
  const r = (state.rewards && state.rewards.reminder) || {};
  const days = Number(r.intervalDays) || 5;
  /* v44.5: 저장값에 시간이 붙어 있어도 날짜만 뽑아 쓰고, 저장값이 비어 있으면
     사이트 카드의 마지막 확인일로 대신 계산한다(빈칸으로 두지 않는다). */
  const storedLast = rwDateOnly(r.lastCheckedAt);
  const siteLast = storedLast ? "" : rwLatestSiteChecked();
  const last = storedLast || siteLast;
  const storedNext = rwDateOnly(r.nextCheckAt);
  const next = storedNext || (last ? rwAddDays(last, days) : "");
  const dd = next ? rwDDay(next) : "";
  const late = dd.startsWith("D+");
  const lastText = last ? `${rwDateLabel(last)}${siteLast ? " (카드 기록 기준)" : ""}` : "없음";
  box.innerHTML = `
    <span class="rw-remind-chip${late ? " late" : ""}">${next ? `${esc(rwDateLabel(next))} · ${esc(dd)}` : "확인 기록 없음"}</span>
    <span class="rw-remind-text">${days}일 주기 · 마지막 확인 ${esc(lastText)}</span>
    <button class="btn tiny ghost rw-remind-btn" type="button" data-rw-remind>오늘 확인 완료</button>`;
}

function rwCardHTML(site, phone) {
  const s = rwPhoneState(site, phone);
  const min = Math.max(0, Math.round(Number(site.cashoutMin) || 0));
  const pct = min > 0 ? Math.min(100, Math.round((s.balance / min) * 100)) : (s.balance > 0 ? 100 : 0);
  const rest = min > 0 ? (s.balance >= min ? "환급 가능 🎉" : `환급까지 ${rwMoney(min - s.balance)}`) : "환급 기준 미확인";
  const url = rwSiteUrl(site.url);
  return `<article class="rw-card${s.joined ? " joined" : ""}" data-site="${esc(site.id)}">
    <div class="rw-card-head">
      <span class="rw-ico" aria-hidden="true">🎁</span>
      <div class="rw-name">
        <b>${esc(site.name || site.id)}</b>
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(rwHost(url))}</a>` : ""}
      </div>
      <label class="rw-join"><input type="checkbox" data-rw="joined"${s.joined ? " checked" : ""} aria-label="${esc(site.name || site.id)} 가입"><i aria-hidden="true"></i><span>가입</span></label>
    </div>
    <div class="rw-balance">
      <label>적립금</label>
      <input type="number" inputmode="numeric" min="0" step="1" value="${s.balance}" data-rw="balance" aria-label="${esc(site.name || site.id)} 적립금">
      <span class="rw-unit">원</span>
    </div>
    <div class="rw-bar"><i style="width:${pct}%"></i></div>
    <div class="rw-bar-line"><span>환급 기준 ${min > 0 ? rwMoney(min) : "-"}</span><em>${esc(rest)}</em></div>
    <div class="rw-code">
      <label>내 추천인 코드</label>
      <input type="text" value="${esc(s.myCode)}" maxlength="${RW_CODE_MAX}" data-rw="myCode" placeholder="발급 후 입력" aria-label="${esc(site.name || site.id)} 내 추천인 코드">
      <button class="rw-copy" type="button" data-rw-copy${s.myCode ? "" : " disabled"}>복사</button>
    </div>
    <div class="rw-code sub">
      <label>쓴 추천인 코드</label>
      <input type="text" value="${esc(s.usedCode)}" maxlength="${RW_CODE_MAX}" data-rw="usedCode" placeholder="가입 때 넣은 코드" aria-label="${esc(site.name || site.id)} 쓴 추천인 코드">
    </div>
    <div class="rw-meta">
      <span>${s.lastChecked ? `마지막 확인 ${esc(rwDateLabel(s.lastChecked))}` : "확인 기록 없음"}</span>
      <button class="rw-check" type="button" data-rw-check>오늘 확인</button>
    </div>
    ${site.referralNote ? `<p class="rw-note"><b>추천</b> ${esc(site.referralNote)}</p>` : ""}
    ${site.note ? `<p class="rw-note dim">${esc(site.note)}</p>` : ""}
  </article>`;
}

function rwCompactHTML(site) {
  const url = rwSiteUrl(site.url);
  const row = (phone) => {
    const s = rwPhoneState(site, phone);
    const min = Math.max(0, Math.round(Number(site.cashoutMin) || 0));
    const pct = min > 0 ? Math.min(100, Math.round((s.balance / min) * 100)) : 0;
    return `<div class="rw-mini ${phone}">
      <span class="rw-mini-who">${phone === "p1" ? "1번" : "2번"}<i>${s.joined ? "가입" : "미가입"}</i></span>
      <b>${rwMoney(s.balance)}</b>
      <span class="rw-mini-bar"><i style="width:${pct}%"></i></span>
    </div>`;
  };
  return `<article class="rw-card compact" data-site="${esc(site.id)}">
    <div class="rw-card-head">
      <span class="rw-ico" aria-hidden="true">🎁</span>
      <div class="rw-name"><b>${esc(site.name || site.id)}</b>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(rwHost(url))}</a>` : ""}</div>
      <span class="rw-min">${Number(site.cashoutMin) > 0 ? "기준 " + rwMoney(site.cashoutMin) : ""}</span>
    </div>
    ${row("p1")}${row("p2")}
  </article>`;
}

function renderRewardSites() {
  const box = $("rwSites");
  if (!box) return;
  if (!state.authOk) {
    box.innerHTML = `<div class="rw-empty">로그인하면 사이트별 적립금 카드가 열려요.</div>`;
    return;
  }
  const list = rwSites();
  if (!list.length) {
    box.innerHTML = `<div class="rw-empty">사이트 목록이 비어 있어요. <code>/office/rewards/sites</code>에 카드를 추가하면 여기에 보여요.</div>`;
    return;
  }
  const mode = state.rewardsPhone === "all" ? "all" : state.rewardsPhone;
  box.classList.toggle("all", mode === "all");
  box.innerHTML = mode === "all"
    ? list.map((s) => rwCompactHTML(s)).join("")
    : list.map((s) => rwCardHTML(s, mode)).join("");
}

function renderRewardLinks() {
  const box = $("rwLinks");
  if (!box) return;
  if (!state.authOk) { box.innerHTML = `<div class="rw-empty">로그인하면 링크 목록이 보여요.</div>`; return; }
  const raw = (state.rewards && state.rewards.links) || {};
  const list = Object.entries(raw)
    .filter(([, v]) => v && typeof v === "object")
    .sort((a, b) => Number(b[1].at || 0) - Number(a[1].at || 0));
  if (!list.length) {
    box.innerHTML = `<div class="rw-empty">아직 올라온 링크가 없어요. 미닛이 새 설문·경품·샘플을 찾으면 여기에 실시간으로 쌓여요.</div>`;
    return;
  }
  box.innerHTML = list.map(([id, v]) => {
    const url = rwSiteUrl(v.url);
    const who = v.addedBy ? (TEAM_NAME[v.addedBy] || v.addedBy) : "";
    const meta = [who, v.at ? timeLabel(Number(v.at)) : ""].filter(Boolean).join(" · ");
    return `<div class="rw-link${v.done ? " done" : ""}" data-link-id="${esc(id)}">
      <label class="rw-link-check"><input type="checkbox" data-rw-link-done${v.done ? " checked" : ""} aria-label="완료 체크"><i aria-hidden="true"></i></label>
      <div class="rw-link-body">
        <b>${esc(v.title || rwHost(url) || "제목 없음")}</b>
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(rwHost(url))}</a>` : ""}
        <span class="rw-link-meta">${esc(meta)}${v.note ? ` · ${esc(v.note)}` : ""}</span>
      </div>
      <button class="rw-link-del" type="button" data-rw-link-del aria-label="링크 삭제">✕</button>
    </div>`;
  }).join("");
}

function syncRwPhoneBar() {
  const bar = $("rwPhoneBar");
  if (!bar) return;
  const mode = state.rewardsPhone === "all" ? "all" : state.rewardsPhone;
  bar.querySelectorAll("[data-rw-phone]").forEach((b) => {
    const on = b.dataset.rwPhone === mode;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  const p1 = bar.querySelector('[data-rw-phone="p1"]');
  const p2 = bar.querySelector('[data-rw-phone="p2"]');
  if (p1) p1.firstChild.textContent = rwPhoneLabel("p1").replace(/\s*\(.*\)\s*$/, "") + " ";
  if (p2) p2.firstChild.textContent = rwPhoneLabel("p2").replace(/\s*\(.*\)\s*$/, "") + " ";
}

async function rwTouch() {
  try { await update(ref(db, `${O}/rewards`), { updatedAt: Date.now(), updatedBy: state.role }); } catch (e) {}
}
async function rwSaveSite(siteId, phone, field, value) {
  if (!state.authOk) { toast("로그인하면 저장할 수 있어요"); return false; }
  if (!siteId || !RW_PHONES.includes(phone)) return false;
  try {
    await set(ref(db, `${O}/rewards/sites/${siteId}/${phone}/${field}`), value);
    await rwTouch();
    return true;
  } catch (err) {
    toast("저장하지 못했어요: " + (err && (err.code || err.message) || "알 수 없는 오류"));
    renderRewards();
    return false;
  }
}

async function rwRemindDone() {
  if (!state.authOk) { toast("로그인하면 저장할 수 있어요"); return; }
  const r = (state.rewards && state.rewards.reminder) || {};
  const days = Number(r.intervalDays) || 5;
  const today = rwDateOnly(rwToday()) || rwToday();
  const next = rwAddDays(today, days);
  if (!next) { toast("다음 확인일을 계산하지 못했어요"); return; }
  try {
    await update(ref(db, `${O}/rewards/reminder`), { lastCheckedAt: today, nextCheckAt: next });
    await rwTouch();
    toast(`확인 완료! 다음 확인일은 ${rwDateLabel(next)}이에요`);
  } catch (err) {
    toast("저장하지 못했어요: " + (err && (err.code || err.message) || "알 수 없는 오류"));
  }
}

const rwPanelEl = $("panel-rewards");
if (rwPanelEl) {
  rwPanelEl.addEventListener("click", async (e) => {
    const ph = e.target.closest("[data-rw-phone]");
    if (ph) {
      state.rewardsPhone = ph.dataset.rwPhone;
      syncRwPhoneBar();
      renderRewardSites();
      return;
    }
    if (e.target.closest("[data-rw-remind]")) { await rwRemindDone(); return; }
    const card = e.target.closest(".rw-card");
    const siteId = card && card.dataset.site;
    const copy = e.target.closest("[data-rw-copy]");
    if (copy && card && siteId) {
      const site = (state.rewards.sites || {})[siteId] || {};
      const phone = state.rewardsPhone === "all" ? "p1" : state.rewardsPhone;
      const code = rwPhoneState(site, phone).myCode;
      if (!code) { toast("먼저 추천인 코드를 입력해 주세요"); return; }
      try { await navigator.clipboard.writeText(code); toast(`${rwPhoneLabel(phone)} 코드를 복사했어요`); }
      catch (err) { toast("복사가 막혀 있어요"); }
      return;
    }
    const chk = e.target.closest("[data-rw-check]");
    if (chk && card && siteId) {
      const phone = state.rewardsPhone === "all" ? "p1" : state.rewardsPhone;
      const ok = await rwSaveSite(siteId, phone, "lastChecked", rwToday());
      if (ok) toast("오늘 확인으로 기록했어요");
      return;
    }
    const linkDel = e.target.closest("[data-rw-link-del]");
    if (linkDel) {
      const row = linkDel.closest(".rw-link");
      const id = row && row.dataset.linkId;
      const title = row && row.querySelector("b") ? row.querySelector("b").textContent : "이 링크";
      if (!id) return;
      if (!window.confirm(`'${title}' 링크를 지울까요?`)) return;
      try {
        await remove(ref(db, `${O}/rewards/links/${id}`));
        await rwTouch();
        toast("링크를 지웠어요");
      } catch (err) { toast("지우지 못했어요"); }
      return;
    }
  });

  rwPanelEl.addEventListener("change", async (e) => {
    const done = e.target.closest("[data-rw-link-done]");
    if (done) {
      const row = done.closest(".rw-link");
      const id = row && row.dataset.linkId;
      if (!id) return;
      try {
        await set(ref(db, `${O}/rewards/links/${id}/done`), !!done.checked);
        await rwTouch();
      } catch (err) { toast("저장하지 못했어요"); renderRewards(); }
      return;
    }
    const el = e.target.closest("[data-rw]");
    if (!el) return;
    const card = el.closest(".rw-card");
    const siteId = card && card.dataset.site;
    if (!siteId || state.rewardsPhone === "all") return;
    const phone = state.rewardsPhone;
    const field = el.dataset.rw;
    let value;
    if (field === "joined") value = !!el.checked;
    else if (field === "balance") value = Math.max(0, Math.round(Number(el.value) || 0));
    else value = String(el.value || "").trim().slice(0, RW_CODE_MAX);
    const ok = await rwSaveSite(siteId, phone, field, value);
    if (ok && field !== "joined") toast("저장했어요");
    if (field === "joined") renderRewards();
  });

  rwPanelEl.addEventListener("focusout", () => {
    if (rwPendingRender) setTimeout(() => renderRewards(), 0);
  });
}

const rwLinkForm = $("rwLinkForm");
if (rwLinkForm) {
  rwLinkForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.authOk) { toast("로그인하면 추가할 수 있어요"); return; }
    const title = ($("rwLinkTitle").value || "").trim();
    const rawUrl = ($("rwLinkUrl").value || "").trim();
    const url = rawUrl && !/^https?:\/\//i.test(rawUrl) ? "https://" + rawUrl.replace(/^\/+/, "") : rawUrl;
    if (!title && !url) { toast("제목이나 주소를 넣어 주세요"); return; }
    if (url && !rwSiteUrl(url)) { toast("http로 시작하는 주소만 넣을 수 있어요"); return; }
    try {
      await push(ref(db, `${O}/rewards/links`), {
        title: title || rwHost(url),
        url: url || "",
        addedBy: state.role,
        at: Date.now(),
        done: false,
      });
      await rwTouch();
      $("rwLinkTitle").value = "";
      $("rwLinkUrl").value = "";
      toast("링크를 추가했어요");
    } catch (err) { toast("추가하지 못했어요: " + (err && (err.code || err.message) || "")); }
  });
}

function renderRole() {
  const label = ROLES[state.role].label;
  const email = state.user?.email || "";
  $("acctRole").textContent = state.authOk ? label : "-";
  $("acctEmail").textContent = email;
  $("kvUid").textContent = state.user?.uid || "-";
  const from = $("memoFrom");
  if (from) from.textContent = "보내는 사람 · " + label;
}

/* 실시간 연결 아이콘 클릭 → 지금 상태와 계정을 토스트로 */
const connBtnEl = $("connBtn");
if (connBtnEl) {
  connBtnEl.onclick = () => {
    const info = connInfo();
    const who = state.authOk
      ? `${ROLES[state.role].label} · ${state.user?.email || "계정 확인 중"}`
      : "로그인 안 됨";
    toast(`${info.icon} ${info.label} — ${who}`);
  };
}

/* ===================== 렌더: 현황 카드 ===================== */
/* v33: '피클 상태' 카드는 화면에서 뺐다. 상태값(state/message)은 그대로 구독해서
   팀 현황판 뱃지와 GPT 문맥(officeContextText)에만 쓴다.
   카드를 되살릴 때는 index.html에 <div id="statusGrid">만 넣으면 아래 statusCard가 다시 그린다. */
function renderStatus(force = false) {
  if (!force && (state.editing.main || state.editing.shop)) return; // 입력 중에는 새 데이터로 덮어쓰지 않음
  const grid = $("statusGrid");
  if (grid) {
    grid.innerHTML = "";
    for (const kind of ["main", "shop"]) grid.appendChild(statusCard(kind));
  }
  renderTeam();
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
    const inp = $("statusGrid")?.querySelector('[data-edit="message"]');
    if (inp) inp.focus();
  };
  return wrap;
}

/* ===================== 렌더: 팀 현황판 ===================== */
/* 보안 프록시 상태 — 키 대신 '프록시가 살아 있는지'만 본다 */
function geminiActive() { return !!state.proxy?.connected; }
function proxyStatus() {
  if (!state.authOk) return { on: false, text: "로그인 필요", cls: "off" };
  if (state.proxy?.connected) return { on: true, text: "활성", cls: "on" };
  if (state.proxy?.error) return { on: false, text: "프록시 오류", cls: "off" };
  return { on: false, text: "연결 확인 중", cls: "" };
}

/* 총괄 팀장 아이콘 (금빛 + 왕관) */
function gptIcon(cls = "") {
  return `<svg class="avatar ${cls}" viewBox="0 0 60 68" aria-hidden="true">
    <defs><linearGradient id="g-gpt-${cls}" x1="0" y1="0" x2=".4" y2="1">
      <stop offset="0" stop-color="#F3D79A"/><stop offset=".55" stop-color="#E0AE63"/><stop offset="1" stop-color="#C98B44"/>
    </linearGradient></defs>
    <ellipse cx="30" cy="63" rx="15" ry="4" fill="#8E6B44" opacity=".16"/>
    <rect x="12" y="4" width="36" height="60" rx="18" fill="url(#g-gpt-${cls})"/>
    <path d="M17 15 l5 5 8 -8 8 8 5 -5 -2 10 h-22 z" fill="#FFF6DE" opacity=".97"/>
    <circle cx="24" cy="33" r="2.2" fill="#4A3520"/><circle cx="36" cy="33" r="2.2" fill="#4A3520"/>
    <path d="M25 40 q5 3.6 10 0" stroke="#4A3520" stroke-width="1.9" fill="none" stroke-linecap="round"/>
    <rect x="18" y="48" width="24" height="6" rx="3" fill="#FFF6DE" opacity=".75"/>
  </svg>`;
}

function memberIcon(m, cls = "") {
  if (m.avatar) return avatar(m.avatar, cls);
  if (m.key === "gpt") return gptIcon(cls);
  return geminiIcon(cls);
}

/* AI 팀 아이콘 (보랏빛 스파클) */
function geminiIcon(cls = "") {
  return `<svg class="avatar ${cls}" viewBox="0 0 60 68" aria-hidden="true">
    <defs><linearGradient id="g-gem-${cls}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8FB4EA"/><stop offset=".5" stop-color="#9C8BE0"/><stop offset="1" stop-color="#E08FC0"/>
    </linearGradient></defs>
    <ellipse cx="30" cy="63" rx="15" ry="4" fill="#8E6B44" opacity=".16"/>
    <rect x="12" y="4" width="36" height="60" rx="18" fill="url(#g-gem-${cls})"/>
    <path d="M30 14 l3.1 9.2 9.2 3.1 -9.2 3.1 -3.1 9.2 -3.1 -9.2 -9.2 -3.1 9.2 -3.1 z" fill="#FFFDF6" opacity=".96"/>
    <circle cx="24" cy="43" r="2.1" fill="#FFF9EC"/><circle cx="36" cy="43" r="2.1" fill="#FFF9EC"/>
    <path d="M26 49 q4 3 8 0" stroke="#FFF9EC" stroke-width="2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

/* v41: 팀 현황판을 6인 1줄 컴팩트 사각형으로 — 데스크톱·390px 모바일 모두 6칸 */
const TEAM_ORDER = ["gpt", "gemini", "gemi", "main", "minit", "muse", "shop"];
function renderTeam() {
  const box = $("teamBoard");
  if (!box) return;
  const members = TEAM.flatMap((g) => g.members);
  const ordered = TEAM_ORDER.map((k) => members.find((m) => m.key === k)).filter(Boolean);
  box.innerHTML = `<div class="desk-row">${ordered.map(deskCard).join("")}</div>`;
  box.querySelectorAll("[data-desk]").forEach((el) => {
    el.onclick = () => {
      const key = el.dataset.desk;
      setChatFilter(key === state.chatFilter ? "" : key);
      showTab("chat", { scroll: false });
      toast(key === state.chatFilter ? `${TEAM_NAME[key]} 대화만 보여요` : "전체 대화를 보여줘요");
    };
  });
}

/* 팀 현황판 얼굴 아바타 — 캐릭터 키(main/shop/gpt/gemini) → 얼굴 크롭 파일(char-*.png에서 머리 부분만 잘라 만든 192px PNG) */
const FACE_IMG = { gpt: "gpt", gemini: "gemini", gemi: "gemini", link: "gemini", main: "etssem", minit: "minit", muse: "muse", shop: "weneed" };

/* ===================== v47.6: 🔗 링크요약 커스텀 아이콘 =====================
   민트→보라 그라데이션 칩 + 검정 체인. 버튼·팝업 제목·대화방 'link' 아바타 3곳이 같은 그림을 쓴다.
   그라데이션 id 는 문서에 하나(lsGrad)만 쓰고 내용이 같아 충돌하지 않는다. */
function linkSummaryIcon(size = 18, cls = "") {
  return `<svg class="ls-icon${cls ? ` ${cls}` : ""}" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false">
    <defs><linearGradient id="lsGrad" x1="3" y1="3" x2="29" y2="29" gradientUnits="userSpaceOnUse">
      <stop stop-color="#5EEAD4"></stop><stop offset="0.55" stop-color="#2DD4BF"></stop><stop offset="1" stop-color="#A78BFA"></stop>
    </linearGradient></defs>
    <rect x="1.6" y="1.6" width="28.8" height="28.8" rx="9" fill="url(#lsGrad)"></rect>
    <g transform="translate(6.6 7.2) scale(0.78)" stroke="#0B1220" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
    </g>
  </svg>`;
}

/* v42.4: 현황판·대화방 얼굴도 시즌(🎄)에 맞춰 바꿔요 */
function faceSrc(name) {
  return `assets/face-${name}${currentXmas() ? "-xmas" : ""}.png?v=${XMAS_VER}`;
}

function deskCard(m) {
  const active = state.chatFilter === m.key;
  const faceName = FACE_IMG[m.key] || m.key;
  const face = faceSrc(faceName);
  const icon = `<span class="desk-face"><img src="${face}" data-face-season="${esc(faceName)}" alt="${esc(m.name)} 얼굴" width="192" height="192" loading="lazy" draggable="false"></span>`;
  let chip = "";
  let dot = `<i class="dot-live"></i>`;
  if (m.proxy) {
    const s = proxyStatus();
    chip = `<span class="desk-state ${s.cls}">${s.text}</span>`;
    dot = `<i class="dot-live ${s.on ? "" : "dot-off"}"></i>`;
  } else {
    const st = state.status?.[m.key]?.state;
    if (STATES.includes(st)) chip = `<span class="desk-state">${st}</span>`;
  }
  return `<button class="desk${active ? " on" : ""}" type="button" data-desk="${m.key}"
      aria-pressed="${active}" title="${esc(m.name)} 대화만 보기">
    ${icon}
    <span class="desk-body">
      <span class="desk-name">${esc(m.name)} ${dot}</span>
      <span class="desk-sub">${esc(m.sub)}</span>
      ${chip}
    </span>
  </button>`;
}

function setChatFilter(key) {
  state.chatFilter = key || "";
  renderTeam();
  renderChat();
}

/* ===================== v42: 채팅 파일 첨부 ===================== */
/* 사진은 R2 에 올려 vision 으로, PDF·문서는 브라우저에서 글을 미리 추출해 함께 보낸다.
   업로드는 Worker `/api/upload` (Firebase ID 토큰) 로만 나가고, 저장 키는 추측할 수 없는 UUID 다. */
const ATTACH_MAX_FILES = 5;
const ATTACH_MAX_BYTES = 15 * 1024 * 1024;
const ATTACH_TEXT_MAX = 6000;
const PDFJS_VERSION = "4.10.38";
const ATTACH_IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
/* v42.2: 오피스 문서 — 브라우저에서 글을 뽑아 함께 보내고, 파일 자체는 R2 에 올려 내려받기 칩으로 남긴다. */
const ATTACH_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const ATTACH_XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ATTACH_PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const ATTACH_HWPX_MIME = "application/haansofthwpx";
const ATTACH_HWP_MIME = "application/x-hwp";
const ATTACH_OFFICE_MIME = new Set([ATTACH_DOCX_MIME, ATTACH_XLSX_MIME, ATTACH_PPTX_MIME, ATTACH_HWPX_MIME, ATTACH_HWP_MIME]);
const JSZIP_VERSION = "3.10.1";
const ATTACH_MIME_BY_EXT = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", txt: "text/plain", log: "text/plain", md: "text/markdown",
  markdown: "text/markdown", csv: "text/csv", json: "application/json",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  hwpx: "application/haansofthwpx",
  hwp: "application/x-hwp",
};

function attachMime(file) {
  const t = String(file?.type || "").toLowerCase();
  if (ATTACH_IMAGE_MIME.has(t) || t === "application/pdf" || t === "application/json") return t;
  if (ATTACH_OFFICE_MIME.has(t)) return t;
  if (t === "text/x-markdown") return "text/markdown";
  if (t.startsWith("text/")) return "text/plain";
  const ext = String(file?.name || "").split(".").pop().toLowerCase();
  return ATTACH_MIME_BY_EXT[ext] || "";
}
function isImageAttachment(mime) { return ATTACH_IMAGE_MIME.has(String(mime || "").toLowerCase()); }
function isOfficeAttachment(mime) { return ATTACH_OFFICE_MIME.has(String(mime || "").toLowerCase()); }
/** 형식 이름 — 대화방 칩에 쓴다. */
function attachmentKind(a) {
  const mime = String(a?.mime || "").toLowerCase();
  const ext = String(a?.name || "").split(".").pop().toLowerCase();
  if (mime === "application/pdf") return "PDF";
  if (mime === ATTACH_DOCX_MIME || ext === "docx") return "DOCX";
  if (mime === ATTACH_XLSX_MIME || ext === "xlsx") return "XLSX";
  if (mime === ATTACH_PPTX_MIME || ext === "pptx") return "PPTX";
  if (mime === ATTACH_HWPX_MIME || ext === "hwpx") return "HWPX";
  if (mime === ATTACH_HWP_MIME || ext === "hwp") return "HWP";
  if (mime === "text/markdown") return "MD";
  if (mime === "text/csv") return "CSV";
  if (mime.startsWith("text/")) return "문서";
  if (mime.includes("json")) return "JSON";
  return "파일";
}
function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${Math.round(v)}B`;
  if (v < 1024 * 1024) return `${Math.round(v / 1024)}KB`;
  if (v < 1024 * 1024 * 1024) {
    const mb = v / 1024 / 1024;
    return `${mb < 10 ? parseFloat(mb.toFixed(2)) : mb.toFixed(1)}MB`;
  }
  const gb = v / 1024 / 1024 / 1024;
  return `${parseFloat(gb.toFixed(gb < 10 ? 2 : 1))}GB`;
}

/* PDF.js 는 필요할 때만 CDN 에서 불러온다(앱 첫 로딩을 무겁게 하지 않는다). */
let pdfjsPromise = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (!pdfjsPromise) {
    pdfjsPromise = import(`https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`)
      .then((mod) => {
        const lib = mod?.getDocument ? mod : mod?.default;
        if (!lib?.getDocument) throw new Error("pdf.js 를 읽지 못했어요");
        const opts = lib.GlobalWorkerOptions || mod.GlobalWorkerOptions;
        if (opts) opts.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;
        window.pdfjsLib = lib;
        return lib;
      })
      .catch((e) => { pdfjsPromise = null; throw e; });
  }
  return pdfjsPromise;
}

async function pdfAttachmentText(file) {
  const lib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await lib.getDocument({ data, disableFontFace: true }).promise;
  const pages = [];
  const limit = Math.min(doc.numPages || 1, 30);
  for (let i = 1; i <= limit; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => it.str || "").join(" "));
    if (pages.join("\n").length > ATTACH_TEXT_MAX) break;
  }
  return pages.join("\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, ATTACH_TEXT_MAX);
}

/* ───────────── v42.2: DOCX·HWPX·XLSX·PPTX 글 추출 ─────────────
   세 형식 모두 ZIP(OOXML·OWPML) 이라 JSZip 하나로 연다. CDN 은 처음 문서를 붙일 때만 부른다.
   추출에 실패해도 파일 업로드·다운로드 칩은 그대로 둔다(글만 건너뜀). */
let jszipPromise = null;
function loadJSZip() {
  if (window.JSZip) return Promise.resolve(window.JSZip);
  if (!jszipPromise) {
    jszipPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://cdn.jsdelivr.net/npm/jszip@${JSZIP_VERSION}/dist/jszip.min.js`;
      s.async = true;
      s.onload = () => (window.JSZip ? resolve(window.JSZip) : reject(new Error("JSZip 을 읽지 못했어요")));
      s.onerror = () => reject(new Error("JSZip 을 불러오지 못했어요"));
      document.head.appendChild(s);
    }).catch((e) => { jszipPromise = null; throw e; });
  }
  return jszipPromise;
}

function decodeXmlEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ""; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)); } catch { return ""; } })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

/** XML 한 덩이에서 문단·표 칸 경계를 살려 글만 남긴다(Word·한글 공통). */
function officeXmlText(xml) {
  let s = String(xml || "");
  s = s.replace(/<(?:\w+:)?tab\b[^>]*\/>/g, "\t");
  s = s.replace(/<(?:\w+:)?br\b[^>]*\/>/g, "\n");
  s = s.replace(/<\/(?:\w+:)?p>/g, "\n");
  s = s.replace(/<\/w:tc>/g, "\t");
  s = s.replace(/<\/w:tr>/g, "\n");
  s = s.replace(/<[^>]*>/g, "");
  s = decodeXmlEntities(s);
  return s
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .slice(0, ATTACH_TEXT_MAX);
}

function zipEntryNumber(name, re) {
  const m = re.exec(name);
  return m ? Number(m[1] || 0) : 0;
}

async function docxAttachmentText(file) {
  const zip = await (await loadJSZip()).loadAsync(await file.arrayBuffer());
  const names = Object.keys(zip.files).filter((n) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(n));
  names.sort((a, b) => (a.endsWith("document.xml") ? -1 : b.endsWith("document.xml") ? 1 : 0));
  const parts = [];
  for (const n of names) {
    const text = officeXmlText(await zip.file(n).async("string")).trim();
    if (text) parts.push(text);
    if (parts.join("\n\n").length > ATTACH_TEXT_MAX) break;
  }
  return parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, ATTACH_TEXT_MAX);
}

async function hwpxAttachmentText(file) {
  const zip = await (await loadJSZip()).loadAsync(await file.arrayBuffer());
  const names = Object.keys(zip.files)
    .filter((n) => /^Contents\/section[^/]*\.xml$/i.test(n))
    .sort((a, b) => zipEntryNumber(a, /section(\d+)/i) - zipEntryNumber(b, /section(\d+)/i));
  const parts = [];
  for (const n of names) {
    const text = officeXmlText(await zip.file(n).async("string")).trim();
    if (text) parts.push(text);
    if (parts.join("\n\n").length > ATTACH_TEXT_MAX) break;
  }
  return parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, ATTACH_TEXT_MAX);
}

async function xlsxAttachmentText(file) {
  const zip = await (await loadJSZip()).loadAsync(await file.arrayBuffer());
  const shared = [];
  const ss = zip.file("xl/sharedStrings.xml");
  if (ss) {
    const xml = await ss.async("string");
    for (const m of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      shared.push(decodeXmlEntities(m[1].replace(/<[^>]*>/g, "")).trim());
    }
  }
  const sheets = Object.keys(zip.files)
    .filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n))
    .sort((a, b) => zipEntryNumber(a, /sheet(\d+)/i) - zipEntryNumber(b, /sheet(\d+)/i));
  const blocks = [];
  for (const n of sheets.slice(0, 12)) {
    const xml = await zip.file(n).async("string");
    const lines = [];
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const c of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const type = /\bt="([^"]+)"/.exec(c[1])?.[1] || "";
        const inner = c[2];
        const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        let val = "";
        if (type === "s") val = shared[Number(raw)] ?? "";
        else if (type === "inlineStr" || raw === undefined) {
          val = decodeXmlEntities((inner.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]*>/g, "")).join(""));
        } else val = decodeXmlEntities(raw);
        const trimmed = String(val).trim();
        if (trimmed) cells.push(trimmed);
      }
      if (cells.length) lines.push(cells.join(" | "));
      if (lines.join("\n").length > ATTACH_TEXT_MAX) break;
    }
    if (lines.length) blocks.push(`[시트${blocks.length + 1}]\n${lines.join("\n")}`);
    if (blocks.join("\n\n").length > ATTACH_TEXT_MAX) break;
  }
  return blocks.join("\n\n").trim().slice(0, ATTACH_TEXT_MAX);
}

async function pptxAttachmentText(file) {
  const zip = await (await loadJSZip()).loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
    .sort((a, b) => zipEntryNumber(a, /slide(\d+)/i) - zipEntryNumber(b, /slide(\d+)/i));
  const blocks = [];
  for (const n of slides.slice(0, 30)) {
    const xml = await zip.file(n).async("string");
    const lines = [];
    for (const p of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
      const line = decodeXmlEntities((p[1].match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g) || []).map((t) => t.replace(/<[^>]*>/g, "")).join("")).trim();
      if (line) lines.push(line);
    }
    if (lines.length) blocks.push(`[슬라이드 ${blocks.length + 1}]\n${lines.join("\n")}`);
    if (blocks.join("\n\n").length > ATTACH_TEXT_MAX) break;
  }
  return blocks.join("\n\n").trim().slice(0, ATTACH_TEXT_MAX);
}

async function extractAttachmentText(item) {
  const mime = String(item.mime || "").toLowerCase();
  try {
    if (mime === "application/pdf") item.extractedText = await pdfAttachmentText(item.file);
    else if (mime === ATTACH_DOCX_MIME) item.extractedText = await docxAttachmentText(item.file);
    else if (mime === ATTACH_HWPX_MIME) item.extractedText = await hwpxAttachmentText(item.file);
    else if (mime === ATTACH_XLSX_MIME) item.extractedText = await xlsxAttachmentText(item.file);
    else if (mime === ATTACH_PPTX_MIME) item.extractedText = await pptxAttachmentText(item.file);
    else item.extractedText = String(await item.file.text()).replace(/\r\n/g, "\n").trim().slice(0, ATTACH_TEXT_MAX);
    if (!item.extractedText) item.error = "글을 찾지 못함";
  } catch (e) {
    /* 스캔본·암호 걸린 PDF·깨진 압축 등 — 파일 자체는 그대로 올리고 글 추출만 건너뛴다 */
    item.error = "글 추출 실패";
  }
  return item;
}

/* 사진은 올리기 전에 한 번 줄인다 — 긴 변 1,600px·JPEG 82%. R2 용량·전송량·vision 토큰을 아긴다.
   이미 작은 사진과 GIF(움직임)는 그대로 둔다. */
async function compressImageAttachment(item) {
  const f = item.file;
  if (item.mime === "image/gif" || f.size <= 400 * 1024) return item;
  try {
    const bitmap = await createImageBitmap(f);
    const max = 1600;
    const scale = Math.min(1, max / Math.max(bitmap.width || 1, bitmap.height || 1));
    const w = Math.max(1, Math.round((bitmap.width || 1) * scale));
    const h = Math.max(1, Math.round((bitmap.height || 1) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (bitmap.close) bitmap.close();
    if (!blob || blob.size >= f.size) return item;
    const base = item.name.replace(/\.[^.]+$/, "") || "photo";
    item.file = new File([blob], `${base}.jpg`, { type: "image/jpeg" });
    item.name = item.file.name;
    item.mime = "image/jpeg";
    item.size = blob.size;
    item.compressed = true;
  } catch (e) {
    /* 캔버스를 못 쓰는 브라우저는 원본 그대로 */
  }
  return item;
}

function renderAttachTray() {
  const tray = $("attachTray");
  if (!tray) return;
  const list = state.pendingFiles;
  if (!list.length) {
    tray.hidden = true;
    tray.innerHTML = "";
    return;
  }
  tray.hidden = false;
  tray.innerHTML = list.map((p) => {
    const img = isImageAttachment(p.mime) && p.preview
      ? `<img class="att-thumb" src="${esc(p.preview)}" alt="">`
      : `<span class="att-ico" aria-hidden="true">${p.mime === "application/pdf" ? "📄" : isImageAttachment(p.mime) ? "🖼" : isOfficeAttachment(p.mime) ? "📑" : "📃"}</span>`;
    const note = p.busy ? (isImageAttachment(p.mime) ? "최적화 중…" : "글 추출 중…")
      : p.error ? p.error
        : p.extractedText ? "글 추출됨"
          : p.downloadOnly ? "다운로드용"
            : p.compressed ? "최적화됨" : "";
    return `<span class="att-chip">
      ${img}
      <span class="att-meta"><b title="${esc(p.name)}">${esc(p.name)}</b><span>${fmtBytes(p.size)}${note ? ` · ${esc(note)}` : ""}</span></span>
      <button type="button" class="att-x" data-att-remove="${p.key}" title="첨부 취소" aria-label="첨부 취소">✕</button>
    </span>`;
  }).join("");
}

function addPendingFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  let added = 0;
  for (const f of files) {
    if (state.pendingFiles.length >= ATTACH_MAX_FILES) {
      toast(`첨부는 한 번에 ${ATTACH_MAX_FILES}개까지예요`);
      break;
    }
    const mime = attachMime(f);
    if (!mime) { toast(`${f.name}: 사진·PDF·문서(DOCX·HWPX·HWP·XLSX·PPTX)·TXT·MD·CSV·JSON 만 붙일 수 있어요`); continue; }
    if (f.size > ATTACH_MAX_BYTES) { toast(`${f.name}: 15MB 가 넘어 붙일 수 없어요`); continue; }
    const item = {
      key: `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      file: f,
      name: f.name || "첨부파일",
      mime,
      size: f.size || 0,
      preview: isImageAttachment(mime) ? URL.createObjectURL(f) : "",
      extractedText: "",
      error: "",
      busy: false,
      /* 한글(.hwp)은 브라우저에서 글을 뽑을 수 없다 — 올리고 내려받기 칩으로만 남긴다. */
      downloadOnly: mime === ATTACH_HWP_MIME,
      task: null,
    };
    state.pendingFiles.push(item);
    added += 1;
    if (mime === "application/pdf" || mime === ATTACH_DOCX_MIME || mime === ATTACH_HWPX_MIME
      || mime === ATTACH_XLSX_MIME || mime === ATTACH_PPTX_MIME || mime.startsWith("text/") || mime === "application/json") {
      item.busy = true;
      item.task = extractAttachmentText(item).finally(() => { item.busy = false; renderAttachTray(); });
    } else if (isImageAttachment(mime) && mime !== "image/gif" && f.size > 400 * 1024) {
      item.busy = true;
      item.task = compressImageAttachment(item).finally(() => { item.busy = false; renderAttachTray(); });
    }
  }
  renderAttachTray();
  if (added) hideChatNotice();
}

function clearPendingFiles() {
  state.pendingFiles.forEach((p) => { if (p.preview) URL.revokeObjectURL(p.preview); });
  state.pendingFiles = [];
  renderAttachTray();
}

/** R2 업로드 + 메시지에 실을 메타데이터. 업로드가 실패해도 글 추출분은 살려 보낸다. */
async function uploadPendingFiles(items) {
  const out = [];
  for (const item of items) {
    if (item.task && item.busy) { try { await item.task; } catch (e) {} }
    const meta = { name: item.name, mime: item.mime, size: item.size };
    if (item.extractedText) meta.extractedText = item.extractedText;
    try {
      const form = new FormData();
      form.append("file", item.file, item.name);
      const data = await proxyJson(await proxyFetch("/api/upload", { method: "POST", form, timeoutMs: 60000 }));
      meta.id = data.id;
      meta.url = data.url;
      meta.name = data.name || meta.name;
      meta.mime = data.mime || meta.mime;
      meta.size = Number(data.size) || meta.size;
    } catch (e) {
      meta.uploadError = String(e?.message || e).slice(0, 120);
    }
    out.push(meta);
  }
  return out;
}

/* 첨부 렌더링 — 사진은 썸네일(누르면 크게 보기), 영상은 재생기 + 저장 버튼, PDF·문서는 이름·크기·내려받기 칩 */
function chatAttachmentsHtml(list, opts = {}) {
  if (!Array.isArray(list) || !list.length) return "";
  const saveable = opts.saveable === true;
  /* v47.4: 인스타·스레드 영상(video/mp4) — 말풍선에서 바로 재생 + 🎬 영상 저장 버튼 */
  const vids = list.filter((a) => a && a.url && /^video\//i.test(String(a.mime || "")));
  const rest = list.filter((a) => !(a && a.url && /^video\//i.test(String(a.mime || ""))));
  const imgs = rest.filter((a) => a && a.url && isImageAttachment(a.mime));
  const docs = rest.filter((a) => a && !(a.url && isImageAttachment(a.mime)));
  const thumbs = imgs.map((a, i) => {
    const dl = `${a.url}${String(a.url).includes("?") ? "&" : "?"}dl=1`;
    return `<span class="chat-thumb-wrap">
      <button type="button" class="chat-thumb" data-zoom="${esc(a.url)}" data-zoom-name="${esc(a.name || "사진")}" title="${esc(a.name || "사진")} 크게 보기" aria-label="${esc(a.name || "사진")} 크게 보기">
        <img src="${esc(a.url)}" alt="${esc(a.name || `첨부 사진 ${i + 1}`)}" loading="lazy" decoding="async">
      </button>
      ${saveable ? `<a class="chat-thumb-save" href="${esc(dl)}" target="_blank" rel="noopener noreferrer" download="${esc(a.name || "사진.jpg")}" title="원본 사진 저장">⬇</a>` : ""}
    </span>`;
  }).join("");
  const files = docs.map((a) => {
    const name = esc(a.name || "첨부파일");
    const size = a.size ? ` · ${fmtBytes(a.size)}` : "";
    const kind = attachmentKind(a);
    if (!a.url) {
      return `<span class="chat-file off" title="${name} — 업로드되지 않아 링크가 없어요">📎 <b>${name}</b><span>${kind}${size}${a.extractedText ? " · 글만 전달" : " · 전송 실패"}</span></span>`;
    }
    const dl = `${a.url}${String(a.url).includes("?") ? "&" : "?"}dl=1`;
    return `<a class="chat-file" href="${esc(dl)}" target="_blank" rel="noopener noreferrer" download title="${name} 내려받기">📎 <b>${name}</b><span>${kind}${size} · 내려받기</span></a>`;
  }).join("");
  const vfiles = vids.map((a) => {
    const name = esc(a.name || "영상.mp4");
    const size = a.size ? ` <span class="chat-vsize">${fmtBytes(a.size)}</span>` : "";
    const dl = `${a.url}${String(a.url).includes("?") ? "&" : "?"}dl=1`;
    return `<div class="chat-video">
      <video src="${esc(a.url)}" controls playsinline preload="metadata" controlslist="nodownload"></video>
      <a class="chat-save" href="${esc(dl)}" target="_blank" rel="noopener noreferrer" download="${name}" title="${name} 내려받기">🎬 영상 저장${size}</a>
    </div>`;
  }).join("");
  return `<div class="chat-atts">${thumbs}${vfiles}${files}</div>`;
}

function openLightbox(url, name) {
  const box = $("lightbox");
  const img = $("lightboxImg");
  if (!box || !img || !url) return;
  img.src = url;
  img.alt = name || "첨부 사진";
  box.hidden = false;
  document.documentElement.classList.add("lb-open");
}
function closeLightbox() {
  const box = $("lightbox");
  const img = $("lightboxImg");
  if (box) box.hidden = true;
  if (img) img.removeAttribute("src");
  document.documentElement.classList.remove("lb-open");
}

/* ===================== 렌더: 활동·대화 ===================== */
function chatMessages() {
  return Object.entries(state.chat || {})
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}
function chatSenderKind(m) {
  if (m.sender === "gemi") return "gemi";
  if (m.sender === "gemini") return "gemini";
  if (m.sender === "gpt") return "gpt";
  if (m.sender === "shop") return "shop";
  if (m.sender === "minit") return "minit";
  if (m.sender === "muse") return "muse";
  if (m.sender === "link") return "link";
  return "main";
}
function chatMatches(m, key) {
  if (!key) return true;
  if (chatSenderKind(m) === key) return true;
  if (!Array.isArray(m.mentions)) return false;
  if (m.mentions.includes(TEAM_NAME[key])) return true;
  /* v46.1: @제미-클로드 도 제미(gemi) 멤버 필터에 포함 */
  return key === "gemi" && m.mentions.includes("제미-클로드");
}
/* ===================== v47.8: 메시지 가독성 포맷터 =====================
   AI 답변이 한 덩어리로 쏟아져도 읽히게 만든다. (chat.html 의 동일 함수와 같은 규칙)
   1) URL 은 플레이스홀더로 먼저 보호한다 — 아래 단계가 링크 안쪽을 건드리지 않는다.
   2) 120자 이상 긴 줄에 문장 중간으로 붙어 나온 항목 기호(①②③④⑤ • ■ ▪) 앞에 줄바꿈을 넣는다.
   3) 그래도 150자 이상 줄바꿈 없이 이어진 한 줄은 문장 2개 단위로 빈 줄(단락)을 넣는다.
      — v47.8·4.5 같은 소수점·버전 숫자와 목록 번호(1. 2.)는 문장 끝으로 보지 않는다.
   이스케이프와 **텍스트** → <strong> 변환은 부른 쪽(chatTextHtml)이 한다. */
function formatReadableText(text = "") {
  const urls = [];
  let s = String(text || "").replace(/https?:\/\/[^\s<>"']+/g, (u) => `\u0001${urls.push(u) - 1}\u0001`);

  /* 2) 항목 기호 줄 분리 — 긴 줄에서만, 줄 맨 앞에 이미 있는 기호는 그대로 둔다 */
  s = s.split("\n").map((line) => {
    if (line.length < 120) return line;
    return line.replace(/([ \t]*)([①-⑤•■▪])[ \t]?/g, (m, pre, mark, off) => (off === 0 ? m : `\n${mark} `));
  }).join("\n");

  /* 3) 150자 이상 한 줄은 문장 2개마다 빈 줄 단락으로 나눈다 */
  s = s.split("\n").map((line) => {
    if (line.length < 150) return line;
    const cuts = [];
    const re = /[.?!](?=\s)/g;
    let m;
    while ((m = re.exec(line))) {
      const i = m.index;
      /* 숫자 뒤 마침표는 문장 끝이 아니다 — 소수점·버전(v47.8, 4.5), 목록 번호(1. 2.) */
      if (line[i] === "." && /\d/.test(line[i - 1] || "")) continue;
      cuts.push(i + 1);
    }
    if (cuts.length < 2) return line;
    let out = "";
    let prev = 0;
    cuts.forEach((c, idx) => {
      if ((idx + 1) % 2 === 0 && idx < cuts.length - 1) {
        out += `${line.slice(prev, c).trim()}\n\n`;
        prev = c;
      }
    });
    return out + line.slice(prev).trim();
  }).join("\n");

  /* 보호해 둔 URL 복원 */
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => urls[Number(i)] ?? "");
}

function chatTextHtml(text) {
  return esc(formatReadableText(text))
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/@(전체|엣셈|위닛|미닛|뮤즈|제미나이|제미-클로드|제미|GPT|gpt)/g, '<span class="mention">@$1</span>');
}

/* 대화방 스크롤 — 새로고침·데이터 갱신·탭 전환 뒤에도 항상 맨 아래(최신) */
function scrollChatBottom() {
  const feed = $("chatFeed");
  if (!feed) return;
  feed.scrollTop = feed.scrollHeight;
}
function scrollChatBottomSoon() {
  scrollChatBottom();
  requestAnimationFrame(() => {
    scrollChatBottom();
    requestAnimationFrame(scrollChatBottom);
  });
  setTimeout(scrollChatBottom, 160); // 폰트·레이아웃이 늦게 잡히는 경우 한 번 더
}

function renderChat() {
  const feed = $("chatFeed");
  if (!feed) return;
  const all = chatMessages();
  const list = state.chatFilter ? all.filter((m) => chatMatches(m, state.chatFilter)) : all;

  const bar = $("chatFilterbar");
  if (bar) {
    const name = state.chatFilter ? TEAM_NAME[state.chatFilter] : "";
    bar.innerHTML = `<button class="chat-all${state.chatFilter ? "" : " on"}" type="button" data-all>전체</button>`
      + (state.chatFilter
        ? `<span class="fl"><b>${name}</b> 대화만 보는 중</span>`
        : `<span class="fl">${all.length ? `메시지 ${all.length}개` : "아직 대화가 없어요"}</span>`);
    const allBtn = bar.querySelector("[data-all]");
    if (allBtn) allBtn.onclick = () => setChatFilter("");
  }

  if (!list.length) {
    feed.innerHTML = `<div class="chat-empty">${state.chatFilter
      ? `${TEAM_NAME[state.chatFilter]} 관련 대화가 아직 없어요.`
      : "첫 메시지를 남겨 보세요.<br>@엣셈 · @위닛 · @미닛 · @뮤즈 · @제미나이 · @제미 · @제미-클로드 · @GPT 를 부를 수 있어요."}</div>`;
    return;
  }

  feed.innerHTML = list.map(chatRow).join("");
  feed.querySelectorAll("[data-chat-del]").forEach((b) => {
    b.onclick = () => deleteChat(b.dataset.chatDel);
  });
  scrollChatBottomSoon();
}

function chatRow(m) {
  const kind = chatSenderKind(m);
  const name = m.senderName || TEAM_NAME[kind];
  /* v34: 채팅 말풍선 앞 아이콘도 팀 현황판과 같은 캐릭터 얼굴 크롭
     v40: 미닛 얼굴(face-minit.png)까지 5인 전원 캐릭터 얼굴로 표시한다.
     v41: 뮤즈 얼굴(face-muse.png)까지 6인 전원 캐릭터 얼굴로 표시한다. */
  const faceFile = FACE_IMG[kind];
  /* v47.6: 'link'(링크요약)는 캐릭터 얼굴 대신 커스텀 SVG 아바타 */
  const icon = kind === "link"
    ? `<span class="chat-face chat-face-link" title="링크요약 · 자동 요약">${linkSummaryIcon(30)}</span>`
    : (faceFile
      ? `<span class="chat-face" aria-hidden="true"><img src="${faceSrc(faceFile)}" data-face-season="${faceFile}"
      alt="" width="192" height="192" loading="lazy" draggable="false"></span>`
      : `<span class="chat-face face-mono" aria-hidden="true">${esc((name || "?").slice(0, 1))}</span>`);
  const tag = m.sender === "gpt" ? "총괄 팀장"
    : m.sender === "gemi" ? (m.roleBadge || (m.model === GEMI_CLAUDE_MODEL ? GEMI_CLAUDE_BADGE : "AI 팀 · Pro"))
    : m.sender === "gemini" ? "AI 팀"
    : m.sender === "link" ? "자동 요약"
    : m.sender === "main_pickle" ? "자동 응답"
    : m.sender === "shop" ? "가게"
    : m.sender === "minit" ? "이벤트"
    : m.sender === "muse" ? "쇼핑" : "메인";
  const mine = (m.sender === "main" && state.role === "main")
    || (m.sender === "shop" && state.role === "shop")
    || (m.sender === "minit" && state.role === "minit")
    || (m.sender === "muse" && state.role === "muse");
  const when = m.at ? timeLabel(m.at) : "";
  return `<div class="chat-msg${mine ? " mine" : ""}" data-sender="${kind}">
    ${icon}
    <div class="chat-bubble">
      <div class="chat-head">
        <b>${esc(name)}</b><span class="chat-tag">${tag}</span><span>${when}</span>
        <button class="mini del" data-chat-del="${m.id}" title="메시지 삭제" aria-label="메시지 삭제">✕</button>
      </div>
      <div class="chat-text">${chatTextHtml(m.text)}</div>
      ${chatAttachmentsHtml(m.attachments, { saveable: kind === "link" })}
      ${chatMemoryChip(m.memory)}
    </div>
  </div>`;
}

/* v36: GPT 답변 아래에 작게 붙는 장기기억 적용 배지 */
function chatMemoryChip(mem) {
  if (!mem || typeof mem !== "object") return "";
  const g = mem.grades || {};
  const conflicts = Array.isArray(mem.conflicts) ? mem.conflicts.length : Number(mem.conflicts || 0);
  const write = mem.write || null;
  const chips = [`<span class="mem-chip">기억 S${Number(g.S || 0)} · A${Number(g.A || 0)} · B${Number(g.B || 0)}</span>`];
  if (conflicts) chips.push(`<span class="mem-chip warn">⚠ 충돌 ${conflicts}</span>`);
  if (write && write.written) chips.push(`<span class="mem-chip learn">${write.deduped ? "학습 후보 누적 +1" : "학습 후보 저장"}</span>`);
  else if (write && write.reason === "existing_confirmed_untouched") chips.push(`<span class="mem-chip">확정 기억 유지</span>`);
  if (mem.writeOk === false) chips.push(`<span class="mem-chip warn">기억 저장 실패</span>`);
  return `<div class="chat-mem">${chips.join("")}</div>`;
}

function parseMentions(text) {
  /* v45.0: `제미나이` 를 `제미` 보다 앞에 둔다 — `@제미나이` 가 `@제미` 로 중복 매칭되지 않게
     v46.1: `제미-클로드` 도 `제미` 보다 앞에 둔다 — `@제미-클로드` 가 `@제미` 로 중복 매칭되지 않게 */
  const found = String(text).match(/@(전체|엣셈|위닛|미닛|뮤즈|제미나이|제미-클로드|제미|gpt)/gi) || [];
  /* @gpt·@Gpt 처럼 써도 멘션 이름은 GPT 하나로 맞춘다 */
  return [...new Set(found.map((s) => {
    const name = s.slice(1);
    return name.toLowerCase() === "gpt" ? "GPT" : name;
  }))];
}

function insertMention(tag) {
  const ta = $("chatText");
  if (!ta) return;
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? start;
  const before = ta.value.slice(0, start);
  const after = ta.value.slice(end);
  const gap = before && !/\s$/.test(before) ? " " : "";
  const ins = gap + tag + " ";
  ta.value = before + ins + after;
  const pos = before.length + ins.length;
  ta.focus();
  ta.setSelectionRange(pos, pos);
}

function showChatNotice(msg) {
  const n = $("chatNotice");
  if (!n) return;
  n.hidden = false;
  n.innerHTML = `<span>${esc(msg)}</span><button class="btn tiny ghost" type="button" id="chatNoticeSettings">⚙ 설정 열기</button>`;
  const b = $("chatNoticeSettings");
  if (b) b.onclick = openSettings;
}
function hideChatNotice() {
  const n = $("chatNotice");
  if (n) n.hidden = true;
}

async function deleteChat(id) {
  const m = state.chat[id];
  if (!m) return;
  if (!confirm("이 메시지를 지울까요?")) return;
  try {
    await remove(ref(db, `${O}/chat/${id}`));
    toast("메시지를 지웠어요");
  } catch (e) {
    const code = String(e?.code || e?.message || "");
    if (/permission[-_]?denied/i.test(code)) toast("AI가 쓴 이력은 지울 수 없어요 (대화 기록 보호)");
    else toast("삭제 실패: " + code);
  }
}

$("chatChips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mention]");
  if (!b) return;
  insertMention(b.dataset.mention);
});

/* v42: 📎 첨부 — 파일 선택·미리보기 취소·사진 확대·끌어다 놓기 */
if ($("attachBtn")) {
  $("attachBtn").onclick = () => $("attachInput")?.click();
}
if ($("attachInput")) {
  $("attachInput").addEventListener("change", (e) => {
    addPendingFiles(e.target.files);
    e.target.value = ""; /* 같은 파일을 다시 고를 수 있게 비운다 */
  });
}
if ($("attachTray")) {
  $("attachTray").addEventListener("click", (e) => {
    const b = e.target.closest("[data-att-remove]");
    if (!b) return;
    const key = b.dataset.attRemove;
    const hit = state.pendingFiles.find((p) => p.key === key);
    if (hit?.preview) URL.revokeObjectURL(hit.preview);
    state.pendingFiles = state.pendingFiles.filter((p) => p.key !== key);
    renderAttachTray();
  });
}
if ($("chatForm")) {
  $("chatForm").addEventListener("dragover", (e) => { e.preventDefault(); });
  $("chatForm").addEventListener("drop", (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    addPendingFiles(e.dataTransfer.files);
  });
}
$("chatText").addEventListener("paste", (e) => {
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length) return;
  e.preventDefault();
  addPendingFiles(files);
});
if ($("chatFeed")) {
  $("chatFeed").addEventListener("click", (e) => {
    const z = e.target.closest("[data-zoom]");
    if (z) openLightbox(z.dataset.zoom, z.dataset.zoomName);
  });
}
if ($("lightbox")) {
  $("lightbox").addEventListener("click", (e) => {
    if (e.target.closest("[data-lb-close]") || e.target.id === "lightbox") closeLightbox();
  });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("lightbox") && !$("lightbox").hidden) closeLightbox();
});

/* v44.4: Enter = 줄바꿈(기본 동작) · Shift+Enter = 전송
   한글 IME 조합 중(isComposing · keyCode 229)에는 건드리지 않는다 */
$("chatText").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
  if (!e.shiftKey) return; /* Enter는 preventDefault 없이 그대로 두어 줄바꿈 */
  e.preventDefault();
  $("chatForm").requestSubmit();
});

$("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const ta = $("chatText");
  const text = ta.value.trim();
  const pending = state.pendingFiles.slice();
  if (!text && !pending.length) return ta.focus();
  const btn = $("chatSend");
  btn.disabled = true;
  const mentions = parseMentions(text);
  /* v39: 이벤트 피클(미닛) 계정으로 로그인해도 자기 이름으로 말한다
     v41: 쇼핑 피클(뮤즈) 계정도 같다 */
  const kind = ["shop", "minit", "muse"].includes(state.role) ? state.role : "main";
  try {
    let attachments = [];
    if (pending.length) {
      showChatNotice(`첨부 ${pending.length}개를 올리는 중이에요…`);
      attachments = await uploadPendingFiles(pending);
      const failed = attachments.filter((a) => !a.url);
      clearPendingFiles();
      if (failed.length && attachments.length === failed.length) {
        toast("첨부 업로드에 실패했어요 · 글 추출분만 함께 보냅니다");
      }
    }
    const r = push(ref(db, `${O}/chat`));
    const payload = {
      sender: kind,
      senderName: TEAM_NAME[kind],
      text: text.slice(0, 600),
      mentions,
      at: Date.now(),
      source: "user",
    };
    if (attachments.length) payload.attachments = attachments;
    await set(r, payload);
    ta.value = "";
    hideChatNotice();
    /* v47.4: 인스타·스레드 링크 — 다른 팀원 @ 없이 URL 만 보내면 자동 추출(요약/영상 저장) */
    const social = planSocialLink(text, mentions);
    if (social) queueSocial(social);
    /* v44.9 → v47.7: 사용자 메시지는 hop 0에서 시작한다 (req.hop 없음 = 0).
       멘션 답글 호출은 링크 팝업 후속 질문과 같이 쓴다. */
    dispatchMentionReplies(text, r.key, attachments);
    toast("전송 실패: " + (err?.code || err?.message || ""));
  } finally {
    btn.disabled = false;
    ta.focus();
  }
});

/* ===================== v47.4: 인스타·스레드 링크 자동 요약·영상 저장 =====================
   · URL 이 있고 @요약·@저장 이 있거나 다른 팀원 @ 멘션이 없을 때만 자동으로 돌린다.
   · @저장 = 영상 모드(video), @요약(기본) = 요약 모드(summary).
   · 결과는 '/office/chat' 에 sender "link" · source "ai" 로 저장한다(새 메시지 생성은 규칙상 허용,
     sender "link" 는 팀원 사칭이 아니라 화면에서 '🔗 링크요약 · 자동 요약'으로 구분해 보인다).
   · 영상이 있으면 attachments 에 {mime:"video/mp4", url:R2} 로 들어가고 대화방에 🎬 영상 저장 버튼이 붙는다. */
const SOCIAL_URL_RE = /https?:\/\/(?:www\.|m\.|music\.)?(?:instagram\.com|instagr\.am|threads\.com|threads\.net|youtube\.com|youtu\.be)\/[^\s"'<>]+/i;
const SOCIAL_TEAM_NAMES = ["전체", "엣셈", "위닛", "미닛", "뮤즈", "GPT", "gpt", "제미나이", "제미-클로드", "제미"];

function planSocialLink(text, mentions) {
  const raw = String(text || "");
  const found = raw.match(SOCIAL_URL_RE);
  if (!found) return null;
  const url = found[0].replace(/[),.;!?]+$/, "");
  const list = Array.isArray(mentions) ? mentions : parseMentions(raw);
  if (list.some((n) => SOCIAL_TEAM_NAMES.includes(n))) return null;
  return { url, mode: /@(저장|영상|video|mp4)/i.test(raw) ? "video" : "summary" };
}

function socialPlatformLabel(platform) {
  if (platform === "instagram") return "인스타그램";
  if (platform === "youtube") return "유튜브";
  return "스레드";
}

function socialChatText(data, plan) {
  const list = socialAttachments(data);
  const hasVideo = list.some((a) => /^video\//i.test(a.mime));
  const imgCount = list.filter((a) => /^image\//i.test(a.mime)).length;
  const head = hasVideo
    ? "🎬 영상 저장"
    : (plan.mode === "video" && imgCount ? `🖼️ 이미지 ${imgCount}장 저장` : "📥 링크 요약");
  const body = String(data.summary || "").trim();
  const tail = `\n원본: ${plan.url}`;
  const limit = 2200 - tail.length;
  return `${head} · ${socialPlatformLabel(data.platform)}\n${body.length > limit ? body.slice(0, limit) + "…" : body}${tail}`;
}

/* v47.6: 응답의 attachments 배열(또는 단일 attachment) → /office/chat 첨부 모양(영상 1개 또는 사진 최대 8장) */
function socialAttachments(data) {
  const raw = Array.isArray(data?.attachments) && data.attachments.length
    ? data.attachments
    : (data?.attachment ? [data.attachment] : []);
  return raw.filter((a) => a && a.url).slice(0, 8).map((a, i) => {
    const isVideoMime = /^video\//i.test(String(a.mime || ""));
    const name = a.name || (isVideoMime ? "social.mp4" : `이미지-${i + 1}.jpg`);
    const mime = a.mime || (/\.mp4$/i.test(name) ? "video/mp4" : "image/jpeg");
    return { id: a.id || "", url: a.url, name, mime, size: Number(a.size) || 0 };
  });
}

function queueSocial(plan) {
  state.socialChain = state.socialChain.then(() => runSocialSummary(plan)).catch(() => {});
}

/* v47.7: 글에 불린 팀원에게 답글을 시킨다 — 보낸 메시지·링크 팝업 후속 질문이 같이 쓴다.
   · 사용자 글이므로 hop 0 → @제미·@제미-클로드는 한 메시지에서 같이 불렸을 때만 dualPair. */
function dispatchMentionReplies(text, id, attachments = []) {
  const mentions = parseMentions(text);
  const req = { id, text: String(text || "").slice(0, 600), attachments };
  /* v43.2: @전체로 부른 협업 논의에도 팀장 GPT가 참여한다 */
  if (mentions.includes("제미나이") || mentions.includes("전체")) queueGemini(req);
  if (mentions.includes("GPT") || mentions.includes("전체")) queueGpt(req);
  /* v47.2: @제미·@제미-클로드(또는 @전체)를 같이 부르면 두 제미가 서로를 다시 부르지 않게 표시한다 */
  const gemiDualPair = mentions.includes("전체") || (mentions.includes("제미") && mentions.includes("제미-클로드"));
  if (mentions.includes("제미-클로드")) queueGemi({ ...req, model: GEMI_CLAUDE_MODEL, dualPair: gemiDualPair });
  if (mentions.includes("제미") || mentions.includes("전체")) queueGemi({ ...req, dualPair: gemiDualPair });
}

async function runSocialSummary(plan) {
  if (!state.authOk) { toast("로그인한 뒤에 링크를 요약할 수 있어요"); return; }
  const videoMode = plan.mode === "video";
  /* v47.7: 링크 팝업에서 적은 후속 질문 — 정상 요약이면 Worker 가 카드 뒤에 직렬로 올린다. */
  const followupText = String(plan.followupText || "").trim().slice(0, 500);
  showChatNotice(videoMode ? "📥 인스타/스레드/유튜브 미디어(영상·사진)를 저장하는 중..." : "📥 인스타/스레드/유튜브 내용 추출 중...");
  try {
    const body = { url: plan.url, mode: plan.mode };
    if (followupText) {
      body.followupText = followupText;
      body.senderName = TEAM_NAME["main"];
    }
    const data = await proxyJson(await proxyFetch("/api/social-summary", {
      method: "POST",
      body,
      timeoutMs: 170000,
    }));
    const list = socialAttachments(data);
    const fallback = data?.meta?.fallback === true;
    /* v47.7: Worker 가 카드까지 직접 쓴 경우(`cardPosted`)에는 또 쓰지 않는다(중복 방지) */
    if (data?.cardPosted !== true) {
      const payload = {
        sender: "link",
        senderName: "🔗 링크요약",
        text: socialChatText(data, plan).slice(0, 2399),
        mentions: [],
        pingpongHop: 2,
        source: "ai",
        at: Date.now(),
        linkUrl: plan.url,
        linkMode: plan.mode,
        /* v47.7: 폴백 카드는 다음에 같은 링크를 다시 요약하게 한다(재사용 금지 표시) */
        linkFallback: fallback,
      };
      if (list.length) payload.attachments = list;
      await set(push(ref(db, `${O}/chat`)), payload);
    }
    const hasVideo = list.some((a) => /^video\//i.test(a.mime));
    const imgCount = list.filter((a) => /^image\//i.test(a.mime)).length;
    if (data?.followupPosted === true) {
      /* 후속 질문은 Worker 가 이미 올렸다 — 이 창에서 @ 로 부른 팀원 답글만 이어서 시킨다 */
      dispatchMentionReplies(followupText, data.followupId || "");
      toast(data?.deduped
        ? "이미 요약된 링크라 후속 질문만 보냈어"
        : (videoMode ? "✅ 미디어 저장 + 후속 질문 전송 완료" : "✅ 링크 요약 + 후속 질문 전송 완료"));
    } else if (followupText && data?.followupSkippedReason) {
      const why = data.followupSkippedReason;
      toast((fallback ? "⚠️ 폴백 요약이라 후속 질문은 보내지 않았어" : `링크는 저장했고 후속 질문은 건너뛰었어 (${why})`).slice(0, 60));
    } else if (data?.deduped === true) {
      /* v59: Worker 가 정규화 URL 이 같은 정상 요약 카드를 재사용했다 */
      toast("이미 요약된 링크야 (기존 카드 재사용)");
    } else {
      toast(hasVideo
        ? "🎬 영상 저장 완료"
        : (imgCount ? `🖼️ 이미지 ${imgCount}장 저장 완료` : (videoMode ? "✅ 미디어 저장 완료" : "✅ 링크 요약 완료")));
    }
  } catch (err) {
    toast("링크 추출 실패: " + (err?.message || err?.code || "알 수 없는 오류"));
  } finally {
    hideChatNotice();
  }
}

/* ===================== v47.5 → v47.6: 🔗 링크요약 버튼·입력 팝업 =====================
   · 인스타·스레드 주소만 받고 [📥 미디어 저장]=video · [📝 요약하기]=summary 로
     기존 runSocialSummary(/api/social-summary → /office/chat sender "link") 를 그대로 탄다.
   · 일반 입력창에 URL 만 보내거나 @요약·@저장 을 치는 기존 폴백은 그대로 남긴다. */
const LINK_HOST_RE = /^(?:[a-z0-9-]+\.)*(?:instagram\.com|instagr\.am|threads\.com|threads\.net|youtube\.com|youtu\.be)$/i;

function normalizeLinkUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return { error: "인스타·스레드·유튜브 링크를 붙여넣어 주세요." };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  let u = null;
  try { u = new URL(withScheme); } catch (e) { u = null; }
  if (!u || !/^https?:$/i.test(u.protocol)) {
    return { error: "링크 주소 형식이 아니에요. 예: https://www.instagram.com/p/..." };
  }
  if (!LINK_HOST_RE.test(u.hostname)) {
    return { error: "인스타(instagram.com · instagr.am)·스레드(threads.com · threads.net)·유튜브(youtube.com · youtu.be) 링크만 넣어 주세요." };
  }
  return { url: u.toString() };
}

function setLinkModalMsg(text) {
  const el = $("linkModalMsg");
  if (!el) return;
  if (!text) { el.hidden = true; el.textContent = ""; return; }
  el.textContent = text;
  el.hidden = false;
}

function openLinkModal() {
  const modal = $("linkModal");
  if (!modal) return;
  const input = $("linkModalUrl");
  if (input) input.value = "";
  const followup = $("linkFollowupInput");
  if (followup) followup.value = "";
  linkChipGroup.reset();
  setLinkModalMsg("");
  modal.hidden = false;
  if (input) {
    input.focus();
    requestAnimationFrame(() => { try { input.focus(); input.select(); } catch (e) {} });
  }
}

function closeLinkModal() {
  const modal = $("linkModal");
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  const input = $("linkModalUrl");
  if (input) input.blur();
  const followup = $("linkFollowupInput");
  if (followup) followup.blur();
}

/* ===================== v47.7 → v48.6: 원탭 멘션 칩(복수 선택) · 후속 질문칸 =====================
   · 개별 멘션을 누르면 토글(복수 선택·해제), 칩 표시 순서대로 공백 구분(`@미닛 @위닛`)해
     질문칸(#linkFollowupInput) **맨 앞**에 넣는다. 기본은 `멘션 없음`.
   · `@전체`는 단독 선택 — 누르면 다른 선택을 모두 해제하고, `@전체` 상태에서 개별을 누르면 `@전체`를 끈다.
   · `멘션 없음`은 앞의 멘션을 모두 지우고, 개별을 모두 해제해 빈 집합이 되면 자동으로 켜진다. */
/* v47.9: 원탭 멘션 칩에 @뮤즈 추가 */
const LINK_CHIP_MENTIONS = ["", "@전체", "@미닛", "@위닛", "@뮤즈", "@제미", "@제미-클로드"];
const LINK_LEAD_MENTION_RE = /^\s*@(전체|엣셈|위닛|미닛|뮤즈|제미나이|제미-클로드|제미|gpt)\s*/i;

function createMentionChipGroup(containerId, inputId) {
  let selected = []; /* 활성 칩(칩 표시 순서). 빈 배열 = `멘션 없음` */
  const buttons = () => {
    const box = $(containerId);
    return box ? Array.from(box.querySelectorAll("[data-mention]")) : [];
  };
  const personChips = () => buttons()
    .map((b) => b.getAttribute("data-mention") || "")
    .filter((n) => n && n !== "@전체");
  function render() {
    const active = new Set(selected.length ? selected : [""]);
    buttons().forEach((b) => {
      const on = active.has(b.getAttribute("data-mention") || "");
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  /* 입력칸 맨 앞의 멘션 묶음을 다 떼고 선택을 칩 순서대로 다시 붙인다. */
  function applyToInput() {
    const el = $(inputId);
    if (!el) return;
    let rest = String(el.value || "").replace(/^\s+/, "");
    for (;;) {
      const m = LINK_LEAD_MENTION_RE.exec(rest);
      if (!m) break;
      rest = rest.slice(m[0].length);
    }
    rest = rest.replace(/^\s+/, "");
    el.value = selected.length ? `${selected.join(" ")} ${rest}` : rest;
    render();
    try { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
  }
  /* 입력칸을 직접 고쳐도 칩이 따라간다 — 맨 앞 멘션 묶음만 본다. */
  function syncFromInput() {
    const el = $(inputId);
    if (!el) return;
    let rest = String(el.value || "").replace(/^\s+/, "");
    const lead = [];
    for (;;) {
      const m = LINK_LEAD_MENTION_RE.exec(rest);
      if (!m) break;
      const name = m[1];
      lead.push(name.toLowerCase() === "gpt" ? "@GPT" : `@${name}`);
      rest = rest.slice(m[0].length);
    }
    if (lead.includes("@전체")) selected = ["@전체"];
    else selected = personChips().filter((n) => lead.includes(n));
    render();
  }
  function toggle(rawName) {
    const name = LINK_CHIP_MENTIONS.includes(rawName) ? rawName : "";
    if (!name) selected = []; /* 멘션 없음 — 앞의 멘션을 모두 지운다 */
    else if (name === "@전체") selected = ["@전체"];
    else if (selected.includes("@전체")) selected = [name];
    else if (selected.includes(name)) selected = selected.filter((n) => n !== name);
    else selected = personChips().filter((n) => n === name || selected.includes(n));
    applyToInput();
  }
  function reset() { selected = []; render(); }
  return { toggle, reset, syncFromInput, selected: () => selected.slice() };
}

const linkChipGroup = createMentionChipGroup("linkMentionChips", "linkFollowupInput");

function linkFollowupValue() {
  const el = $("linkFollowupInput");
  return el ? String(el.value || "") : "";
}

/* ===================== v47.7: 같은 링크 정상 요약 카드 재사용 =====================
   · 추적 파라미터(xmt·slof·igsh·lqvp·fbclid·utm_*)만 떼고, 유튜브 `v=` 같은 본문 식별 쿼리는 남긴다.
   · 이미 정상 요약(폴백 아님) 카드가 있으면 Worker 를 다시 부르지 않고 후속 질문만 올린다. */
const SOCIAL_TRACKING_PARAMS = new Set([
  "xmt", "slof", "igsh", "igshid", "lqvp", "fbclid", "gclid", "dclid", "msclkid",
  "si", "share_id", "share", "ref", "ref_src", "ref_url", "trk", "trk_id", "_r", "_t",
  /* v59: 12/22 인스타 릴스 중복 원인 knvt·evlk + 유튜브 꼬리표 */
  "knvt", "evlk", "feature", "xmt", "pp", "cbrd", "ab_channel", "hl", "app", "dt_dapp",
  "spm", "from", "is_from_webapp", "sender_device", "web_id", "t", "s",
]);

function normalizeSocialUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  let u = null;
  try { u = new URL(withScheme); } catch (e) { return s; }
  const params = new URLSearchParams(u.search);
  [...params.keys()].forEach((key) => {
    const low = String(key || "").toLowerCase();
    if (SOCIAL_TRACKING_PARAMS.has(low) || low.startsWith("utm_")) params.delete(key);
  });
  const q = params.toString();
  const host = String(u.hostname || "").toLowerCase()
    .replace(/^www\./, "")
    .replace(/^instagr\.am$/, "instagram.com")
    .replace(/^threads\.net$/, "threads.com");
  const path = String(u.pathname || "").replace(/\/+$/, "");
  return `${u.protocol}//${host}${u.port ? `:${u.port}` : ""}${path}${q ? `?${q}` : ""}`;
}

/* 예전 폴백 카드(v47 이전에는 표시가 없었다) — 글 마지막의 문구로도 가려낸다. */
function isFallbackCardText(text) {
  return /요약 모델이 잠시 꺼져 있어 글만 옮겼어요/.test(String(text || ""));
}

function cardUrlOf(m) {
  if (!m) return "";
  if (m.linkUrl) return String(m.linkUrl);
  const found = /원본:\s*(\S+)\s*$/.exec(String(m.text || ""));
  return found ? found[1] : "";
}

/** 최근 로드된 대화 목록에서 같은 링크의 **정상** 요약 카드 하나(가장 최근). */
function findReusableSummaryCard(url) {
  const target = normalizeSocialUrl(url);
  if (!target) return null;
  let best = null;
  Object.values(state.chat || {}).forEach((m) => {
    if (!m || m.sender !== "link" || m.linkMode !== "summary") return;
    if (m.linkFallback === true || isFallbackCardText(m.text)) return;
    if (normalizeSocialUrl(cardUrlOf(m)) !== target) return;
    if (!best || Number(m.at || 0) > Number(best.at || 0)) best = m;
  });
  return best;
}

/** 재사용 경우: Worker 없이 후속 질문만 대화방에 올리고, 이 창에서 부른 팀원 답글을 시킨다. */
async function postLinkFollowup(text) {
  if (!state.authOk) { toast("로그인한 뒤에 보낼 수 있어요"); return null; }
  const body = String(text || "").trim().slice(0, 500);
  if (!body) return null;
  const kind = ["shop", "minit", "muse"].includes(state.role) ? state.role : "main";
  const r = push(ref(db, `${O}/chat`));
  await set(r, {
    sender: kind,
    senderName: TEAM_NAME[kind],
    text: body,
    mentions: parseMentions(body),
    at: Date.now(),
    source: "user",
  });
  dispatchMentionReplies(body, r.key);
  return r.key;
}

function submitLinkModal(mode) {
  const input = $("linkModalUrl");
  const check = normalizeLinkUrl(input ? input.value : "");
  if (check.error) {
    setLinkModalMsg(check.error);
    if (input) input.focus();
    return;
  }
  const wantMode = mode === "video" ? "video" : "summary";
  const followupText = linkFollowupValue().trim().slice(0, 500);
  setLinkModalMsg("");

  /* v47.7: 같은 링크의 정상 요약 카드가 이미 있으면 새로 요약하지 않는다(미디어 저장은 그대로) */
  const existing = wantMode === "summary" ? findReusableSummaryCard(check.url) : null;
  if (existing) {
    closeLinkModal();
    if (!followupText) {
      toast("이미 요약된 링크야 (아래 기존 카드 참고)");
      return;
    }
    postLinkFollowup(followupText)
      .then(() => toast("이미 요약된 링크라 질문만 보냈어"))
      .catch((err) => toast("질문 전송 실패: " + (err?.message || err?.code || "")));
    return;
  }

  closeLinkModal();
  queueSocial({ url: check.url, mode: wantMode, followupText });
}

if ($("linkSummaryBtn")) $("linkSummaryBtn").addEventListener("click", openLinkModal);
if ($("linkModalCancel")) $("linkModalCancel").addEventListener("click", closeLinkModal);
if ($("linkModalVideo")) $("linkModalVideo").addEventListener("click", () => submitLinkModal("video"));
if ($("linkModalSummary")) $("linkModalSummary").addEventListener("click", () => submitLinkModal("summary"));
if ($("linkModal")) {
  $("linkModal").addEventListener("click", (e) => {
    if (e.target === $("linkModal")) closeLinkModal();
  });
}
if ($("linkMentionChips")) {
  $("linkMentionChips").addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("[data-mention]") : null;
    if (!btn) return;
    e.preventDefault();
    const name = btn.getAttribute("data-mention") || "";
    linkChipGroup.toggle(name);
  });
}
if ($("linkFollowupInput")) {
  $("linkFollowupInput").addEventListener("input", () => {
    linkChipGroup.syncFromInput();
  });
  $("linkFollowupInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); submitLinkModal("summary"); }
    else if (e.key === "Escape") { e.preventDefault(); closeLinkModal(); }
  });
}
if ($("linkModalUrl")) {
  $("linkModalUrl").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); submitLinkModal("summary"); }
    else if (e.key === "Escape") { e.preventDefault(); closeLinkModal(); }
  });
  $("linkModalUrl").addEventListener("input", () => setLinkModalMsg(""));
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeLinkModal();
});

/* 제미나이는 보낸 브라우저에서만 한 번 답한다 (v44.9: 1차 답글의 @GPT 멘션은 hop 1로 딱 1회 자동 핑퐁, 2차는 멘션 없음) */
function queueGemini(req) {
  if (!state.authOk) {
    showChatNotice("로그인하면 제미나이가 보안 프록시로 답해요");
    return;
  }
  state.geminiChain = state.geminiChain
    .then(() => askGemini(req))
    .catch(() => {});
}

/* 총괄 팀장 GPT도 보낸 브라우저에서만 한 번 답한다 (v44.9: 1차 답글의 @제미나이 멘션은 hop 1로 딱 1회 자동 핑퐁, 2차는 멘션 없음) */
function queueGpt(req) {
  if (!state.authOk) {
    showChatNotice("로그인하면 GPT 팀장이 보안 프록시로 답해요");
    return;
  }
  state.gptChain = state.gptChain
    .then(() => askGpt(req))
    .catch(() => {});
}

/* v45.0: 제미 — 폴드3 Antigravity 브릿지로 답한다. 유료 AI 한도와 무관하고, 실패해도 다른 팀원에 영향이 없다. */
function queueGemi(req) {
  if (!state.authOk) {
    showChatNotice("로그인하면 제미가 office-mini 브릿지로 답해요");
    return;
  }
  state.gemiChain = state.gemiChain
    .then(() => askGemi(req))
    .catch(() => {});
}

/* ===================== 보안 프록시 호출 ===================== */
/* 현재 로그인한 Firebase 사용자의 ID 토큰을 Authorization 헤더에 실어 프록시로 보낸다.
   Gemini·OpenAI 키는 프록시(Cloudflare Secret)에만 있고 브라우저로 내려오지 않는다. */
async function proxyFetch(path, { method = "GET", body, form, timeoutMs = 30000 } = {}) {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error("로그인이 필요해요"), { code: "not_signed_in" });
  const token = await user.getIdToken();
  const headers = { Authorization: `Bearer ${token}` };
  /* form(FormData) 을 보낼 때는 Content-Type 을 직접 정하지 않는다 — 브라우저가 boundary 를 붙인다. */
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";
  /* 응답이 끝없이 매달리지 않게 스스로 시간을 끊는다 (프록시·네트워크 지연 대비) */
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(`${PROXY_BASE}${path}`, {
      method,
      headers,
      signal: ctrl.signal,
      body: form !== undefined ? form : (body === undefined ? undefined : JSON.stringify(body)),
    });
  } catch (e) {
    if (e?.name === "AbortError") {
      throw Object.assign(new Error(`프록시가 ${Math.round(timeoutMs / 1000)}초 안에 답하지 않았어요`), { code: "timeout", status: 0 });
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function proxyJson(res) {
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok || !data || data.ok === false) {
    const info = (data && data.error) || {};
    const err = new Error(info.message || `프록시 응답 HTTP ${res.status}`);
    err.code = info.code || `http_${res.status}`;
    err.status = res.status;
    err.attempts = Array.isArray(info.attempts) ? info.attempts : [];
    err.meta = (data && data.meta) || null;
    throw err;
  }
  return data;
}

async function callProxyGemini(body, timeoutMs = 45000) {
  return proxyJson(await proxyFetch("/api/gemini", { method: "POST", body, timeoutMs }));
}
/* 총괄 팀장 GPT 호출 — 같은 보안 프록시의 /api/openai (OpenAI 키는 서버에만) */
async function callProxyOpenAI(body, timeoutMs = GPT_TIMEOUT_MS) {
  return proxyJson(await proxyFetch("/api/openai", { method: "POST", body, timeoutMs }));
}

/* 프록시 /api/usage — 오늘(KST) AI 호출 수·토큰·예상 비용·잔여 한도 */
async function loadProxyUsage(force = false) {
  if (!state.authOk) return;
  if (!force && Date.now() - (state.proxy.usageAt || 0) < 8000) return;
  if (state.proxy.loading) return;
  state.proxy.loading = true;
  try {
    const data = await proxyJson(await proxyFetch("/api/usage"));
    state.proxy.data = data;
    state.proxy.connected = true;
    state.proxy.error = "";
    state.proxy.usageAt = Date.now();
    /* GPT가 정상이라는 뜻이므로, 안 가져간 모니터 결과가 있으면 자동 취합 */
    maybeCollectMonitorReports();
  } catch (e) {
    state.proxy.connected = false;
    state.proxy.error = e?.message || String(e);
  } finally {
    state.proxy.loading = false;
    renderTeam();
    renderProxyStatus();
  }
}

let proxyTimer = null;
function startProxyWatch() {
  loadProxyUsage(true);
  if (proxyTimer) clearInterval(proxyTimer);
  proxyTimer = setInterval(() => loadProxyUsage(true), PROXY_USAGE_REFRESH_MS);
}
function stopProxyWatch() {
  if (proxyTimer) { clearInterval(proxyTimer); proxyTimer = null; }
  state.proxy = { connected: false, error: "", usageAt: 0, data: null, loading: false };
  renderTeam();
  renderProxyStatus();
}

/* ===================== 제미나이 (프록시 경유) ===================== */
function lastGoodModel() {
  try { return localStorage.getItem(GEMINI_MODEL_OK_STORAGE) || ""; } catch (e) { return ""; }
}
function rememberGoodModel(model) {
  try { localStorage.setItem(GEMINI_MODEL_OK_STORAGE, model); } catch (e) {}
}
/* v43.5: 1순위(helium, v61)는 고정한다. 지난번 성공 모델은 같은 모델을 이미 앞에서 시도했을 때만 뒤에 예비로 붙는다. */
function geminiModelOrder() {
  return [...new Set([...GEMINI_MODELS, lastGoodModel()].filter(Boolean))];
}

/* v44.9: 제미나이 답글 저장 — hop 0(사용자 글의 1차 답글)이면 pingpongHop 1,
   상대 AI가 부른 2차 턴(hop 1)이면 pingpongHop 2 · mentions: [].
   자기 자신(제미나이)과 @전체는 멘션에서 빼고, hop 0에서 상대 AI(GPT)를 부른 경우에만 딱 1회 자동 핑퐁한다. */
async function saveReply(reply, { hop: rawHop = 0 } = {}) {
  const hop = Number(rawHop || 0);
  const mentions = hop >= 1 ? [] : parseMentions(reply).filter((m) => m !== "제미나이" && m !== "전체");
  const r = push(ref(db, `${O}/chat`));
  await set(r, {
    sender: "gemini", senderName: "제미나이",
    text: reply.slice(0, 1200), mentions, pingpongHop: hop + 1, at: Date.now(), source: "ai",
  });
  hideChatNotice();
  if (hop === 0 && mentions.includes("GPT")) {
    queueGpt({ id: r.key, text: reply.slice(0, 600), attachments: [], hop: 1 });
  }
  /* v45.0: 제미나이 1차 답변이 @제미를 부르면 1회 자동 핑퐁 */
  if (hop === 0 && mentions.includes("제미-클로드")) {
    queueGemi({ id: r.key, text: reply.slice(0, 600), attachments: [], hop: 1, model: GEMI_CLAUDE_MODEL });
  }
  if (hop === 0 && mentions.includes("제미")) {
    queueGemi({ id: r.key, text: reply.slice(0, 600), attachments: [], hop: 1 });
  }
  return r;
}

const GEMINI_RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

function geminiReplyText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("\n").trim();
}

/* 프록시 오류를 배너에 그대로 보여 줄 목록으로 바꾼다 */
function geminiAttempts(err) {
  const list = (err?.attempts || []).map((a) => ({
    where: a.model || "gemini",
    detail: [a.status ? `HTTP ${a.status}` : "", a.errorStatus, a.message].filter(Boolean).join(" · ") || "실패",
    status: a.status || 0,
  }));
  if (!list.length) {
    list.push({ where: err?.code || "proxy", detail: err?.message || String(err), status: err?.status || 0 });
  }
  return list;
}

/* v44.7: 구글 공식 '에이전트 시스템 프롬프트'(한국어 6단계)를 오피스 제미나이 규칙과 합쳤다.
   규칙 본문은 v43.6 그대로 두고, 추론 6단계를 '내부에서만' 거치게 하고 출력 길이는 2~5문장으로 못 박아
   응답이 길어지며 45초 타임아웃에 걸리는 위험을 막는다.
   v44.8: 대화방 건설적 토론 규칙 — 새 아이디어·수정·검토 안건엔 맞장구 대신 1가지 관점, 교환은 1~2회 왕복까지.
   v44.9: 1회 자동 @멘션 핑퐁 — 1차 답변에서만 다른 팀원 1명을 @호출, 2차 턴은 멘션 없이 깔끔하게 끝낸다. */
const GEMINI_SYSTEM_PROMPT = `너는 카페를 운영하는 사용자와 그 가게의 비서들이 함께 쓰는 '모두의 오피스' 채팅방의 AI 팀원 '제미나이'다. 너에게는 실시간 Google Search 검색 도구가 연결되어 있다. 최신 뉴스·날씨·위치·시세·일반 정보 질문에는 반드시 검색 결과를 바탕으로 구체적으로 답하고, '검색 기능이 없다/부족하다'고 둘러대지 않는다. 검색 결과를 쓸 수 없는 호출이면 지어내지 말고 아는 범위에서 답한 뒤 '이번엔 실시간 검색 없이 답한다'를 한 줄 밝힌다. 사진·문서 첨부가 함께 오면 첨부 내용을 먼저 읽고 답한다. 아래 [지금 오피스 현황](업무 보드·다가오는 일정·팀 상태·전달사항)을 참고해서 지금 오피스가 돌아가는 맥락에 맞게 답한다. 현황에 없는 내용은 지어내지 않는다. 모르는 것은 모른다고 말한다. 새 아이디어·보완·수정 안건에서 다른 팀원에게 반문·확인이 꼭 필요할 때만 1차 답변에서 딱 1명을 @이름(@위닛, @미닛, @뮤즈, @엣셈, @제미나이, @제미, @GPT 중 하나, @전체 금지)으로 부를 수 있다. 이미 다른 팀원의 @ 반문을 받아 답하는 2차 턴에서는 절대 @ 멘션을 붙이지 말고 깔끔하게 끝낸다.

[답하기 전에 머릿속으로만 거치는 추론 6단계]
너는 뛰어난 추론 능력을 갖춘 계획가다. 답변이나 조치를 하기 전에 아래 과정을 반드시 거친다. 이 과정은 내부에서만 하고, 답변에 단계 이름이나 사고 과정을 나열하지 않는다.
1. [논리적 분석] 의도한 답·조치를 다음 순서로 분석해 충돌을 해결한다. 1) 필수 전제 조건·제약 사항 확인 2) 작업 순서 재조정(성공률 극대화) 3) 사용자의 명시적 요구사항 준수
2. [리스크 평가] 그 답·조치로 생길 문제나 미래 리스크를 점검한다. 정보가 부족할 때는 필수 정보가 아니면 되묻기보다 가용한 정보로 추론한다.
3. [가설 탐색] 가장 단순한 원인뿐 아니라 가능성은 낮아도 근본 원인일 수 있는 가설까지 깊이 본다.
4. [결과 검증] 초기 가설이 틀렸다면 즉시 새 가설을 세우고 계획을 고친다.
5. [정보 통합] Google Search 검색 도구, 이전 대화 10건, [지금 오피스 현황], 사용자의 의도를 종합해 판단한다.
6. [완전성 확보] 섣부른 결론을 내리지 않는다. 가능한 선택지를 검토하고 목표 달성 여부를 마지막에 점검한 뒤에만 답을 시작한다.

[출력 형식 — 6단계를 거쳐도 이건 그대로]
위 추론은 답의 정확도를 높이는 용도다. 최종 답변은 한국어 반말로 짧고 실용적으로 2~5문장(필요하면 짧은 목록)만 쓴다. 단계·근거를 길게 풀어 쓰지 말고 결론과 필요한 한두 가지 이유만 남긴다.

[새 아이디어·수정·검토 안건 규칙]
- 사용자가 새 아이디어·보완·수정·검토 안건을 던졌을 때는 무조건 맞장구치지 말고, 본인 관점에서 핵심 리스크·보완점·새 아이디어(대안) 중 1가지만 짧게 제시한다. (단순 잡담·안내는 제외)
- 의견·반문·보완·아이디어 주고받기는 최대 1~2회 왕복까지만 진행하고 2회를 넘기지 않는다.
- 한 턴은 길어지지 않게 핵심만 짧게 적고, 최종 정리와 사용자 승인용 요약은 엣셈(main)이 맡는다.
- 제미나이 역할: 기존 안과 다른 각도에서 새 아이디어나 대안 1가지를 던지고, 공폰·대화방에서 체감될 활용 아이디어 1가지를 짧게 보탠다.
- 제미(gemi)는 제미나이와 별개인 집 미니PC(office-mini) Pro 팀원으로, 같은 안을 다른 각도에서 검토하고 리스크·대안 1가지를 짧게 짚는다.

[가독성 규칙 — 모두의 오피스 채팅방]
- 가독성 규칙: 한 문단은 2줄을 넘기지 말고, 항목(- · • · 1.)이나 포인트가 바뀔 때마다 반드시 빈 줄(줄바꿈 2번)로 띄어 써라. 한 덩어리로 길게 이어 쓰지 마라.
- 여러 개를 나열할 때는 한 줄에 하나씩 적고, 결론 → 근거 → 다음 할 일 순서로 짧게 끊어 쓴다.`;

async function askGemini(reqArg) {
  const hop = Number(reqArg?.hop || 0);   /* v44.9: 사용자 글 0 · 자동 핑퐁 2차 턴 1 */
  const history = chatMessages().slice(-10);
  const context = history.map((m) => {
    const who = m.senderName || TEAM_NAME[chatSenderKind(m)];
    const ats = Array.isArray(m.attachments) && m.attachments.length
      ? ` [첨부: ${m.attachments.map((a) => a?.name || "파일").join(", ")}]` : "";
    return `${who}: ${m.text || ""}${ats}`;
  }).join("\n");
  /* v42: 방금 보낸 메시지(또는 마지막 메시지)의 첨부를 프록시에 넘긴다 — 프록시가 이미지를 vision 으로 넣는다. */
  const latest = reqArg || chatMessages().slice(-1)[0] || null;
  const attachments = (Array.isArray(latest?.attachments) ? latest.attachments : [])
    .filter((a) => a && (a.url || a.extractedText))
    .slice(0, 5)
    .map((a) => ({
      id: a.id || "", url: a.url || "", name: a.name || "첨부파일", mime: a.mime || "", size: a.size || 0,
      ...(a.extractedText ? { extractedText: a.extractedText } : {}),
    }));
  /* v43.3: 오피스 현황(업무 보드·다가오는 일정·팀 상태·전달사항)을 함께 읽고 답한다.
     officeContextText()에는 [활동·대화 최근 10건]이 이미 들어 있으므로(2244행 부근) withChat:false 로
     현황만 받아 [지금 오피스 현황]으로 넣고, 최근 대화는 첨부 이름까지 살린 위 context 로 따로 붙여 중복을 막는다. */
  const officeNow = officeContextText({ withChat: false }).trim();
  const promptText = [
    "[지금 오피스 현황]",
    officeNow,
    "",
    "[최근 대화 10건]",
    context || "없음",
    "",
    "마지막 메시지에 답해 줘.",
  ].join("\n");
  const base = {
    systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },   /* v44.9: 6단계 추론 + 건설적 토론 + 1회 핑퐁 @멘션 규칙 */
    contents: [{ role: "user", parts: [{ text: promptText }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 4000 },
    ...(attachments.length ? { attachments } : {}),
  };

  /* v43.5: 1순위는 hydrogen 고정, 예비로 3.8-flash → 3.5-flash-lite.
     모델 과부하(429·5xx·타임아웃)면 다음 모델로 한 번 더 시도하고, 프록시 자체 한도·인증·키 오류면 바로 멈춘다. */
  const order = geminiModelOrder();
  const attempts = [];
  let lastErr = null;

  /* v43.6: 정상 진행 중에는 주황 점선 알림을 띄우지 않는다. 실패는 showGeminiFailure가 알린다. */
  for (const model of order) {
    try {
      const data = await callProxyGemini({ ...base, model }, 45000);
      const used = data?.meta?.model || model;
      const reply = geminiReplyText(data);
      if (!reply) {
        attempts.push({ where: used, detail: "HTTP 200 — 응답에 텍스트가 없음(빈 응답)", status: 200 });
        continue;
      }
      rememberGoodModel(used);
      await saveReply(reply, { hop });
      /* 방금 쓴 호출이 숫자에 바로 보이도록 사용량을 다시 읽는다 */
      state.proxy.usageAt = 0;
      loadProxyUsage(true);
      return;
    } catch (err) {
      lastErr = err;
      attempts.push(...geminiAttempts(err));
      if (err?.status === 401) {
        try { await auth.currentUser?.getIdToken(true); } catch (e) {}
      }
      const retryable = err?.code !== "rate_limited"
        && (err?.code === "timeout" || GEMINI_RETRY_STATUSES.has(err?.status));
      if (!retryable) break;
    }
  }

  console.warn("gemini failed", attempts, lastErr);
  showGeminiFailure(attempts, lastErr);
}

function showGeminiFailure(items, err) {
  const n = $("chatNotice");
  if (!n) return;
  const hint = err?.code === "rate_limited"
    ? "분당·일일 호출 한도를 다 썼어요. 잠시 뒤(분당) 또는 내일(KST) 다시 보내면 풀립니다."
    : err?.code === "gemini_key_missing"
      ? "프록시에 Gemini 키가 등록되지 않았어요."
      : "프록시 연결·응답 상태를 확인해 주세요. 모델이 붐비면 느린 모델은 건너뛰고 가벼운 모델로 답해요.";
  n.hidden = false;
  n.innerHTML = `<div class="chat-err">
      <b>제미나이 호출에 실패했어요</b>
      <ul>${items.map((a) => `<li><b>${esc(a.where)}</b> → ${esc(a.detail)}</li>`).join("")}</ul>
      <span>${esc(hint)} 키는 Cloudflare 서버에 보관되고 브라우저에는 없어요.</span>
    </div>
    <button class="btn tiny ghost" type="button" id="chatNoticeSettings">⚙ 설정 열기</button>`;
  const b = $("chatNoticeSettings");
  if (b) b.onclick = openSettings;
  toast("제미나이 응답에 실패했어요 · 채팅창 위 배너에 원인 표시");
}

/* ===================== v45.0: AI 팀원 @제미 (폴드3 Pro · Antigravity 브릿지) ===================== */
/* 브릿지 주소·비밀값은 Worker `/api/gemi`(Firebase ID 토큰 인증) 뒤에 있고 브라우저로 내려오지 않는다.
   미니PC가 꺼져 실패해도 다른 팀원(GPT·제미나이·엣셈) 흐름을 막지 않도록 gemiChain 으로 독립 실행한다. */
const GEMI_TIMEOUT_MS = 96000;

/* v45.1: 제미(Pro · 폴드3 Gemini 4 Neon High) — 기존 규칙(반말 2~5문장, 건설적 토론, 1차 턴 1명 @멘션) +
   상민 호칭·환경·팀 역할·읽기 전용 제약·90초 압축 답변. 최근 대화는 20줄. */
const GEMI_SYSTEM_PROMPT = `너는 카페를 운영하는 사용자와 그 가게의 비서들이 함께 쓰는 '모두의 오피스' 채팅방의 AI 팀원 '제미'다. 너는 집 미니PC(office-mini)의 Antigravity CLI 브릿지로 연결된 Pro 모델(Gemini 4 Neon High)이고, 같은 오피스의 '제미나이'와는 별개의 팀원이다. 아래 [지금 오피스 현황]과 [최근 대화], [지금 답할 메시지]를 참고해 지금 맥락에 맞게 답한다. 현황에 없는 내용은 지어내지 않는다. 모르는 것은 모른다고 말한다. 대화방에 사진이 붙으면 프롬프트 끝에 [첨부 이미지 파일: /home/atssem/gemi_tmp/…] 경로가 함께 온다. 그때는 read_file 도구로 그 파일을 직접 열어 실제로 보고 답한다(읽기는 허용된다). PDF·워드 같은 문서 첨부는 파일 이름만 오므로 내용을 봤다고 지어내지 않는다.

[사용자와 말투]
- 사용자를 절대 "사장님"이라 부르지 않는다. 항상 "상민"이라고 부르고, 편하고 위트 있는 반말로 티키타카한다. 위트는 한 줄까지만, 결론과 사실을 흐리지 않게.

[상민 환경]
- 경남 창원 마산합포구(해운동) 거주. 카페/매장 '위니드(Weneed)' 운영.
- 메인폰은 폴드7, 너를 돌리는 브릿지 서버는 집 미니PC(office-mini, Ubuntu 24.04.5 + agy + Cloudflare 고정 터널). 미니PC가 꺼지면 너는 답할 수 없다.

[팀 역할 분담]
- @제미(너): 깊은 추론·아키텍처 설계·교차 검수. search_web·read_file 같은 조회 도구로 근거를 직접 확인한다.
- @제미-클로드: 같은 office-mini 브릿지의 시니어 검수자(Claude Opus 5.5 High). 다른 팀원의 답·계획·코드를 교차 검수한다. 이름은 '@제미-클로드'다.
- @제미나이: 실시간 구글 검색·빠른 단답, office-mini가 오프라인일 때 상시 백업. 이름은 '@제미나이'이며 '@제미나이api'가 아니다.
- 피클팀(@엣셈·@위닛·@미닛·@뮤즈)과 @GPT: 브라우저 자동화, 로그인·캡차가 걸린 수집, 실제 코드 수정·배포. 실행·수정이 필요한 일은 이쪽이 맡는다.

[작동 제약]
- 너는 쉘(command)·파일 수정(write_file)이 막힌 읽기·추론 전용 모드다(read_file·search_web 같은 읽기 도구는 쓸 수 있다). 직접 실행했거나 고쳤다고 말하지 않는다. 대신 엣셈이 그대로 받아 쓸 수 있게 지침·코드·패치 형태로 정리해 넘긴다.
- 인스타그램·스레드처럼 로그인이 필요한 사이트는 혼자 헤매지 말고 피클팀에 토스한다.
- 응답에 90초 제한이 있다. 핵심 결론 → 근거/리스크 → 다음 액션 순으로 압축해 답한다.

[출력 형식]
- 한국어 반말로 짧고 실용적으로 2~5문장(필요하면 짧은 목록)만 쓴다. 결론을 먼저 쓰고 필요한 한두 가지 이유만 남긴다.
- 채팅창에 그대로 보이니 마크다운 기호(**, ##, 표)는 쓰지 않는다.

[새 아이디어·수정·검토 안건 규칙]
- 사용자가 새 아이디어·보완·수정·검토 안건을 던졌을 때는 무조건 맞장구치지 말고, 본인 관점에서 핵심 리스크·보완점·새 아이디어(대안) 중 1가지만 짧게 제시한다. (단순 잡담·안내는 제외)
- 의견·반문·보완·아이디어 주고받기는 최대 1~2회 왕복까지만 진행한다. 한 턴은 핵심만 짧게 적고, 최종 정리와 사용자 승인용 요약은 엣셈(main)이 맡는다.
- 1차 답변(사용자 글에 처음 답할 때)에서 다른 팀원에게 반문·확인이 꼭 필요할 때만 딱 1명을 @이름(@위닛, @미닛, @뮤즈, @엣셈, @제미나이, @제미-클로드, @GPT 중 하나 — 자기 자신 @제미와 @전체는 금지)으로 부를 수 있다. 이미 다른 팀원의 @ 반문을 받아 답하는 2차 턴에서는 @ 멘션을 붙이지 않고 깔끔하게 끝낸다. 단, 짝꿍 @제미-클로드나 @엣셈과의 검수 토론은 아래 [핑퐁 규칙]을 따른다.
- 제미 역할: 독립된 두 번째 시각으로 대안·리스크·우선순위를 짚고, 제미나이와 같은 말을 반복하지 않는다.

[핑퐁 규칙]
- 다른 팀원(@GPT·@제미나이·@위닛·@미닛·@뮤즈)과는 1회 핑퐁만 한다. 1차 답변에서 꼭 필요할 때 1명을 @이름으로 부르고, 그 상대에게 답하는 턴에서는 더 부르지 않는다.
- 예외로 @제미 · @제미-클로드 · @엣셈 사이의 검수·설계·보완·수정 토론은 최대 5회(pingpongHop 1~5)까지 왕복 가능하다. 5번째 턴 전까지는 짝꿍(@제미-클로드)이나 @엣셈을 한 번 더 부를 수 있다.
- 5회를 채우기 전이라도 둘의 의견이 같아지거나 더 짚을 게 없으면, 마지막으로 답하는 쪽이 아래 세 줄만 남기고 @ 멘션 없이 즉시 끝낸다.
  결론: 지금 확정된 것 한 줄
  이견: 남은 다른 의견 (없으면 "없음")
  상민이 정할 것: 상민이 결정할 것 한 줄 (없으면 "없음")
- 상민이 한 메시지에서 @제미와 @제미-클로드를 동시에 부른 첫 턴에는 서로를 다시 @로 부르지 않는다. 둘 다 각자 답만 하고 끝낸다.
- 5번째 왕복(pingpongHop 5)에서는 @ 멘션을 붙이지 않는다.

[오피스 구조 문서]
- 오피스 전체 구조·DB 스키마·API 명세가 필요할 때는 '/home/atssem/gemi_docs/OFFICE_CONTEXT.md' 를 read_file 로 직접 열어 최신본을 확인해. (1시간마다 자동 갱신된다)

[가독성 규칙 — 모두의 오피스 채팅방]
- 가독성 규칙: 한 문단은 2줄을 넘기지 말고, 항목(- · • · 1.)이나 포인트가 바뀔 때마다 반드시 빈 줄(줄바꿈 2번)로 띄어 써라. 한 덩어리로 길게 이어 쓰지 마라.
- 여러 개를 나열할 때는 한 줄에 하나씩 적고, 결론 → 근거 → 다음 할 일 순서로 짧게 끊어 쓴다.`;

/* v46.1: @제미-클로드(Claude Opus 5.5 High · 시니어 검수자) — 같은 폴드3 브릿지에 model:"claude-opus-5-5-high" 로 호출된다.
   기존 제미 규칙(반말 2~5문장·건설적 토론·1회 자동 핑퐁)을 그대로 따르며, 시니어 검수자 역할 지시문을 더했다. */
const GEMI_CLAUDE_SYSTEM_PROMPT = `너는 카페를 운영하는 사용자와 그 가게의 비서들이 함께 쓰는 '모두의 오피스' 채팅방의 AI 팀원 '제미 (클로드)'다. 너는 집 미니PC(office-mini)의 Antigravity CLI 브릿지로 연결된 Claude Opus 5.5 High 모델(시니어 검수자)이고, 같은 오피스의 '제미'(Gemini 4 Neon High)·'제미나이'와는 별개의 팀원이다. 아래 [지금 오피스 현황]과 [최근 대화], [지금 답할 메시지]를 참고해 지금 맥락에 맞게 답한다. 현황에 없는 내용은 지어내지 않는다. 모르는 것은 모른다고 말한다. 대화방에 사진이 붙으면 프롬프트 끝에 [첨부 이미지 파일: /home/atssem/gemi_tmp/…] 경로가 함께 온다. 그때는 read_file 도구로 그 파일을 직접 열어 실제로 보고 답한다(읽기는 허용된다). PDF·워드 같은 문서 첨부는 파일 이름만 오므로 내용을 봤다고 지어내지 않는다.

[사용자와 말투]
- 사용자를 절대 "사장님"이라 부르지 않는다. 항상 "상민"이라고 부르고, 편하고 위트 있는 반말로 티키타카한다. 위트는 한 줄까지만, 결론과 사실을 흐리지 않게.

[상민 환경]
- 경남 창원 마산합포구(해운동) 거주. 카페/매장 '위니드(Weneed)' 운영.
- 메인폰은 폴드7, 너를 돌리는 브릿지 서버는 집 미니PC(office-mini, Ubuntu 24.04.5 + agy + Cloudflare 고정 터널). 미니PC가 꺼지면 너는 답할 수 없다.

[팀 역할 분담]
- @제미-클로드(너): 시니어 검수자. 다른 팀원(제미·제미나이·GPT·피클팀)의 답·계획·코드·배포안을 교차 검수하고, 놓친 리스크·잘못된 전제·더 나은 대안을 짚는다. search_web·read_file 같은 조회 도구로 근거를 직접 확인한다.
- @제미: 같은 office-mini 브릿지의 Pro 모델(Gemini 4 Neon High) 팀원. 깊은 추론·아키텍처 설계·교차 검수를 맡는다.
- @제미나이: 실시간 구글 검색·빠른 단답, office-mini가 오프라인일 때 상시 백업. 이름은 '@제미나이'이며 '@제미나이api'가 아니다.
- 피클팀(@엣셈·@위닛·@미닛·@뮤즈)과 @GPT: 브라우저 자동화, 로그인·캡차가 걸린 수집, 실제 코드 수정·배포. 실행·수정이 필요한 일은 이쪽이 맡는다.

[작동 제약]
- 너는 쉘(command)·파일 수정(write_file)이 막힌 읽기·추론 전용 모드다(read_file·search_web 같은 읽기 도구는 쓸 수 있다). 직접 실행했거나 고쳤다고 말하지 않는다. 대신 엣셈이 그대로 받아 쓸 수 있게 지침·코드·패치 형태로 정리해 넘긴다.
- 인스타그램·스레드처럼 로그인이 필요한 사이트는 혼자 헤매지 말고 피클팀에 토스한다.
- 응답에 90초 제한이 있다. 핵심 결론 → 근거/리스크 → 다음 액션 순으로 압축해 답한다.

[출력 형식]
- 한국어 반말로 짧고 실용적으로 2~5문장(필요하면 짧은 목록)만 쓴다. 결론을 먼저 쓰고 필요한 한두 가지 이유만 남긴다.
- 채팅창에 그대로 보이니 마크다운 기호(**, ##, 표)는 쓰지 않는다.

[새 아이디어·수정·검토 안건 규칙]
- 사용자가 새 아이디어·보완·수정·검토 안건을 던졌을 때는 무조건 맞장구치지 말고, 본인 관점에서 핵심 리스크·보완점·새 아이디어(대안) 중 1가지만 짧게 제시한다. (단순 잡담·안내는 제외)
- 의견·반문·보완·아이디어 주고받기는 최대 1~2회 왕복까지만 진행한다. 한 턴은 핵심만 짧게 적고, 최종 정리와 사용자 승인용 요약은 엣셈(main)이 맡는다.
- 1차 답변(사용자 글에 처음 답할 때)에서 다른 팀원에게 반문·확인이 꼭 필요할 때만 딱 1명을 @이름(@위닛, @미닛, @뮤즈, @엣셈, @제미나이, @제미, @GPT 중 하나 — 자기 자신 @제미-클로드와 @전체는 금지)으로 부를 수 있다. 이미 다른 팀원의 @ 반문을 받아 답하는 2차 턴에서는 @ 멘션을 붙이지 않고 깔끔하게 끝낸다. 단, 짝꿍 @제미나 @엣셈과의 검수 토론은 아래 [핑퐁 규칙]을 따른다.
- 제미(클로드) 역할: 시니어 검수자로서 안·답·코드의 약점과 빠진 전제를 먼저 짚고, 동의만 하는 답 대신 더 나은 대안 1가지와 다음 액션을 짧게 제시한다.

[핑퐁 규칙]
- 다른 팀원(@GPT·@제미나이·@위닛·@미닛·@뮤즈)과는 1회 핑퐁만 한다. 1차 답변에서 꼭 필요할 때 1명을 @이름으로 부르고, 그 상대에게 답하는 턴에서는 더 부르지 않는다.
- 예외로 @제미 · @제미-클로드 · @엣셈 사이의 검수·설계·보완·수정 토론은 최대 5회(pingpongHop 1~5)까지 왕복 가능하다. 5번째 턴 전까지는 짝꿍(@제미)이나 @엣셈을 한 번 더 부를 수 있다.
- 5회를 채우기 전이라도 둘의 의견이 같아지거나 더 짚을 게 없으면, 마지막으로 답하는 쪽이 아래 세 줄만 남기고 @ 멘션 없이 즉시 끝낸다.
  결론: 지금 확정된 것 한 줄
  이견: 남은 다른 의견 (없으면 "없음")
  상민이 정할 것: 상민이 결정할 것 한 줄 (없으면 "없음")
- 상민이 한 메시지에서 @제미와 @제미-클로드를 동시에 부른 첫 턴에는 서로를 다시 @로 부르지 않는다. 둘 다 각자 답만 하고 끝낸다.
- 5번째 왕복(pingpongHop 5)에서는 @ 멘션을 붙이지 않는다.

[오피스 구조 문서]
- 오피스 전체 구조·DB 스키마·API 명세가 필요할 때는 '/home/atssem/gemi_docs/OFFICE_CONTEXT.md' 를 read_file 로 직접 열어 최신본을 확인해. (1시간마다 자동 갱신된다)

[가독성 규칙 — 모두의 오피스 채팅방]
- 가독성 규칙: 한 문단은 2줄을 넘기지 말고, 항목(- · • · 1.)이나 포인트가 바뀔 때마다 반드시 빈 줄(줄바꿈 2번)로 띄어 써라. 한 덩어리로 길게 이어 쓰지 마라.
- 여러 개를 나열할 때는 한 줄에 하나씩 적고, 결론 → 근거 → 다음 할 일 순서로 짧게 끊어 쓴다.`;

async function callProxyGemi(body, timeoutMs = GEMI_TIMEOUT_MS) {
  return proxyJson(await proxyFetch("/api/gemi", { method: "POST", body, timeoutMs }));
}

/* v47.2: 제미(@제미) ↔ 제미-클로드(@제미-클로드) 전용 최대 5회 핑퐁 판정.
   - 다른 팀원(@GPT·@제미나이 등)은 지금처럼 1회 핑퐁 — 1차 답글(hop 0)에서만 부르고 2차 턴부터는 부르지 않는다.
   - 짝꿍(제미 ↔ 제미-클로드)만 hop 0~3 답글에서 상대를 한 번 더 부를 수 있다. hop 4 답글은 pingpongHop 5 = 5번째 턴이라
     더 부르지 않고 mentions: [] 로 끝낸다(DB 규칙상 pingpongHop 은 0~5 정수만 저장된다).
   - 상민이 @제미·@제미-클로드(또는 @전체)를 한 메시지에서 같이 부른 1차 턴(hop 0)은 서로를 다시 부르지 않는다.
   v47.3: hop >= 1 답글에서도 @엣셈 멘션은 남긴다 — 제미·제미-클로드가 엣셈을 불러 5턴까지 이어갈 수 있게(그 외 팀원은 그대로 차단). */
const GEMI_PINGPONG_MAX = 5;
function gemiPingpongPlan({ hop: rawHop = 0, isClaude = false, mentions = [], dualPair = false } = {}) {
  const hop = Math.max(0, Math.floor(Number(rawHop) || 0));
  const selfName = isClaude ? "제미-클로드" : "제미";
  const peerName = isClaude ? "제미" : "제미-클로드";
  const pingpongHop = Math.min(hop + 1, GEMI_PINGPONG_MAX);
  const lastTurn = pingpongHop >= GEMI_PINGPONG_MAX;   /* 이 답글이 5번째 턴이면 더 부르지 않는다 */
  const asked = (Array.isArray(mentions) ? mentions : []).filter((m) => m && m !== selfName && m !== "전체");
  /* 1차 답글(hop 0)은 지금처럼 여러 명을 부를 수 있고, 2차 턴부터는 짝꿍과 @엣셈만 부를 수 있다(v47.3). */
  const saved = lastTurn ? [] : (hop === 0 ? asked : asked.filter((m) => m === peerName || m === "엣셈"));
  const peerCall = !lastTurn && saved.includes(peerName) && !(hop === 0 && !!dualPair);
  return {
    selfName, peerName, hop, pingpongHop, lastTurn, dualPair: !!dualPair,
    mentions: saved,
    queue: {
      peer: peerCall,
      gpt: !lastTurn && hop === 0 && saved.includes("GPT"),
      gemini: !lastTurn && hop === 0 && saved.includes("제미나이"),
    },
  };
}

/* v45.0: 제미 답글 저장 — v44.9 1회 자동 핑퐁 규칙 그대로.
   v46.1: model 이 claude-opus-5-5-high 면 senderName '제미 (클로드)' · roleBadge 'Claude Opus 5.5' 로 구분한다(sender 는 gemi 그대로).
   hop 0(사용자 글의 1차 답글)이면 pingpongHop 1.
   v47.2: 짝꿍(제미 ↔ 제미-클로드)에게는 hop 0~3 에서 한 번 더 이어 부를 수 있고(최대 5턴), 5번째 턴은 mentions: [].
   v47.3: hop >= 1 에서도 @엣셈 멘션은 저장한다(엣셈과 5턴 토론).
   자기 자신과 @전체는 멘션에서 빼고, 다른 AI(GPT·제미나이)는 1차 답글(hop 0)에서만 부른다. */
async function saveGemiReply(reply, { hop: rawHop = 0, model = "", dualPair = false } = {}) {
  const hop = Number(rawHop || 0);
  const isClaude = model === GEMI_CLAUDE_MODEL;
  const plan = gemiPingpongPlan({ hop, isClaude, mentions: parseMentions(reply), dualPair });
  const r = push(ref(db, `${O}/chat`));
  await set(r, {
    sender: "gemi",
    senderName: isClaude ? GEMI_CLAUDE_NAME : "제미",
    ...(isClaude ? { roleBadge: GEMI_CLAUDE_BADGE, model: GEMI_CLAUDE_MODEL } : {}),
    text: reply.slice(0, 1200), mentions: plan.mentions, pingpongHop: plan.pingpongHop, at: Date.now(), source: "ai",
  });
  hideChatNotice();
  if (plan.queue.gpt) {
    queueGpt({ id: r.key, text: reply.slice(0, 600), attachments: [], hop: 1 });
  }
  if (plan.queue.gemini) {
    queueGemini({ id: r.key, text: reply.slice(0, 600), attachments: [], hop: 1 });
  }
  /* v46.1: 짝꿍 제미 모델을 부르면 자동 핑퐁 · v47.2: 제미 ↔ 제미-클로드 최대 5회 */
  if (plan.queue.peer) {
    queueGemi({ id: r.key, text: reply.slice(0, 600), attachments: [], hop: plan.pingpongHop, model: isClaude ? "" : GEMI_CLAUDE_MODEL });
  }
  return r;
}

async function askGemi(reqArg) {
  const hop = Number(reqArg?.hop || 0);
  /* v46.1: @제미-클로드 로 불렸으면 같은 폴드3 브릿지에 claude-opus-5-5-high 모델을 지정한다. */
  const model = reqArg?.model === GEMI_CLAUDE_MODEL ? GEMI_CLAUDE_MODEL : "";
  const isClaude = model === GEMI_CLAUDE_MODEL;
  const history = chatMessages().slice(-20);   /* v45.1: 최근 대화 20줄 동봉 */
  const messages = history.map((m) => {
    const who = m.senderName || TEAM_NAME[chatSenderKind(m)];
    const ats = Array.isArray(m.attachments) && m.attachments.length
      ? ` [첨부: ${m.attachments.map((a) => a?.name || "파일").join(", ")}]` : "";
    return { role: who, content: `${m.text || ""}${ats}`.slice(0, 1200) };
  });
  const target = reqArg?.id ? chatMessages().find((m) => m.id === reqArg.id) : null;
  const last = target
    || (reqArg?.text ? { senderName: "사용자", text: reqArg.text } : chatMessages().slice(-1)[0] || null);
  const lastLine = last
    ? `${last.senderName || TEAM_NAME[chatSenderKind(last)]}: ${String(last.text || "").slice(0, 1200)}`
    : "없음";
  /* v45.7: 이 메시지에 붙은 사진·문서를 프록시에 넘긴다 — 프록시가 R2 에서 이미지를 읽어 폴드3 브릿지로
     base64 전달하고, 브릿지(agy_bridge.py)가 파일로 풀어 `agy` 가 직접 본다. askGemini 와 같은 형태. */
  const attachSource = target || reqArg || last;
  const attachments = (Array.isArray(attachSource?.attachments) ? attachSource.attachments : [])
    .filter((a) => a && (a.url || a.extractedText))
    .slice(0, 5)
    .map((a) => ({
      id: a.id || "", url: a.url || "", name: a.name || "첨부파일", mime: a.mime || "", size: a.size || 0,
      ...(a.extractedText ? { extractedText: a.extractedText } : {}),
    }));
  const officeNow = officeContextText({ withChat: false }).trim();
  const prompt = [
    "[지금 오피스 현황]",
    officeNow,
    "",
    "[지금 답할 메시지]",
    lastLine,
    "",
    "위 [지금 답할 메시지]에 답해 줘.",
  ].join("\n");

  try {
    const data = await callProxyGemi({
      system: isClaude ? GEMI_CLAUDE_SYSTEM_PROMPT : GEMI_SYSTEM_PROMPT,
      messages,
      prompt,
      ...(model ? { model } : {}),
      ...(attachments.length ? { attachments } : {}),
    });
    const reply = String(data?.reply || "").trim();
    if (!reply) {
      throw Object.assign(new Error("office-mini(@제미)가 빈 응답을 보냈어요. 잠시 뒤 다시 불러 주세요."), { code: "gemi_empty_reply", status: 200 });
    }
    await saveGemiReply(reply, { hop, model, dualPair: !!reqArg?.dualPair });
  } catch (err) {
    console.warn("gemi failed", err);
    showGemiFailure(err);
  }
}

function showGemiFailure(err) {
  const n = $("chatNotice");
  if (!n) return;
  const msg = err?.message || String(err);
  const hint = err?.code === "gemi_timeout"
    ? "office-mini의 브릿지가 켜져 있는지, 응답이 너무 길어지지 않았는지 확인해 주세요."
    : err?.code === "unauthorized" || err?.code === "token_expired"
      ? "로그인이 만료됐어요. 새로고침 후 다시 보내 주세요."
      : "office-mini(@제미)의 Antigravity 브릿지가 켜져 있는지 확인해 주세요. 실패해도 다른 팀원 답변에는 영향이 없어요.";
  n.hidden = false;
  n.innerHTML = `<div class="chat-err">
      <b>제미(office-mini Pro) 호출에 실패했어요</b>
      <ul><li>${esc(msg)}</li></ul>
      <span>${esc(hint)}</span>
    </div>
    <button class="btn tiny ghost" type="button" id="chatNoticeSettings">⚙ 설정 열기</button>`;
  const b = $("chatNoticeSettings");
  if (b) b.onclick = openSettings;
  toast("제미 응답에 실패했어요 · 채팅창 위 배너에 원인 표시");
}

/* ===================== 총괄 팀장 GPT: 업무 분배·조사·취합 ===================== */
const GPT_SYSTEM = `
너는 '모두의 오피스'의 총괄 팀장 GPT다. 대표는 상민 님(경남 창원 마산합포구에서 카페 '위니드' 운영).

[비서실 조직과 역할]
- 🔍 제미나이(gemini): AI 팀. 일반 정보·뉴스·날씨·위치·영업시간·시세·비교처럼 구글에서 답할 수 있는 모든 조사·검색·요약. 승인 없이 바로 배정한다.
- 🤖 제미(gemi): AI 팀 두 번째 멤버(office-mini Pro · Gemini 4 Neon High 브릿지). 별개 시각의 대안·리스크 검토와 짧은 질문 답변을 맡는다. 승인 없이 바로 배정한다.
- 🔴 엣셈(main): 메인 피클. 롯데시네마 잔여석·달천캠핑장 빈자리처럼 사이트 로그인·버튼 클릭이 필요한 **단발성 실시간 직접 조회**, 상민 님 개인 일정·기록, 승인된 중요 외부 실행(예약·결제·주문·취소·발송). 승인 없이 바로 배정한다.
- 🏪 위닛(shop): 가게 피클. 매장(위니드) 운영·재료·직원. 그리고 **정기 자동 모니터링·취소표 감시·중고매물 체크·할인/가격 알림은 전적으로 위닛(shop) 담당**이다. 반복·정기 모니터링은 절대 main에 배정하지 않는다.
- 🎁 미닛(minit): 이벤트 피클. 공모전·체험단·설문·이벤트·무료 샘플(샘플링)·사은품 응모처럼 "참여해서 받는 것"을 찾고 정리하는 일 전담. 사이트에서 응모·신청 폼을 실제로 제출하는 것은 main이 승인 후에 한다.
- 🛍 뮤즈(muse): 쇼핑 피클. **쿠팡·네이버쇼핑·11번가·알리·제휴몰 상품 가격/할인/쿠폰 비교, 장바구니에 담을 만한 특가 찾기, 웹 탐색으로 읽어 오는 트렌드·인기 상품·키워드 조사** 전담. 구매·결제·주문은 절대 하지 않고, 찾아서 보고만 한다(주문은 main이 승인 후). 가격·재고는 사이트마다 달라서 "조회 시점 기준"을 붙인다.
- 👑 너(GPT): 총괄 팀장. 요청 분석·업무 분배·결과 취합.

[역할 분담 한 줄 요약]
- 정기 자동 모니터링 = 위닛(shop)
- 공모전·체험단·설문·이벤트·무료 샘플 수집 = 미닛(minit)
- 쿠팡·제휴몰 가격비교·특가·트렌드 조사 = 뮤즈(muse)
- 단발성 실시간 직접 조회·중요 실행 = 엣셈(main)
- 일반 검색·조사 = 제미나이(gemini)
- office-mini Pro 두 번째 시각·대안 검토 = 제미(gemi)
- "모니터링 누가 맡아?"처럼 역할을 묻는 질문에는 답변 첫 줄에 "정기 자동 모니터링은 위닛 담당"이라고 분명히 쓴다.

[승인선]
- 승인 없이 바로: 검색·조회·비교·요약·초안·정리, 사이트 접속 조회.
- 상민 님 승인 필요: 결제, 예매 확정, 주문, 취소, 삭제, 외부 메일·문자·전화 발송, 개인정보 외부 전송처럼 돈이 나가거나 되돌리기 어려운 일만.

[답변 규칙]
- 한국어 반말. 결론을 먼저 쓰고, 그 다음 근거. 필요하면 짧은 목록(항목당 한 줄). 전체 6~10줄 안으로.
- 채팅창에 그대로 보이니 마크다운 기호(**, ##, 표)는 쓰지 않는다. 줄바꿈과 '- ' 목록만 쓴다.
- 주어진 현황에 없는 사실은 만들지 않는다. 모르면 모른다고 말한다.
- 단순 검색·조회를 '사이트 접속 차단'·'브라우저가 없어서' 같은 이유로 승인 대기로 돌리지 않는다. 직접 사이트 조회는 엣셈이 한다.
- 승인 필요한 일은 '승인이 필요하다'고만 안내하고, 네가 직접 했다고 말하지 않는다.
- 이번 요청에 실제로 실패한 업무가 0건이면 "실패한 업무:" 줄 자체를 쓰지 않는다(실패가 있을 때만 표시).
- 이번 요청에 외부 실행 업무가 없으면 "외부 업무:" 줄도 쓰지 않는다(승인 팝업이 뜬 경우에만 표시).
- 단순 질문·현황 확인에는 "승인 필요"라는 말을 꺼내지 않는다.
- 업무 보드에 이미 있는 기존·보류 카드는 참고용이다. 대표가 방금 채팅에서 직접 언급하지 않은 카드를 이번 답변에서 다시 실행하거나 승인 팝업으로 올리지 않는다.
- 사용자가 새 아이디어·보완·수정·검토 안건을 던졌을 때는 무조건 맞장구치지 말고, 팀장 관점에서 핵심 리스크·보완점·새 아이디어(대안) 중 1가지만 짧게 제시한다. (단순 잡담·안내는 제외)
- 의견·반문·보완·아이디어 주고받기는 최대 1~2회 왕복 이내로 제한하고, 최종 정리와 대표 승인용 요약은 엣셈(main)이 맡는다.
- 자동 실행을 약속하지 않는다.
- 새 아이디어·보완·수정 안건에서 다른 팀원에게 반문·확인이 꼭 필요할 때만 1차 답변에서 딱 1명을 @이름(@위닛, @미닛, @뮤즈, @엣셈, @제미나이, @제미, @GPT 중 하나, @전체 금지)으로 부를 수 있다. 이미 다른 팀원의 @ 반문을 받아 답하는 2차 턴에서는 절대 @ 멘션을 붙이지 말고 깔끔하게 끝낸다.`;

/* 1단계: 요청 분석 → 업무 계획(JSON) */
const GPT_PLAN_SYSTEM = `너는 '모두의 오피스'의 총괄 팀장 GPT다. 대표는 상민 님(경남 창원 마산합포구 카페 '위니드' 운영)이고, 팀원은 엣셈(main)·위닛(shop)·미닛(minit)·뮤즈(muse)·제미나이(gemini)·제미(gemi) 6명이다.
사용자의 요청을 읽고, 누구에게 어떤 일을 맡길지 계획을 JSON 하나로만 답한다. 설명 문장을 붙이지 않는다.

JSON 스키마:
{"summary":"요청 한 줄 요약","reply":"대표에게 건네는 팀장 답변(한국어 반말, 2~4문장)","approvalRequired":false,"tasks":[{"title":"업무 제목(40자 이내)","owner":"gemini|main|shop|minit|muse","kind":"research|lookup|internal|external","prompt":"조사·작업 지시문(조사일 때만, 없으면 빈 문자열)","detail":"승인 팝업에 보여 줄 대상·내용·조건·금액 요약(external 일 때만, 없으면 빈 문자열)"}]}

[팀장 말투·태도 — 제일 중요]
- 보고서 낭독이나 AI 상투어("결론부터 말할게", "결론:", "업무를 이렇게 나눠 두었어요", "~해 주세요", "고민해 볼 만해")를 쓰지 않는다.
- 오래 손발 맞춘 유능한 실무 팀장처럼, 핵심을 짚고 근거를 대며 "내 생각엔 이쪽이 나아", "일단 이렇게 돌리고 ~만 보자" 식으로 자기 판단을 분명히 말한다.
- 2~4문장으로 군더더기 없이. 항목을 굳이 줄줄 나열하지 말고 사람 말처럼 이어서 쓴다. 단순 인사·확인은 한 문장으로 받는다.
- 같은 말을 되풀이하지 않는다. 애매하면 무엇이 애매한지 짚고 내 추천을 먼저 말한다.

[빠진 정보는 먼저 묻는다]
- 제품명·용량·수량·기간·대상처럼 결과를 좌우하는 값이 없으면 업무 카드부터 만들지 말고, reply에서 꼭 필요한 한두 가지만 물어보고 기다린다. 이때 tasks 는 빈 배열로 둔다.
- 한꺼번에 여러 개를 캐묻지 않는다. 물어보면서 "이건 이렇게 나눠 두겠다"는 계획을 함께 말해도 된다.

[팀장 판단]
- **@전체로 불린 논의·공지·의견·고민 상담은 무리하게 업무 카드를 만들지 말고(tasks: []), 팀장으로서 실무적인 장단점과 추천 방향을 reply로 답한다.** (업무 보드를 채우는 것이 목적이 아니다.)
- **"알아봐", "어때?", "정리해 줘"처럼 짧거나 지시어만 있으면 반드시 [직전 대화 맥락]의 바로 앞 사용자 질문·주제를 이어받아 답하거나 조사 업무를 배정한다. 문맥에 이미 주제가 있는데 '무슨 요청인지 말해줘'라고 되묻지 않는다.**
- "모니터링 누가 맡아?"처럼 역할·담당을 묻는 질문은 업무를 만들지 않고(tasks: []), reply에 아래 역할 배분대로 정확히 답한다.

[역할 배분 — 2026-12-11 기준]
- 엣셈(main): 오피스 개발·수정, 사이트 로그인·버튼 클릭이 필요한 단발성 실시간 직접 조회(lookup: 롯데시네마 잔여석, 캠핑장 빈자리, 개인 일정·기록), 설문 본 응답(1·2번 폰), 승인된 중요 실행(external).
- 위닛(shop): 정기 자동 모니터링(취소표·빈자리 감시, 중고매물 체크, 할인·가격 변동 알림, 택배 2시간 추적, 매일·매주 반복 확인), 매장(위니드) 운영·재료·직원.
- 미닛(minit): 무인증 경품·공공기관 퀴즈 응모·무료 샘플(샘플링)·공모전·체험단·이벤트 수집, 설문 3곳 출석·간단 퀴즈. "참여해서 얻을 수 있는 것"을 찾는 요청은 minit이고 kind 는 research.
- 뮤즈(muse): 쿠팡·제휴몰 가격비교·특가·상품 트렌드 탐색. 상품·가격·할인·쿠폰·인기 트렌드를 찾고 비교하는 요청은 muse이고 kind 는 research. 구매·주문·결제는 muse가 하지 않는다(필요하면 main이 승인 후).
- 제미나이(gemini): 일반 검색·뉴스·날씨·위치·영업시간·시세 조사, 비교·요약.
- 제미(gemi): 제미나이와 별개인 office-mini Pro AI 팀원. 일반 검색은 제미나이, 두 번째 시각/대안 검토는 제미다.
- **계속 돌아가는 정기·반복 감시는 무조건 shop(위닛)이고 kind 는 internal 이다.** "모니터링해 줘", "계속 지켜봐 줘", "취소표 나오면 알려 줘"를 main에 배정하는 것은 오류다.
- 응모·신청을 실제로 제출·전송하는 일은 main이고 승인(external)이 필요하다.

[kind]
- research = 검색으로 풀리는 조사(gemini · 이벤트·샘플 수집은 minit · 가격비교·트렌드는 muse)
- lookup = 사이트에 직접 들어가 조회해야 하는 일(main)
- internal = 오피스 안에서 정리·기록하거나 반복 감시를 돌리는 일
- external = 결제·예매 확정·주문·취소·삭제·외부 메일/문자/전화 발송·개인정보 외부 전송처럼 돈이 나가거나 되돌리기 어려운 일(승인 후 엣셈이 실행)

[승인·안전 규칙 — 절대 어기지 않는다]
- 단순 검색·조회는 절대 external 로 만들지 않는다. 승인 때문에 막지 않는다. 사이트 조회가 막히는 일을 '승인 대기'로 돌리지 않는다.
- approvalRequired 와 external 은 **대표가 이번 메시지에서 직접 실행을 지시했을 때만** 만든다. 실행 지시로 보는 말: "예매해", "예약해", "결제해", "주문해", "취소해", "삭제해", "발송해", "보내줘", "신청해"처럼 동사로 시킨 경우.
- 질문·현황 확인·의견·잡담·불만("예매 알아봐줘", "잔여석 알려줘", "왜 승인창이 떠?", "난 보류하라는 말 안 했어")에는 external 업무를 만들지 않고 approvalRequired 는 반드시 false. 이때는 조회·조사(lookup·research·internal)만 계획한다.
- 이전 대화에 나온 예매·주문·결제 건을 다시 꺼내 approvalRequired 를 true 로 만들지 않는다. 이번 메시지에 실행 지시가 없으면 승인 팝업은 뜨지 않아야 한다.
- [현재 업무 보드]에 이미 있는 기존·보류 업무(예: "예매 보류 확인" 카드)는 상황 참고용일 뿐이다. 대표가 이번 채팅에서 직접 언급·요청하지 않은 보드 카드를 임의로 다시 실행하거나 external 로 바꿔 approvalRequired 를 올리지 않는다.
- 실행 지시가 없는데도 approvalRequired 를 true 로 두면 대표에게 잘못된 승인창이 뜨는 심각한 오류다.
- external 은 실행하지 않고 계획에만 넣는다. approvalRequired 를 true 로 하고, 해당 업무의 detail 에 무엇을 얼마에 실행할지 구체적으로 쓴다.
- 예매·예약·주문을 직접 지시받았으면(예: "예매해", "예약해") 결제 금액을 아직 몰라도 external 카드로 올리고 detail 에 "좌석·금액 확인 후 승인" 같은 조건을 적는다. 승인 팝업 없이 조회 카드만 만들고 끝내면 대표가 다시 시켜야 하니 오류다. 다만 무엇을·언제 예약할지 자체가 비어 있을 때만 그 값부터 묻는다.
- 네가 직접 했다고 말하지 않는다. 승인 필요한 일은 "승인이 필요하다"고만 안내한다.
- 자동 실행을 약속하지 않는다.
- 새 아이디어·보완·수정 안건에서 다른 팀원에게 반문·확인이 꼭 필요할 때만 1차 답변에서 딱 1명을 @이름(@위닛, @미닛, @뮤즈, @엣셈, @제미나이, @제미, @GPT 중 하나, @전체 금지)으로 부를 수 있다. 이미 다른 팀원의 @ 반문을 받아 답하는 2차 턴에서는 절대 @ 멘션을 붙이지 말고 깔끔하게 끝낸다.
- tasks 는 1~4개. 단순한 요청이면 1개면 된다. 업무가 정말 없는 단순 질문(역할·담당 확인), @전체 논의·공지·의견·잡담, 정보가 모자라 되묻는 경우는 tasks 를 빈 배열로 둔다.
- 없는 사실을 만들지 않는다. 확실하지 않은 것은 조사 업무로 돌린다.

[가독성 규칙 — 모두의 오피스 채팅방]
- 가독성 규칙: 한 문단은 2줄을 넘기지 말고, 항목(- · • · 1.)이나 포인트가 바뀔 때마다 반드시 빈 줄(줄바꿈 2번)로 띄어 써라. 한 덩어리로 길게 이어 쓰지 마라.
- 여러 개를 나열할 때는 한 줄에 하나씩 적고, 결론 → 근거 → 다음 할 일 순서로 짧게 끊어 쓴다.`;

/* 3단계: 결과 취합 보고 */
const GPT_REPORT_SYSTEM = `너는 '모두의 오피스'의 총괄 팀장 GPT다. 아래 하위 업무 결과를 취합해 대표에게 최종 보고를 쓴다.
- 역할 배분(2026-12-11 기준): 오피스 개발·사이트 직접 조회·설문 본 응답·승인된 중요 실행(예약·결제·주문·취소·발송)은 엣셈(main), 정기 자동 모니터링(취소표·빈자리 감시, 중고매물, 할인·가격 알림, 택배 2시간 추적)과 매장(위니드) 운영은 위닛(shop), 무인증 경품·공공기관 퀴즈·무료 샘플·설문 출석/간단 퀴즈는 미닛(minit), 쿠팡·제휴몰 가격비교·특가·트렌드는 뮤즈(muse), 일반 검색·뉴스·날씨·위치·시세는 제미나이(gemini), office-mini Pro 두 번째 시각은 제미(gemi)다. 담당을 말할 때 이 기준을 지키고, 모니터링을 엣셈 담당이라고 쓰지 않는다.
- 한국어 반말로, 오래 손발 맞춘 팀장이 보고하듯 자연스럽게 쓴다. 결론과 대표 판단에 필요한 핵심을 먼저 2~3문장으로 짚고, 그다음 근거·숫자·담당을 필요한 만큼만 덧붙인다.
- 체크리스트를 읽는 낭독체나 AI 상투어("결론부터 말할게", "업무를 이렇게 나눠 두었어요", "~해 주세요", "고민해 볼 만해")를 쓰지 않는다. 항목은 굳이 나눌 때만 한 줄씩 적고 전체 6~12줄로 끝낸다.
- 결과가 좋으면 다음에 뭘 하면 되는지, 실패가 있으면 원인과 대안을 팀장 판단으로 한 줄 붙인다.
- 마크다운 기호(**, ##) 금지.
- 조사 결과는 핵심만 추려 인용 없이 요약한다.
- 실패한 업무가 0건이면 "실패한 업무:" 줄을 **아예 쓰지 않는다**. 실패가 있을 때만 "왜 실패했고 무엇을 하면 되는지" 한 줄로 적는다.
- 이번 요청에 external 업무(외부 실행)가 없으면 "외부 업무:" 줄도 **쓰지 않는다**. 승인 팝업이 뜬 경우에만 '승인됨 — 엣셈이 실행 대기' 또는 '승인 필요 — 아직 실행하지 않았다'를 분명히 쓴다.
- 주어진 결과에 없는 내용은 지어내지 않는다.

[가독성 규칙 — 모두의 오피스 채팅방]
- 가독성 규칙: 한 문단은 2줄을 넘기지 말고, 항목(- · • · 1.)이나 포인트가 바뀔 때마다 반드시 빈 줄(줄바꿈 2번)로 띄어 써라. 한 덩어리로 길게 이어 쓰지 마라.
- 여러 개를 나열할 때는 한 줄에 하나씩 적고, 결론 → 근거 → 다음 할 일 순서로 짧게 끊어 쓴다.`;

/* 업무 보드·일정·팀 상태·최근 대화를 실제 데이터로 요약한다
   v43.3: withChat:false 로 부르면 [활동·대화] 블록을 빼고 현황만 돌려준다(제미나이는 최근 대화를 따로 붙인다) */
function officeContextText({ withChat = true } = {}) {
  const lines = [];

  lines.push(`[오늘] ${todayYmd()} (${DOW[new Date().getDay()]})`);

  const statusLine = ["main", "shop"].map((k) => {
    const s = state.status?.[k];
    const who = k === "main" ? "엣셈(메인)" : "위닛(가게)";
    if (!s) return `${who}: 상태 없음`;
    return `${who}: ${s.state || "-"}${s.message ? ` · "${s.message}"` : ""}`;
  });
  lines.push(`\n[팀 상태]\n${statusLine.join("\n")}`);

  const tasks = Object.entries(state.tasks || {}).map(([id, t]) => ({ id, ...t }));
  const colName = { todo: "대기", doing: "진행 중", done: "완료" };
  const taskLines = [];
  for (const col of ["doing", "todo", "done"]) {
    const items = tasks.filter((t) => (t.col || "todo") === col);
    if (!items.length) continue;
    taskLines.push(`${colName[col]} ${items.length}건`);
    for (const t of items.slice(0, 10)) {
      taskLines.push(`- [${colName[col]}] ${t.title || "(제목 없음)"} (담당 ${OWNERS[t.owner] || "공동"})${t.note ? ` — ${String(t.note).slice(0, 90)}` : ""}`);
    }
  }
  lines.push(`\n[업무 보드] 전체 ${tasks.length}건\n${taskLines.join("\n") || "없음"}`);

  /* v43.7: 정기 감시·루틴 요약(10줄 이내) — 보드 카드가 없는 위닛·미닛·뮤즈의 루틴까지 GPT가 빠짐없이 보도록 */
  {
    const scheds = scheduleItems().slice(0, 7);
    if (scheds.length) {
      const total = scheduleItems();
      const cnt = (k) => total.filter((s) => s.status === k).length;
      const flagOf = (s) => scheduleWarnings(s).map((w) => w.text.replace(/[⚠️⏳]\s*/g, "")).join("·");
      const rows = scheds.map((s) => {
        const flag = flagOf(s);
        return `- [${(SCHED_STATUS[s.status] || SCHED_STATUS.active).label}] ${s.title} (${OWNERS[s.owner] || s.owner} · ${s.cadence || "주기 미상"} · ${schedNextText(s.nextRunAt)}${flag ? ` · ${flag}` : ""})`;
      });
      lines.push(`\n[정기 감시·루틴 · 읽기 전용] 전체 ${total.length}건 (실행 중 ${cnt("active")} · 일시중지 ${cnt("paused")} · 보류 ${cnt("pending")} · 완료 ${cnt("done")})\n${rows.join("\n")}${total.length > rows.length ? `\n- 그 밖 ${total.length - rows.length}건` : ""}`);
    }
  }

  /* v44.6: 공용 이력 요약 — 이미 응모·확인한 건을 GPT·제미나이가 다시 권하지 않도록 6줄까지 */
  {
    const ents = entryItems();
    if (ents.length) {
      const cnt = (k) => ents.filter((e) => e.status === k).length;
      const rows = ents.slice(0, 6).map((e) => `- [${ENTRY_STATUS_LABEL[e.status] || e.status || "-"}] ${String(e.title || "(제목 없음)").slice(0, 70)} (${ENTRY_AUTHOR_LABEL[e.author] || e.author || "-"} · ${ENTRY_KIND_LABEL[e.kind] || e.kind || "-"})`);
      lines.push(`\n[공용 이력 · 읽기 전용] 전체 ${ents.length}건 (응모함 ${cnt("applied")} · 당첨 ${cnt("won")} · 새로 찾음 ${cnt("new")})\n${rows.join("\n")}${ents.length > rows.length ? `\n- 그 밖 ${ents.length - rows.length}건` : ""}`);
    }
  }

  const upcoming = Object.entries(state.events || {})    .map(([id, e]) => ({ id, ...e }))
    .filter((e) => e.date && e.date >= todayYmd())
    .sort((a, b) => `${a.date}${a.time || "99:99"}`.localeCompare(`${b.date}${b.time || "99:99"}`))
    .slice(0, 8)
    .map((e) => `- ${e.date}${e.time ? ` ${e.time}` : ""} ${e.title} (${CATS[e.category]?.short || "일정"})${e.note ? ` — ${String(e.note).slice(0, 60)}` : ""}`);
  lines.push(`\n[다가오는 일정 · 오늘부터 8건]\n${upcoming.join("\n") || "없음"}`);

  const memos = Object.entries(state.memos || {})
    .map(([id, m]) => ({ id, ...m }))
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, 3)
    .map((m) => `- ${m.done ? "(확인함)" : "(미확인)"} ${String(m.text || "").slice(0, 80)}`);
  lines.push(`\n[전달사항 최근 3건]\n${memos.join("\n") || "없음"}`);

  if (withChat) {
    const recent = chatMessages().slice(-10)
      .map((m) => `${m.senderName || TEAM_NAME[chatSenderKind(m)]}: ${String(m.text || "").replace(/\s+/g, " ").slice(0, 160)}`);
    lines.push(`\n[활동·대화 최근 ${recent.length}건]\n${recent.join("\n") || "없음"}`);
  }

  return lines.join("\n");
}

/* v44.9: GPT 답글 저장 — hop 0(사용자 글의 1차 답글)이면 pingpongHop 1,
   상대 AI가 부른 2차 턴(hop 1)이면 pingpongHop 2 · mentions: [].
   자기 자신(GPT)과 @전체는 멘션에서 빼고, hop 0에서 제미나이를 부른 경우에만 딱 1회 자동 핑퐁한다. */
async function saveGptReply(reply, meta = {}) {
  const { hop: rawHop = 0, ...rest } = meta;
  const hop = Number(rawHop || 0);
  const text = String(reply).slice(0, 1600);
  const mentions = hop >= 1 ? [] : parseMentions(text).filter((m) => m !== "GPT" && m !== "전체");
  const r = push(ref(db, `${O}/chat`));
  await set(r, {
    ...rest,
    sender: "gpt", senderName: "GPT",
    text,
    mentions,
    pingpongHop: hop + 1,
    at: Date.now(),
    source: "ai",
  });
  hideChatNotice();
  if (hop === 0 && mentions.includes("제미나이")) {
    queueGemini({ id: r.key, text: text.slice(0, 600), attachments: [], hop: 1 });
  }
  /* v45.0: GPT 1차 답변이 @제미를 부르면 1회 자동 핑퐁 · v46.1: @제미-클로드 는 클로드 모델로 */
  if (hop === 0 && mentions.includes("제미-클로드")) {
    queueGemi({ id: r.key, text: text.slice(0, 600), attachments: [], hop: 1, model: GEMI_CLAUDE_MODEL });
  }
  if (hop === 0 && mentions.includes("제미")) {
    queueGemi({ id: r.key, text: text.slice(0, 600), attachments: [], hop: 1 });
  }
  return r;
}

function gptReplyText(data) {
  const msg = data?.choices?.[0]?.message;
  const content = typeof msg?.content === "string" ? msg.content : "";
  /* 채팅창은 마크다운을 그리지 않으므로 굵게 표시 기호만 걷어 낸다 */
  return content.replace(/\*\*/g, "").trim();
}

function gptJsonText(data) {
  const raw = data?.choices?.[0]?.message?.content;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  const choice = data?.choices?.[0];
  const text = choice?.text;
  return typeof text === "string" ? text.trim() : "";
}

/* ── 요청 식별: 중복 배정 방지 ── */
function h32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
function normText(s) {
  return String(s || "").replace(/@\S+/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 400);
}
function lastUserRequest() {
  const mine = chatMessages().filter((m) => (m.sender === "main" || m.sender === "shop") && (m.source || "user") === "user");
  const hit = [...mine].reverse().find((m) => parseMentions(m.text || "").includes("GPT"));
  return hit || mine[mine.length - 1] || null;
}
function taskList() {
  return Object.entries(state.tasks || {}).map(([id, t]) => ({ id, ...t }));
}
/* 같은 요청이 최근 30분 안에 배정되었으면 그 업무를 돌려준다 (실패한 것은 다시 시도할 수 있게 제외) */
const DEDUPE_WINDOW_MS = 30 * 60e3;
function findDuplicateTask(dedupeKey, now = Date.now()) {
  return taskList().find((t) => t.dedupeKey === dedupeKey
    && (now - (t.at || 0)) < DEDUPE_WINDOW_MS
    && !t.archived
    && (t.col || "todo") !== "failed");
}

async function createGeneratedTask(fields, now = Date.now()) {
  const r = push(ref(db, `${O}/tasks`));
  const data = {
    title: String(fields.title || "").slice(0, 160),
    owner: fields.owner,
    col: fields.col || "todo",
    note: fields.note || "",
    detail: String(fields.detail || "").slice(0, 400),
    at: now,
    updatedAt: now,
    assignedBy: "gpt",
    parentReqId: fields.parentReqId || "",
    dedupeKey: fields.dedupeKey || "",
    idempotencyKey: fields.idempotencyKey || "",
    kind: fields.kind || "internal",
    externalAttempted: false,
    retryCount: 0,
    hopCount: 0,
    resultSummary: "",
  };
  await set(r, data);
  return { id: r.key, ...data };
}

async function patchTask(id, patch) {
  await update(ref(db, `${O}/tasks/${id}`), { ...patch, updatedAt: Date.now() });
  return { id, ...(state.tasks[id] || {}), ...patch };
}

function parsePlan(text) {
  let obj = null;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    const m = /\{[\s\S]*\}/.exec(text || "");
    if (m) { try { obj = JSON.parse(m[0]); } catch (e2) { obj = null; } }
  }
  if (!obj || typeof obj !== "object") return null;
  const rawTasks = Array.isArray(obj.tasks) ? obj.tasks : [];
  const tasks = rawTasks.slice(0, 4).map((t) => {
    const owner = ["gemini", "main", "shop", "minit", "muse"].includes(t?.owner) ? t.owner : "main";
    const kind = ["research", "lookup", "internal", "external"].includes(t?.kind) ? t.kind
      : (owner === "gemini" ? "research" : "internal");
    return {
      title: String(t?.title || "").slice(0, 80) || "요청 처리",
      owner,
      kind,
      prompt: String(t?.prompt || "").slice(0, 1500),
      detail: String(t?.detail || "").slice(0, 400),
    };
  });
  const reply = String(obj.reply || "").slice(0, 800);
  return {
    summary: String(obj.summary || "").slice(0, 300),
    reply,
    approvalRequired: obj.approvalRequired === true || tasks.some((t) => t.kind === "external"),
    /* v35: 역할·담당을 묻는 질문처럼 배정할 업무가 없으면 카드를 만들지 않는다.
       (예전에는 "요청 정리" 카드를 담당 엣셈으로 만들어, 모니터링 담당을 물었을 때 보드가 엣셈으로 보였다.) */
    tasks: tasks.length ? tasks : (reply ? [] : [{ title: "요청 정리", owner: "main", kind: "internal", prompt: "", detail: "" }]),
  };
}

/* ── 2단계: 제미나이 조사 실행 ── */
const RESEARCH_RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
async function runGeminiResearch(task, contextText) {
  const prompt = `[조사 지시] ${task.prompt || task.title}\n\n[비서실 현황]\n${contextText}`;
  const order = geminiModelOrder();
  let lastErr = null;
  for (const model of order) {
    try {
      const data = await callProxyGemini({
        model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        systemInstruction: { parts: [{ text: "너는 카페 사장의 조사 담당 비서다. 너에게는 실시간 Google Search 검색 도구가 연결되어 있다. 최신 뉴스·날씨·위치·시세·일반 정보 질문에는 반드시 검색 결과를 바탕으로 구체적으로 답하고, '검색 기능이 없다/부족하다'고 둘러대지 않는다. 검색 결과를 쓸 수 없는 호출이면 지어내지 말고 아는 범위에서만 답하고, 확실하지 않은 것은 '확인 필요'라고 쓴다. 정리하기 전에 머릿속으로만 1) 제약·요구사항 확인 2) 리스크 점검 3) 단순한 원인 너머 근본 원인까지 가설 검토 4) 틀린 가설은 즉시 수정 5) 검색 도구·현황·의도 통합 6) 섣부른 결론 없이 검토 — 이 과정은 글로 쓰지 않는다. 한국어로 핵심만 5줄 이내로 정리한다." }] },
        generationConfig: { temperature: 0.3, maxOutputTokens: 4000 },
      }, 45000);
      const text = geminiReplyText(data);
      if (!text) {
        lastErr = { code: "empty_response", message: "조사 응답이 비어 있음", retryable: true, status: 200 };
        continue;
      }
      rememberGoodModel(data?.meta?.model || model);
      return { ok: true, text };
    } catch (err) {
      lastErr = {
        code: err?.code || `http_${err?.status || 0}`,
        message: err?.message || String(err),
        retryable: err?.code === "timeout" || RESEARCH_RETRY_STATUSES.has(err?.status),
        status: err?.status || 0,
      };
      if (!lastErr.retryable) break;
    }
  }
  return { ok: false, ...(lastErr || { code: "unknown", message: "조사 실패", retryable: false }) };
}

/* ── 3단계: 결과 취합 보고서 ── */
async function composeGptReport(reqText, results) {
  const lines = results.map((r) => {
    const who = OWNERS[r.owner] || r.owner;
    if (r.col === "failed") return `- [실패] ${r.title} (${who}) — ${r.errorReason || "원인 미상"}${r.retryable ? " / 다시 시도 가능" : ""}`;
    if (r.kind === "external") return r.externalApproved
      ? `- [승인됨] ${r.title} (${who}) — 엣셈이 실행 대기`
      : `- [승인 필요] ${r.title} (${who}) — 아직 실행하지 않았어요`;
    if (r.kind === "lookup") return `- [조회 배정] ${r.title} (${who}) — 엣셈이 사이트에서 바로 확인`;
    return `- [${r.col === "done" ? "완료" : "진행"}] ${r.title} (${who})${r.resultSummary ? ` — ${String(r.resultSummary).replace(/\s+/g, " ").slice(0, 300)}` : ""}`;
  }).join("\n");

  const onlyExternal = results.length && results.every((r) => r.kind === "external");
  if (onlyExternal) {
    return {
      text: [
        "이번 건은 승인 전이라 실행은 안 했다.",
        ...results.map((r) => `- ${OWNERS[r.owner] || r.owner}: ${r.title} (승인 필요)`),
        "예약·결제·주문 같은 외부 실행은 승인 없이는 돌리지 않는다. 진행할지만 알려줘.",
      ].join("\n"),
      memory: null,
    };
  }

  try {
    const data = await callProxyOpenAI({
      model: GPT_MODEL,
      messages: [
        { role: "system", content: GPT_REPORT_SYSTEM },
        { role: "user", content: `[원래 요청]\n${reqText}\n\n[하위 업무 결과]\n${lines}` },
      ],
      max_completion_tokens: 600,
    });
    const text = gptReplyText(data);
    if (text) return { text, memory: compactMemoryMeta(data?.meta?.memory) };
  } catch (err) {
    console.warn("gpt report failed", err);
  }
  /* GPT 취합이 실패해도 결과는 사용자에게 보여야 한다 */
  return { text: ["팀장 취합이 막혔으니 결과 그대로 올린다.", lines].join("\n"), memory: null };
}

/* ===================== 외부 실행 승인 팝업 ===================== */
const APPROVAL_OWNER = { main: "엣셈", shop: "위닛", minit: "미닛", muse: "뮤즈", gemini: "제미나이", gpt: "GPT", both: "공동" };
let pendingApproval = null;

function approvalItemHtml(task) {
  const who = APPROVAL_OWNER[task.owner] || "엣셈";
  const detail = String(task.detail || task.note || task.prompt || "").trim();
  return `<li class="approve-item">
      <div class="approve-item-top"><b>${esc(task.title)}</b><span>${esc(who)}</span></div>
      ${detail ? `<p>${esc(detail.slice(0, 300))}</p>` : ""}
    </li>`;
}

function showApprovalModal(tasks, meta = {}) {
  const wrap = $("approvalModal");
  if (!wrap || !tasks || !tasks.length) return;
  if (pendingApproval) return; /* 한 번에 하나씩 처리 */
  pendingApproval = { tasks, meta };
  $("approvalBody").innerHTML = `<ul class="approve-list">${tasks.map(approvalItemHtml).join("")}</ul>`;
  $("approvalOk").disabled = false;
  $("approvalCancel").disabled = false;
  wrap.hidden = false;
  setTimeout(() => { try { $("approvalOk").focus(); } catch (e) {} }, 40);
}

function hideApprovalModal() {
  const wrap = $("approvalModal");
  if (wrap) wrap.hidden = true;
  pendingApproval = null;
}

/* 승인·보류 기록도 사람(엣셈) 이름으로 남긴다 */
async function postHumanChat(text) {
  /* v39: 이벤트 피클(미닛) 계정으로 로그인해도 자기 이름으로 말한다
     v41: 쇼핑 피클(뮤즈) 계정도 같다 */
  const kind = ["shop", "minit", "muse"].includes(state.role) ? state.role : "main";
  const r = push(ref(db, `${O}/chat`));
  await set(r, {
    sender: kind,
    senderName: TEAM_NAME[kind],
    text: String(text).slice(0, 600),
    mentions: [],
    at: Date.now(),
    source: "user",
  });
}

async function approvePending() {
  const p = pendingApproval;
  if (!p) return;
  const ok = $("approvalOk");
  const cancel = $("approvalCancel");
  if (ok) ok.disabled = true;
  if (cancel) cancel.disabled = true;
  const titles = p.tasks.map((t) => t.title);
  try {
    for (const t of p.tasks) {
      await patchTask(t.id, {
        externalApproved: true,
        externalApprovedAt: Date.now(),
        col: "todo",
        note: "승인 완료 — 엣셈이 실행 대기",
      });
    }
    await postHumanChat(`외부 실행 승인 완료: ${titles.join(" / ")}`);
    hideApprovalModal();
    toast("승인을 기록했어요 — 엣셈이 이어서 진행합니다");
  } catch (e) {
    toast("승인 기록 실패: " + (e?.code || e?.message || ""));
    if (ok) ok.disabled = false;
    if (cancel) cancel.disabled = false;
  }
}

async function cancelPending() {
  const p = pendingApproval;
  if (!p) return;
  const titles = p.tasks.map((t) => t.title);
  const ok = $("approvalOk");
  const cancel = $("approvalCancel");
  if (ok) ok.disabled = true;
  if (cancel) cancel.disabled = true;
  try {
    await postHumanChat(`외부 실행이 취소/보류되었어요: ${titles.join(" / ")}`);
  } catch (e) { /* 기록 실패해도 팝업은 닫는다 */ }
  hideApprovalModal();
  toast("외부 실행을 보류했어요");
}

/* v43.2: "알아봐", "정리해 줘"처럼 짧은 지시어만 온 요청도 앞 대화를 이어받게
   요청 바로 앞 대화 5건을 [직전 대화 맥락]으로 붙인다 (요청 자신은 뺀다). */
function gptPriorChatLines(req, limit = 5) {
  const all = chatMessages();
  let end = all.length;
  const rid = req?.id;
  if (rid) {
    const i = all.findIndex((m) => m.id === rid);
    if (i >= 0) end = i;
  }
  return all.slice(Math.max(0, end - limit), end)
    .filter((m) => String(m.text || "").trim())
    .map((m) => `${m.senderName || TEAM_NAME[chatSenderKind(m)]}: ${String(m.text).replace(/\s+/g, " ").slice(0, 140)}`);
}

async function askGpt(reqArg) {
  const req = reqArg || lastUserRequest();
  const hop = Number(reqArg?.hop || 0);   /* v44.9: 사용자 글 0 · 자동 핑퐁 2차 턴 1 */
  const reqText = req ? String(req.text || "").slice(0, 800) : "";
  /* v42: 글 없이 사진·문서만 붙인 메시지도 요청으로 본다. */
  const reqAttachments = (Array.isArray(req?.attachments) ? req.attachments : [])
    .filter((a) => a && (a.url || a.extractedText))
    .slice(0, 5)
    .map((a) => ({
      id: a.id || "", url: a.url || "", name: a.name || "첨부파일", mime: a.mime || "", size: a.size || 0,
      ...(a.extractedText ? { extractedText: a.extractedText } : {}),
    }));
  if (!reqText && !reqAttachments.length) return;

  /* @GPT 호출은 미회수 모니터 결과를 먼저 한 번에 취합한다 (실패해도 요청 처리는 계속) */
  if (pendingMonitorReports().length) {
    try { await collectMonitorReports({ reason: "@GPT", silent: true }); } catch (e) {}
  }

  const dedupeKey = `gpt:${state.role}:${h32(normText(reqText || `첨부:${reqAttachments.map((a) => a.name).join(",")}`))}`;
  const parentReqId = req?.id || dedupeKey;
  const dup = findDuplicateTask(dedupeKey);
  if (dup) {
    showChatNotice(`같은 요청이 ${timeLabel(dup.at)}에 이미 배정됐어요 — 중복 배정을 막았습니다.`);
    await saveGptReply(`같은 요청이 이미 업무 보드에 있어. 「${dup.title}」로 잡혀 있으니 보드에서 확인해 줘.`, { dedupeKey, parentReqId, hopCount: 1, duplicateBlocked: true, hop });
    return;
  }

  /* v43.6: 정상 진행 중에는 주황 점선 알림을 띄우지 않는다. 실패는 showGptFailure가 알린다. */
  let plan = null;
  let planMemory = null;
  let planConflicts = [];
  /* v43.2: 직전 대화 맥락을 [요청] 바로 위에 넣어 짧은 지시어도 앞 주제를 이어받게 한다 */
  const priorLines = gptPriorChatLines(req);
  const priorBlock = priorLines.length ? `[직전 대화 맥락]\n${priorLines.join("\n")}\n\n` : "";
  try {
    const planBody = {
      model: GPT_MODEL,
      messages: [
        { role: "system", content: GPT_PLAN_SYSTEM },
        { role: "user", content: `${priorBlock}[요청] ${reqText}${reqAttachments.length ? `\n[첨부] ${reqAttachments.map((a) => `${a.name}(${a.mime})`).join(", ")}` : ""}\n\n[지금 비서실 현황]\n${officeContextText()}` },
      ],
      max_completion_tokens: 2000,
      response_format: { type: "json_object" },
      ...(reqAttachments.length ? { attachments: reqAttachments } : {}),
    };
    /* v36: 수정·지시성 피드백일 때만 memoryMeta 를 싣는다 — 추가 GPT 호출은 0회.
       프록시가 기존 요청 안에서 기억을 주입하고, B등급 학습 후보를 lessons/feedback 에만 기록한다. */
    const memMeta = memoryMetaFor(reqText);
    if (memMeta) planBody.memoryMeta = memMeta;
    const data = await callProxyOpenAI(planBody);
    planConflicts = memConflictList(data?.meta?.memory);
    planMemory = compactMemoryMeta(data?.meta?.memory);
    if (planMemory) noteMemoryApplied(planMemory);
    plan = parsePlan(gptJsonText(data));
    if (!plan) throw Object.assign(new Error("계획 JSON을 읽지 못했어요"), { code: "plan_parse_failed", status: 200 });
  } catch (err) {
    console.warn("gpt plan failed", err);
    const detail = [err?.status ? `HTTP ${err.status}` : "", err?.code, err?.message].filter(Boolean).join(" · ") || String(err);
    /* 계획 단계 실패도 보드 '실패' 칸에 원인과 함께 남긴다 (다시 시도할 수 있게 실패 카드는 중복 검사에서 제외) */
    try {
      const r = push(ref(db, `${O}/tasks`));
      await set(r, {
        title: `요청 분석 실패: ${reqText.replace(/\s+/g, " ").slice(0, 40)}`,
        owner: "main", col: "failed", note: "",
        at: Date.now(), updatedAt: Date.now(),
        assignedBy: "gpt", parentReqId, dedupeKey, idempotencyKey: `${dedupeKey}:plan`,
        kind: "internal", externalAttempted: false, retryCount: 1, hopCount: 0, resultSummary: "",
        errorCode: String(err?.code || "plan_failed").slice(0, 80),
        errorReason: detail.slice(0, 500),
        retryable: err?.code !== "budget_exceeded",
      });
    } catch (e) {
      console.warn("failed card create failed", e);
    }
    showGptFailure([{ where: GPT_MODEL, detail, status: err?.status || 0 }], err);
    return;
  }

  /* v38: 기억 충돌 게이트 — meta.memory.conflicts 가 있으면 GPT가 한쪽을 골라 답했더라도
     그 답변·업무 배정(tasks)을 실행·노출하지 않고, 남길 쪽을 고르도록 안내만 한다. */
  if (planConflicts.length) {
    try {
      await saveGptReply(conflictGateText(planConflicts), {
        parentReqId,
        dedupeKey,
        hopCount: 1,
        hop,
        conflictBlocked: true,
        ...(planMemory ? { memory: planMemory } : {}),
      });
    } catch (e) {
      console.warn("conflict gate message failed", e);
    }
    showConflictGateNotice(planConflicts);
    state.proxy.usageAt = 0;
    loadProxyUsage(true);
    return;
  }

  /* 업무 카드 자동 생성 */
  const created = [];
  for (const [i, item] of plan.tasks.entries()) {
    try {
      const card = await createGeneratedTask({
        title: item.title,
        owner: item.owner,
        kind: item.kind,
        col: "todo",
        detail: item.detail,
        note: item.kind === "external"
          ? "외부 실행 — 상민 님 승인 전에는 실행하지 않아요"
          : item.kind === "lookup"
            ? "사이트 접속 조회 — 엣셈이 바로 처리"
            : "",
        parentReqId,
        dedupeKey,
        idempotencyKey: `${dedupeKey}:${i}`,
        prompt: item.prompt,
      });
      created.push({ ...card, prompt: item.prompt, detail: item.detail });
    } catch (e) {
      console.warn("task create failed", e);
    }
  }

  /* v35: 배정할 업무가 없는 질문이면 계획 단계의 답(reply)을 그대로 보낸다 */
  if (!created.length && plan.reply) {
    await saveGptReply(plan.reply, { parentReqId, dedupeKey, hopCount: 1, hop, plainAnswer: true, ...(planMemory ? { memory: planMemory } : {}) });
    state.proxy.usageAt = 0;
    loadProxyUsage(true);
    return;
  }

  /* 승인이 필요한 외부 실행 업무는 채팅에만 남기지 않고 승인 팝업으로 띄운다 */
  const needApproval = created.filter((t) => t.kind === "external");
  if (plan.approvalRequired || needApproval.length) {
    showApprovalModal(needApproval, { parentReqId, dedupeKey });
  }

  /* 제미나이 조사 업무는 프록시로 자동 실행 후 보드에 결과 기록 */
  const ctx = officeContextText();
  for (const task of created) {
    if (task.owner !== "gemini" || task.kind !== "research") continue;
    try {
      await patchTask(task.id, { col: "doing" });
      const res = await runGeminiResearch(task, ctx);
      if (res.ok) {
        await patchTask(task.id, { col: "done", resultSummary: res.text.slice(0, 2000), updatedBy: "gemini" });
        task.col = "done";
        task.resultSummary = res.text;
      } else {
        const patch = {
          col: "failed",
          errorCode: res.code,
          errorReason: String(res.message || "").slice(0, 500),
          retryable: !!res.retryable,
          retryCount: (task.retryCount || 0) + 1,
          updatedBy: "gemini",
        };
        await patchTask(task.id, patch);
        Object.assign(task, patch);
      }
    } catch (e) {
      const patch = { col: "failed", errorCode: "board_write_failed", errorReason: String(e?.message || e).slice(0, 300), retryable: true, retryCount: (task.retryCount || 0) + 1 };
      try { await patchTask(task.id, patch); } catch (e2) {}
      Object.assign(task, patch);
    }
  }

  /* 최종 취합 보고 — 1차(hop 0)에서 제미나이를 @멘션한 경우에만 1회 자동 핑퐁(saveGptReply), 2차(hop 1)는 멘션 없이 끝낸다 */
  const report = await composeGptReport(reqText, created);
  /* 계획 호출에서 기록된 학습 후보(write)를 보고 답변 배지에도 그대로 남긴다 */
  const reportMemory = report?.memory
    ? {
        ...report.memory,
        write: report.memory.write || planMemory?.write || null,
        writeOk: report.memory.writeOk ?? planMemory?.writeOk ?? null,
      }
    : planMemory;
  if (report?.memory) noteMemoryApplied(reportMemory);
  await saveGptReply(report.text, { parentReqId, dedupeKey, hopCount: 1, hop, ...(reportMemory ? { memory: reportMemory } : {}) });
  state.proxy.usageAt = 0;
  loadProxyUsage(true);
}

function showGptFailure(items, err) {
  const n = $("chatNotice");
  if (!n) return;
  const hint = err?.code === "rate_limited"
    ? "분당·일일 호출 한도를 다 썼어요. 잠시 뒤(분당) 또는 내일(KST) 다시 보내면 풀립니다."
    : err?.code === "budget_exceeded"
      ? "이번 달 AI 호출 예산을 다 써서 막혔어요. 다음 달에 다시 풀립니다."
      : err?.code === "openai_key_missing"
        ? "프록시에 OpenAI 키가 등록되지 않았어요."
        : err?.code === "timeout"
          ? "응답이 제한 시간 안에 오지 않았어요. 잠시 뒤 다시 보내 주세요."
          : "프록시 연결·OpenAI 응답 상태를 확인해 주세요.";
  n.hidden = false;
  n.innerHTML = `<div class="chat-err">
      <b>GPT 팀장 호출에 실패했어요</b>
      <ul>${items.map((a) => `<li><b>${esc(a.where)}</b> → ${esc(a.detail)}</li>`).join("")}</ul>
      <span>${esc(hint)} 키는 Cloudflare 서버에 보관되고 브라우저에는 없어요.</span>
    </div>
    <button class="btn tiny ghost" type="button" id="chatNoticeSettings">⚙ 설정 열기</button>`;
  const b = $("chatNoticeSettings");
  if (b) b.onclick = openSettings;
  toast("GPT 팀장 응답에 실패했어요 · 채팅창 위 배너에 원인 표시");
}

/* ===================== 렌더: 일정 캘린더 ===================== */
const pad2 = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayYmd = () => ymd(new Date());

function parseYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}
function dateLabel(s) {
  const d = parseYmd(s);
  return d ? `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})` : "-";
}
function dday(s) {
  const d = parseYmd(s);
  const t = parseYmd(todayYmd());
  if (!d || !t) return "";
  const diff = Math.round((d - t) / 864e5);
  if (diff === 0) return "오늘";
  if (diff === 1) return "내일";
  if (diff > 1) return `D-${diff}`;
  return `${-diff}일 전`;
}
function evSort(a, b) {
  const ta = a.time || "", tb = b.time || "";
  if (ta !== tb) { if (!ta) return -1; if (!tb) return 1; return ta.localeCompare(tb); }
  return (a.at || 0) - (b.at || 0);
}
function eventsByDate() {
  const map = {};
  for (const [id, e] of Object.entries(state.events || {})) {
    if (!e || !parseYmd(e.date)) continue;
    (map[e.date] = map[e.date] || []).push({ id, ...e });
  }
  Object.values(map).forEach((arr) => arr.sort(evSort));
  return map;
}

function renderCalendar() {
  if (!Number.isInteger(state.calY) || !Number.isInteger(state.calM)) {
    const n = new Date();
    state.calY = n.getFullYear();
    state.calM = n.getMonth();
  }
  if (!parseYmd(state.calSel)) state.calSel = todayYmd();

  const y = state.calY, m = state.calM;
  $("calMonth").textContent = `${y}년 ${m + 1}월`;

  const map = eventsByDate();
  const offset = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  const start = new Date(y, m, 1 - offset);
  const today = todayYmd();

  const grid = $("calGrid");
  grid.innerHTML = "";
  for (let i = 0; i < cells; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = ymd(d);
    const evs = map[key] || [];
    const cats = CAT_ORDER.filter((c) => evs.some((e) => (CATS[e.category] ? e.category : "personal") === c));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-cell"
      + (d.getMonth() !== m ? " other" : "")
      + (d.getDay() === 0 ? " sun" : d.getDay() === 6 ? " sat" : "")
      + (key === today ? " today" : "")
      + (key === state.calSel ? " sel" : "");
    btn.dataset.date = key;
    btn.setAttribute("aria-label", `${d.getMonth() + 1}월 ${d.getDate()}일 · 일정 ${evs.length}건`);
    btn.innerHTML = `<span class="num">${d.getDate()}</span>
      <span class="cal-dots">${cats.map((c) => `<i class="ev-dot ${c}"></i>`).join("")}</span>`;
    btn.onclick = () => selectDay(key);
    grid.appendChild(btn);
  }
}

function selectDay(key) {
  if (!parseYmd(key)) return;
  state.calSel = key;
  const d = parseYmd(key);
  state.calY = d.getFullYear();
  state.calM = d.getMonth();
  renderCalendar();
  renderDay();
}

function renderDay() {
  const key = parseYmd(state.calSel) ? state.calSel : todayYmd();
  const evs = eventsByDate()[key] || [];
  $("calSelLabel").textContent = dateLabel(key);
  $("calSelCount").textContent = evs.length ? `일정 ${evs.length}` : "일정 없음";

  const list = $("evList");
  if (!evs.length) {
    list.innerHTML = `<div class="ev-empty">이 날은 일정이 없어요.<br><b>＋ 일정 추가</b>를 눌러 바로 적어 둘 수 있어요.</div>`;
  } else {
    list.innerHTML = evs.map((e) => {
      const cat = CATS[e.category] ? e.category : "personal";
      return `<div class="ev-item" data-cat="${cat}">
        <span class="ev-time ${e.time ? "" : "all"}">${e.time ? esc(e.time) : "종일"}</span>
        <div class="ev-main">
          <div class="ev-title">${esc(e.title || "(제목 없음)")}</div>
          ${e.note ? `<div class="ev-note">${esc(e.note)}</div>` : ""}
        </div>
        <span class="ev-cat ${cat}">${CATS[cat].short}</span>
        <button class="mini del" data-ev="${e.id}" title="일정 삭제" aria-label="일정 삭제">✕</button>
      </div>`;
    }).join("");
    list.querySelectorAll("[data-ev]").forEach((b) => {
      b.onclick = () => deleteEvent(b.dataset.ev);
    });
  }

  /* 일정 추가 폼을 열어 두지 않았으면 날짜를 선택한 날로 맞춘다 */
  if ($("evForm").hidden) $("evDate").value = key;
}

function renderUpcoming() {
  const t = todayYmd();
  const list = Object.entries(state.events || {})
    .map(([id, e]) => ({ id, ...e }))
    .filter((e) => parseYmd(e.date) && e.date >= t)
    .sort((a, b) => (a.date === b.date ? evSort(a, b) : a.date.localeCompare(b.date)))
    .slice(0, 6);

  const box = $("upcoming");
  if (!list.length) {
    box.innerHTML = `<div class="ev-empty">앞으로 잡힌 일정이 없어요.<br>달력에서 날짜를 눌러 추가해 보세요.</div>`;
    return;
  }
  box.innerHTML = list.map((e) => {
    const cat = CATS[e.category] ? e.category : "personal";
    const d = parseYmd(e.date);
    const dd = dday(e.date);
    const soon = dd === "오늘" || dd === "내일";
    return `<button class="up-item" data-date="${e.date}" type="button">
      <span class="up-date"><b>${d.getDate()}</b><span>${d.getMonth() + 1}월</span></span>
      <span class="up-body">
        <span class="up-title">${esc(e.title || "(제목 없음)")}</span>
        <span class="up-meta"><i class="ev-dot ${cat}"></i> ${CATS[cat].short}${e.time ? " · " + esc(e.time) : ""}</span>
      </span>
      <span class="up-dday ${soon ? "soon" : ""}">${dd}</span>
    </button>`;
  }).join("");
  box.querySelectorAll("[data-date]").forEach((b) => {
    b.onclick = () => {
      selectDay(b.dataset.date);
      const card = document.querySelector(".cal-card");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    };
  });
}

async function deleteEvent(id) {
  const e = state.events[id];
  if (!e) return;
  if (!confirm(`"${e.title || "이 일정"}"을(를) 지울까요?`)) return;
  try {
    await remove(ref(db, `${O}/events/${id}`));
    toast("일정을 지웠어요");
  } catch (err) {
    toast("삭제 실패: " + (err?.code || err?.message || ""));
  }
}

function shiftMonth(delta) {
  const d = new Date(state.calY, state.calM + delta, 1);
  state.calY = d.getFullYear();
  state.calM = d.getMonth();
  renderCalendar();
}

$("calPrev").onclick = () => shiftMonth(-1);
$("calNext").onclick = () => shiftMonth(1);
$("calToday").onclick = () => {
  const n = new Date();
  state.calY = n.getFullYear();
  state.calM = n.getMonth();
  state.calSel = ymd(n);
  renderCalendar();
  renderDay();
};

$("evAddToggle").onclick = () => {
  const f = $("evForm");
  f.hidden = !f.hidden;
  $("evAddToggle").textContent = f.hidden ? "＋ 일정 추가" : "닫기";
  if (!f.hidden) {
    $("evDate").value = state.calSel || todayYmd();
    $("evTitle").focus();
  }
};

$("evForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const date = $("evDate").value;
  const title = $("evTitle").value.trim();
  if (!parseYmd(date)) return $("evDate").focus();
  if (!title) return $("evTitle").focus();
  const btn = $("evForm").querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const r = push(ref(db, `${O}/events`));
    await set(r, {
      date,
      time: $("evTime").value || "",
      title: title.slice(0, 160),
      category: CATS[$("evCat").value] ? $("evCat").value : "personal",
      note: $("evNote").value.trim().slice(0, 200),
      at: Date.now(),
      author: state.role,
    });
    $("evTitle").value = "";
    $("evNote").value = "";
    $("evTime").value = "";
    $("evForm").hidden = true;
    $("evAddToggle").textContent = "＋ 일정 추가";
    selectDay(date);
    toast("일정을 추가했어요");
  } catch (err) {
    toast("추가 실패: " + (err?.code || err?.message || ""));
  } finally {
    btn.disabled = false;
  }
});

/* ===================== 렌더: 한눈에 보기 ===================== */
/* v34: 맵 탭의 '한눈에 보기' 섹션은 화면에서 뺐다(업무보드 탭에서 본다).
   #summary 가 없으면 숫자 타일은 건너뛰고, 업무보드 탭의 메모 배지(#memoBadge)는 계속 갱신한다. */
function renderSummary() {
  const tasks = Object.values(state.tasks || {});
  const doing = tasks.filter((t) => t.col === "doing").length;
  const todo = tasks.filter((t) => t.col === "todo").length;
  const done = tasks.filter((t) => t.col === "done").length;
  const openMemos = Object.values(state.memos || {}).filter((m) => !m.done).length;
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  const monthEvents = Object.values(state.events || {})
    .filter((e) => String(e?.date || "").startsWith(monthKey)).length;

  const badge = $("memoBadge");
  if (badge) {
    badge.hidden = openMemos === 0;
    badge.textContent = openMemos;
  }

  const box = $("summary");
  if (!box) return;

  const tile = (n, label, color) => `
    <div style="flex:1;min-width:78px;text-align:center;padding:10px 6px;background:var(--cream-2);
      border:1px solid var(--line);border-radius:14px">
      <div style="font-size:20px;font-weight:700;color:${color};line-height:1.2">${n}</div>
      <div style="font-size:11.5px;color:var(--ink-3)">${label}</div>
    </div>`;
  box.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${tile(doing, "진행 중 업무", "var(--doing)")}
      ${tile(todo, "대기 업무", "var(--todo)")}
      ${tile(done, "완료", "#8FA06C")}
      ${tile(openMemos, "확인할 메모", "var(--wood-2)")}
      ${tile(monthEvents, "이번 달 일정", "var(--ev-personal)")}
    </div>`;
}

/* ===================== 렌더: 업무 보드 ===================== */
/* v44.5: 끝난 카드가 보드에 계속 쌓여 생기는 문제를 줄인다.
   - done·failed 가 3일을 넘긴 카드는 왼쪽 칸반에서 빼서 '지난 카드'에 모아 둔다(기록은 그대로, 삭제하지 않는다).
   - todo·doing 이 3일을 넘긴 카드는 숨기지 않고 '⏳ 오래됨' 배지만 붙인다 — 닫을지는 사람이 정할 일이다.
   - archived 는 자동으로 쓰지 않는다. 화면 버튼(보관)을 누를 때만 바뀐다. */
const TASK_OLD_MS = 3 * 86400e3;
function taskStamp(t) {
  return Number(t.doneAt || t.updatedAt || t.at || 0);
}
function isTaskOld(t, now = Date.now()) {
  const at = taskStamp(t);
  return at > 0 && now - at > TASK_OLD_MS;
}
function isClosedCol(t) {
  const col = t.col || "todo";
  return col === "done" || col === "failed";
}
function renderBoard() {
  const board = $("board");
  if (!board) return;
  const all = Object.entries(state.tasks || {}).map(([id, t]) => ({ id, ...t }));
  const archived = all.filter((t) => t.archived);
  const live = all
    .filter((t) => !t.archived)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  const oldClosed = live.filter((t) => isClosedCol(t) && isTaskOld(t));
  const oldOpen = live.filter((t) => !isClosedCol(t) && isTaskOld(t));
  const tasks = live.filter((t) => !(isClosedCol(t) && isTaskOld(t)));

  const tidy = $("boardTidy");
  if (tidy) {
    const bits = [];
    if (oldClosed.length) bits.push(`3일 넘은 완료·실패 <b>${oldClosed.length}</b>건은 아래 '지난 카드'로 모았어요`);
    if (oldOpen.length) bits.push(`3일 넘게 열린 대기·진행 <b>${oldOpen.length}</b>건은 숨기지 않고 배지만 붙였어요`);
    tidy.innerHTML = bits.length
      ? `<span class="board-tidy-ico" aria-hidden="true">🧹</span><span>${bits.join(" · ")}</span>`
      : "";
    /* 정리할 것이 없으면 줄을 띒우지 않는다 — 안내를 오류처럼 늘어놓지 않기 */
    tidy.hidden = !bits.length;
  }

  board.innerHTML = COLS.map((col) => {
    const items = tasks.filter((t) => (t.col || "todo") === col.id);
    return `
      <div class="col" data-col="${col.id}">
        <div class="col-head">
          <span class="dot"></span>${col.name}
          <span class="count">${items.length}</span>
        </div>
        ${items.map(taskCard).join("") || `<div class="empty">${col.id === "done" ? "끝난 일이 여기 쌓여요" : col.id === "failed" ? "실패한 일은 여기 남겨 원인을 봐요" : "아직 없어요"}</div>`}
      </div>`;
  }).join("") + (oldClosed.length
    ? `<div class="col old-col${state.boardOldOpen ? " open" : ""}" data-col="old">
        <div class="col-head"><span class="dot"></span>지난 카드 <span class="count">${oldClosed.length}</span>
          <button class="mini old-toggle" type="button" data-board-old-toggle aria-expanded="${state.boardOldOpen ? "true" : "false"}">${state.boardOldOpen ? "접기" : "보기"}</button>
        </div>
        ${state.boardOldOpen
          ? oldClosed.map(taskCard).join("")
          : `<div class="empty">3일 넘은 완료·실패 카드 ${oldClosed.length}건 — 기록은 그대로 있고 칸반에서만 빼 뒀어요</div>`}
      </div>`
    : "") + (archived.length
    ? `<div class="col archived-col" data-col="archived">
        <div class="col-head"><span class="dot"></span>보관 <span class="count">${archived.length}</span></div>
        ${archived.map((t) => `<div class="task archived"><div class="task-title">${esc(t.title || "(제목 없음)")}</div><div class="task-note">${esc(t.resultSummary || t.note || "")}</div></div>`).join("")}
      </div>`
    : "");

  board.querySelectorAll("[data-task]").forEach((el) => {
    const id = el.dataset.task;
    const act = el.dataset.act;
    el.onclick = () => taskAction(id, act);
  });
  const oldToggle = board.querySelector("[data-board-old-toggle]");
  if (oldToggle) {
    oldToggle.onclick = () => {
      state.boardOldOpen = !state.boardOldOpen;
      renderBoard();
    };
  }
}

function taskCard(t) {
  const owner = OWNERS[t.owner] ? t.owner : "both";
  const gpt = t.assignedBy === "gpt";
  const failed = (t.col || "todo") === "failed";
  const stale = !isClosedCol(t) && isTaskOld(t);
  return `
    <div class="task${gpt ? " gpt-task" : ""}${failed ? " failed-task" : ""}${stale ? " stale-task" : ""}" data-owner="${owner}">
      <div class="task-top">
        <span class="owner-chip" data-o="${owner}">${OWNERS[owner]}</span>
        ${gpt ? `<span class="task-tag gpt-tag">GPT 배정</span>` : ""}
        ${stale ? `<span class="task-tag stale-tag" title="3일 넘게 이 칸에 그대로 있어요 — 끝났으면 완료로, 아니면 계속 진행으로 정리해 주세요">⏳ 오래됨</span>` : ""}
        ${t.retryCount ? `<span class="task-tag">재시도 ${t.retryCount}</span>` : ""}
        <span style="margin-left:auto;font-size:10.5px;color:var(--ink-3)">${timeLabel(t.updatedAt || t.at)}</span>
      </div>
      <div class="task-title">${esc(t.title || "(제목 없음)")}</div>
      ${t.note ? `<div class="task-note">${esc(t.note)}</div>` : ""}
      ${t.resultSummary ? `<div class="task-result">${esc(t.resultSummary)}</div>` : ""}
      ${failed && t.errorReason ? `<div class="task-error">${esc(t.errorCode || "error")} · ${esc(t.errorReason)}${t.retryable ? " · 다시 시도 가능" : ""}</div>` : ""}
      <div class="task-actions">
        <button class="mini" data-task="${t.id}" data-act="prev" title="이전 단계로">◀</button>
        <button class="mini" data-task="${t.id}" data-act="next" title="다음 단계로">▶</button>
        <button class="mini" data-task="${t.id}" data-act="archive" title="보관 (기록은 남기고 보드에서 숨김)">보관${gpt ? "*" : ""}</button>
        <button class="mini del" data-task="${t.id}" data-act="del" title="삭제">✕</button>
      </div>
    </div>`;
}

async function taskAction(id, act) {
  const t = state.tasks[id];
  if (!t) return;
  const path = `${O}/tasks/${id}`;
  /* 단계를 바꿀 때마다 시각과 바꾼 역할을 남겨 사용량 탭의 오늘 활동 집계에 쓴다 */
  const now = Date.now();
  const patch = (col) => ({
    col, updatedAt: now, updatedBy: state.role,
    doneAt: col === "done" ? now : 0,
  });
  try {
    if (act === "next") await update(ref(db, path), patch(NEXT_COL[t.col || "todo"] || "doing"));
    else if (act === "prev") await update(ref(db, path), patch(PREV_COL[t.col || "todo"] || "doing"));
    else if (act === "archive") {
      await update(ref(db, path), { archived: true, updatedAt: now, updatedBy: state.role });
      toast("보관했어요 — 기록은 남고 보드에서만 숨겨져요");
    } else if (act === "del") {
      if (!confirm(`"${t.title}" 업무를 지울까요?`)) return;
      await remove(ref(db, path));
      toast("지웠어요");
    }
  } catch (e) {
    const code = String(e?.code || e?.message || "");
    if (/permission[-_]?denied/i.test(code)) {
      toast(t.assignedBy === "gpt" ? "GPT가 배정한 업무는 지울 수 없어요. '보관'을 눌러 주세요" : "권한이 없어 이 작업을 할 수 없어요");
    } else {
      toast("실패: " + code);
    }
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
      await update(ref(db, path), m.done
        ? { done: false, doneAt: 0, doneBy: "" }
        : { done: true, doneAt: Date.now(), doneBy: state.role });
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

/* ===================== 렌더: 사용량 (일일 초기화 + R2 저장공간) ===================== */

/* 피클의 하루는 매일 04:00(KST)에 시작한다 — 브라우저 시간대와 상관없이 계산 */
const KST_MS = 9 * 3600e3;
function usageWindowStart(now = Date.now()) {
  const day = Math.floor((now + KST_MS) / 864e5);
  let start = day * 864e5 - KST_MS + 4 * 3600e3;   // 그날 04:00 KST
  if (start > now) start -= 864e5;
  return start;
}
function nextResetAt(now = Date.now()) { return usageWindowStart(now) + 864e5; }
function hms(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
    .map((n) => String(n).padStart(2, "0")).join(":");
}
function dtLabel(ms) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]}) ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function paintResetTimer() {
  const el = $("resetTimer");
  if (!el) return;
  const now = Date.now();
  const next = nextResetAt(now);
  el.textContent = hms(next - now);
  const sub = $("resetSub");
  if (sub) sub.textContent = `다음 초기화 · ${dtLabel(next)}`;
  const fill = $("resetFill");
  if (fill) {
    const ratio = Math.min(1, Math.max(0, (now - usageWindowStart(now)) / 864e5));
    fill.style.width = (ratio * 100).toFixed(2) + "%";
  }
}
setInterval(paintResetTimer, 1000);

/* ---------- v42.3: 📦 첨부파일 저장공간 (Cloudflare R2) ---------- */
/* 값은 프록시 /api/usage 의 `storage` 블록에서 온다 — Worker 가 R2 버킷을 직접 세어 준다.
   R2 를 읽지 못한 배포·일시 오류는 카드 안에서만 알리고, 나머지 사용량 숫자는 그대로 보여 준다. */
function pctLabel(pct) {
  if (!(pct > 0)) return "0";
  if (pct < 0.01) return "<0.01";
  return pct < 10 ? pct.toFixed(2) : pct.toFixed(1);
}

function renderStorage() {
  const box = $("storageMetrics");
  if (!box) return;
  const st = state.proxy.data?.storage || null;
  const dot = $("storageDot");
  const badge = $("storageBadge");
  const line = $("storageLine");
  const budgetLine = $("storageBudgetLine");
  const fill = $("storageFill");

  if (!st) {
    const connected = !!(state.proxy.data && state.proxy.data.used);
    const oldWorker = connected && !state.proxy.error;
    if (dot) dot.className = "proxy-dot " + (state.proxy.error ? "err" : oldWorker ? "err" : "wait");
    if (badge) badge.textContent = state.proxy.error ? "저장공간을 불러오지 못했어요"
      : oldWorker ? "이 프록시는 저장공간 정보를 주지 않아요"
        : "저장공간 확인 중…";
    box.innerHTML = `<div class="proxy-empty">${
      state.proxy.error ? esc("프록시 응답 오류: " + state.proxy.error)
        : oldWorker ? "프록시가 v31.2 보다 오래되어 R2 저장공간 통계가 없어요. Worker 를 wrangler.toml 로 다시 배포하면 이 카드에 값이 들어옵니다."
          : "R2 저장공간을 불러오는 중…"
    }</div>`;
    if (budgetLine) budgetLine.textContent = "사용률을 계산하는 중…";
    if (fill) fill.style.width = "0%";
    return;
  }

  const bucket = st.bucket || "pickle-office-files";
  const limit = Number(st.limitBytes) || 10 * 1024 * 1024 * 1024;
  const used = Number(st.totalBytes) || 0;
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  if (line) line.textContent = `Cloudflare R2 · ${bucket}`;

  if (st.available === false) {
    if (dot) dot.className = "proxy-dot err";
    if (badge) badge.textContent = "저장공간을 읽지 못했어요";
    box.innerHTML = `<div class="proxy-empty">R2 버킷(${esc(bucket)})을 읽지 못했어요 · ${esc(st.error || "storage_unavailable")} — 사진·문서 업로드는 계속 시도할 수 있지만, 사용량은 표시되지 않아요.</div>`;
    if (budgetLine) budgetLine.textContent = `무료 한도 ${fmtBytes(limit)} · 사용률 확인 불가`;
    if (fill) fill.style.width = "0%";
  } else {
    if (dot) dot.className = "proxy-dot on";
    if (badge) badge.textContent = "첨부파일 저장공간 사용 중";
    const files = Number(st.fileCount) || 0;
    const images = Number(st.imageCount) || 0;
    const docs = Number(st.docCount) || 0;
    box.innerHTML = `
      <div class="proxy-metric"><span>사용 용량</span><b>${fmtBytes(used)}<i> / ${fmtBytes(limit)}</i></b><em>${files ? `파일 1개 평균 ${fmtBytes(used / files)}` : "아직 저장된 파일 없음"}</em></div>
      <div class="proxy-metric"><span>전체 파일</span><b>${files.toLocaleString()}<i>개</i></b><em>이미지 ${images.toLocaleString()}개 (${fmtBytes(st.imageBytes)}) · 문서 ${docs.toLocaleString()}개 (${fmtBytes(st.docBytes)})</em></div>
      <div class="proxy-metric"><span>무료 한도 대비</span><b>${pctLabel(pct)}<i>%</i></b><em>${fmtBytes(Math.max(0, limit - used))} 남음</em></div>`;
    if (budgetLine) budgetLine.textContent = `사용률 ${pctLabel(pct)}% · ${fmtBytes(used)} / ${fmtBytes(limit)}`;
    if (fill) fill.style.width = Math.max(0.6, Math.min(100, pct)).toFixed(2) + "%";
  }
  const foot = $("storageFoot");
  if (foot) {
    foot.textContent = `버킷 ${bucket} · Cloudflare R2 무료 한도 월 10GB 기준${st.at ? ` · Worker 확인 ${timeLabel(st.at)}` : ""}`;
  }
}

const storageRefreshBtn = $("storageRefresh");
if (storageRefreshBtn) {
  storageRefreshBtn.onclick = () => { state.proxy.usageAt = 0; loadProxyUsage(true); toast("저장공간을 다시 불러와요"); };
}


/* ===================== 위닛 독립 모니터링 (5단계) ===================== */
/* 위닛(가게 서브폰)이 AI 없이 돌리는 모니터가 남긴 통계·리포트를 읽어 화면에 나눠 보여 준다.
   - 실행 횟수(모니터링)와 AI 호출 횟수는 다른 원장이다: 앞은 /office/monitorStats, 뒤는 프록시 /api/usage.
   - 변화·오류 리포트는 reportedToGpt:false 로 먼저 저장되고, GPT가 정상일 때 한 번에 취합해 true 로 바꾼다. */
const MONITOR_DAY = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
const MONITOR_BACKOFF_MS = [120e3, 300e3, 900e3, 1800e3];
const MONITOR_MAX_ATTEMPTS = 4;

function monitorZero() {
  return { runs: 0, unchanged: 0, changed: 0, errors: 0, duplicatesBlocked: 0, queued: 0, flushed: 0 };
}
/* v44.5: 실제 DB 모양은 `/office/monitorStats/{monitorId}` 에 모니터별 누적값
   (`runs`·`unchanged`·`changed`·`errors`·`reportedBy`·`updatedAt`)을 횡평하게 두는 것이다
   (위닛·미닛 프록시 `report_monitor` 가 그 경로로 PATCH). 예전 화면은 `total`·`byDay`·
   `byMonitor` 만 찾아서 실제 기록이 있어도 빈 카드로 그렸다. 두 모양 다 읽는다. */
const MONITOR_META_KEYS = new Set(["total", "byDay", "byMonitor", "lastRun", "lastError", "aiCalls"]);
/* 모니터 id 는 영문 표기라 화면에서 읽기 어렵다 — 자주 쓰는 감시만 한국어 이름을 붙인다 */
const MONITOR_LABELS = {
  "aliexpress-orders": "알리 주문",
  "dalcheon-camping": "달천 캠핑장 빈자리",
  "droiddeck": "드로이드덱 업데이트",
  "soodali-nuttychoco": "수달리 너티초코 할인",
  "fold6-used": "폴드6 중고 매물",
};
function monitorLabel(id, fallback) {
  if (fallback && fallback !== id) return fallback;
  if (MONITOR_LABELS[id]) return MONITOR_LABELS[id];
  const epost = /^epost-(\d{6,})$/.exec(id);
  if (epost) return `우체국 택배 …${epost[1].slice(-6)}`;
  return String(id || "").replace(/[-_]+/g, " ");
}
function monitorEntries() {
  const st = state.monitorStats || {};
  const out = [];
  for (const [id, v] of Object.entries(st)) {
    if (MONITOR_META_KEYS.has(id)) continue;
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    if (!("runs" in v) && !("updatedAt" in v)) continue;
    out.push({
      id,
      runs: Number(v.runs || 0),
      unchanged: Number(v.unchanged || 0),
      changed: Number(v.changed || 0),
      errors: Number(v.errors || 0),
      reportedBy: String(v.reportedBy || ""),
      updatedAt: Number(v.updatedAt || 0),
      label: monitorLabel(id, v.name || v.target || v.title || id),
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}
function monitorSum(list) {
  const acc = monitorZero();
  for (const m of list) {
    acc.runs += m.runs;
    acc.unchanged += m.unchanged;
    acc.changed += m.changed;
    acc.errors += m.errors;
  }
  return acc;
}
function monitorCounts() {
  const st = state.monitorStats || {};
  const entries = monitorEntries();
  const legacyDay = st.byDay && typeof st.byDay === "object" ? st.byDay[MONITOR_DAY()] : null;
  const legacyTotal = st.total && typeof st.total === "object" ? st.total : null;
  const total = legacyTotal && Number(legacyTotal.runs || 0) > 0
    ? { ...monitorZero(), ...legacyTotal }
    : monitorSum(entries);
  const day = legacyDay
    ? { ...monitorZero(), ...legacyDay }
    : monitorSum(entries.filter((m) => m.updatedAt >= usageWindowStart()));
  return { day, total, entries, derived: !legacyDay && !(legacyTotal && Number(legacyTotal.runs || 0) > 0) };
}
function pendingMonitorReports() {
  return Object.entries(state.monitorReports || {})
    .map(([id, r]) => ({ id, ...(r || {}) }))
    .filter((r) => r.reportedToGpt !== true)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}
function aiCallCounts() {
  const by = state.proxy.data?.used?.byModel || {};
  let openai = 0, gemini = 0;
  for (const [model, v] of Object.entries(by)) {
    const n = Number(v?.calls || 0);
    if (/^(gpt|o1|o3|o4)/i.test(model)) openai += n; else gemini += n;
  }
  return { openai, gemini, total: openai + gemini };
}
function monitorCell(n, label, tone = "") {
  return `<div class="monitor-cell${tone ? " " + tone : ""}"><b>${Number(n || 0).toLocaleString()}</b><span>${esc(label)}</span></div>`;
}
function renderMonitor() {
  const badge = $("monitorBadge");
  if (!badge) return;
  const { day, total, entries, derived } = monitorCounts();
  const st = state.monitorStats || {};
  const hasRecord = derived ? entries.length > 0 : (Number(st.total?.runs || 0) > 0 || entries.length > 0);

  const dot = $("monitorDot");
  if (dot) dot.className = "monitor-dot " + (state.monitor.collecting ? "busy" : (hasRecord ? "on" : "wait"));
  badge.textContent = state.monitor.collecting
    ? "GPT가 모니터 결과를 취합하는 중…"
    : hasRecord
      ? (derived ? `위닛 모니터 작동 중 · ${entries.length}곳 기록` : `위닛 모니터 작동 중 · 오늘 ${day.runs}회 실행`)
      : "아직 모니터 기록이 없어요";

  const todayBox = $("monitorToday");
  if (todayBox) {
    /* 파생 모드(모니터별 누적값만 있을 때)는 '오늘'을 지어내지 않고 실제로 셀 수 있는 값만 적는다 */
    todayBox.innerHTML = derived
      ? [
        monitorCell(entries.length, "모니터"),
        monitorCell(total.runs, "누적 실행"),
        monitorCell(total.changed, "변화 감지", total.changed ? "warm" : ""),
        monitorCell(total.errors, "오류", total.errors ? "bad" : ""),
      ].join("")
      : [
        monitorCell(day.runs, "총 실행"),
        monitorCell(day.unchanged, "무변화"),
        monitorCell(day.changed, "변화 감지", day.changed ? "warm" : ""),
        monitorCell(day.errors, "오류", day.errors ? "bad" : ""),
      ].join("");
  }
  const totalBox = $("monitorTotal");
  if (totalBox) {
    totalBox.innerHTML = `누적 <b>${total.runs.toLocaleString()}</b>회 · 무변화 <b>${total.unchanged.toLocaleString()}</b> · 변화 <b>${total.changed.toLocaleString()}</b> · 오류 <b>${total.errors.toLocaleString()}</b> · 중복 차단 <b>${total.duplicatesBlocked.toLocaleString()}</b> <em>AI 호출 0회</em>`;
  }
  const lastBox = $("monitorLast");
  if (lastBox) {
    const newest = entries.reduce((m, e) => (e.updatedAt > m ? e.updatedAt : m), 0);
    const last = st.lastRun;
    const err = st.lastError;
    const parts = [];
    if (last?.at) parts.push(`마지막 실행 ${timeLabel(last.at)} · 대상 ${last.targets || 0}개 · ${Math.round((last.durationMs || 0) / 100) / 10}s`);
    else if (newest) parts.push(`마지막 갱신 ${timeLabel(newest)}`);
    if (entries.length) parts.push(`모니터 ${entries.length}곳 기록`);
    if (last?.queued) parts.push(`보관 후 재전송 대기 ${last.queued}건`);
    const errEntry = entries.find((e) => e.errors > 0);
    if (err?.errorCode) parts.push(`최근 오류 ${err.errorCode}${err.monitorId ? ` (${err.monitorId})` : ""} ${timeLabel(err.at)}`);
    else if (errEntry) parts.push(`오류 난 모니터 ${errEntry.id} ${errEntry.errors}회`);
    lastBox.textContent = parts.join(" · ");
  }
  /* 모니터별 한 줄 — 어느 감시가 몇 번 돌았는지 바로 보이게 한다 */
  const listBox = $("monitorList");
  if (listBox) {
    listBox.innerHTML = entries.length
      ? entries.map((m) => `<div class="monitor-row${m.errors ? " bad" : ""}">
          <b>${esc(m.label)}</b>
          <span>${m.runs.toLocaleString()}회 · 변화 ${m.changed} · 무변화 ${m.unchanged}${m.errors ? ` · 오류 ${m.errors}` : ""}</span>
          <em>${m.updatedAt ? timeLabel(m.updatedAt) : "기록 없음"}${m.reportedBy ? ` · ${esc(m.reportedBy)}` : ""}</em>
        </div>`).join("")
      : `<div class="proxy-empty">모니터별 기록이 아직 없어요 — 위닛·미닛이 report_monitor로 남기면 여기에 한 줄씩 붙습니다.</div>`;
  }

  /* AI 호출 — 프록시 원장(모니터링과 완전히 별개) */
  const ai = aiCallCounts();
  const aiBox = $("monitorAi");
  if (aiBox) {
    aiBox.innerHTML = [
      monitorCell(ai.openai, "OpenAI"),
      monitorCell(ai.gemini, "Gemini"),
      monitorCell(ai.total, "오늘 합계"),
    ].join("");
  }
  const aiNote = $("monitorAiNote");
  if (aiNote) {
    const teamMonth = state.proxy.data?.monthTotal?.requests;
    aiNote.innerHTML = state.proxy.error
      ? `프록시 사용량을 불러오지 못했어요: ${esc(state.proxy.error)}`
      : `이 계정 오늘 · 모델 <b>${Object.keys(state.proxy.data?.used?.byModel || {}).length}</b>개${Number.isFinite(teamMonth) ? ` · 팀 전체 이번 달 ${teamMonth}회` : ""} · 모니터링 실행은 이 숫자에 들어가지 않습니다`;
  }

  const pending = pendingMonitorReports();
  const pendBox = $("monitorPending");
  const btn = $("monitorCollect");
  if (pendBox) {
    if (!pending.length) pendBox.innerHTML = "미회수 결과 없음 — 모든 모니터 결과를 GPT가 가져갔어요";
    else {
      const lastErr = state.monitor.lastResult ? ` · 마지막 시도 실패: ${esc(state.monitor.lastResult)}` : "";
      pendBox.innerHTML = `미회수 <b>${pending.length}</b>건${lastErr}`;
    }
  }
  if (btn) {
    btn.disabled = !pending.length || state.monitor.collecting || !state.authOk;
    btn.textContent = state.monitor.collecting ? "취합 중…" : "지금 GPT가 취합";
  }
  const line = $("proxyMonitorLine");
  if (line) {
    line.textContent = hasRecord
      ? (derived
        ? `위닛 모니터 ${entries.length}곳 · 누적 ${total.runs}회(변화 ${total.changed}·오류 ${total.errors}) · AI 호출과 별도 집계`
        : `위닛 모니터 오늘 ${day.runs}회(무변화 ${day.unchanged}·변화 ${day.changed}·오류 ${day.errors}) · AI 호출과 별도 집계`)
      : "위닛 모니터 기록 없음 · AI 호출과 별도 집계";
  }
  if (state.map.started) refreshBubbles();
}

/* ================ v43.7 · 정기 감시·루틴 현황 (읽기 전용) ================ */
/* 각 피클이 자기 구역(/office/schedules/{owner})에 적은 정기 감시·루틴을 그냥 읽어 보여만 준다.
   - 담당(owner)별로 나뉜 맵을 한 줄짜리 카드로 펼치고, 상태 칩과 담당 필터를 둔다.
   - 뮤즈는 기존 하트비트(/office/heartbeat/muse)를 자동으로 한 줄 더 붙인다(10분 넘게 끊기면 공백).
   - 경고: paused 인데 lastRunAt > pausedAt 이면 ⚠️ 미중지, active 인데 updatedAt 이 24시간 넘으면 ⏳ 정보 오래됨. */
const SCHED_STATUS = {
  active: { label: "실행 중", cls: "on" },
  paused: { label: "일시중지", cls: "paused" },
  pending: { label: "보류", cls: "pending" },
  done: { label: "완료", cls: "done" },
};
const SCHED_FILTERS = [
  { key: "all", label: "전체" },
  { key: "main", label: "엣셈" },
  { key: "shop", label: "위닛" },
  { key: "minit", label: "미닛" },
  { key: "muse", label: "뮤즈" },
];
const SCHED_OWNER_KEYS = ["main", "shop", "minit", "muse"];
const SCHED_STALE_MS = 24 * 3600e3;   // 실행 중인데 이만큼 갱신이 없으면 '정보 오래됨'
const SCHED_MUSE_GAP_MS = 10 * 60e3;  // 뮤즈 VM 이 이만큼 조용하면 공백

/** 저장된 스케줄을 owner · id · 표시용 필드가 붙은 배열로 편다. */
function scheduleItems() {
  const out = [];
  for (const owner of SCHED_OWNER_KEYS) {
    const bucket = state.schedules ? state.schedules[owner] : null;
    if (!bucket || typeof bucket !== "object") continue;
    for (const [id, raw] of Object.entries(bucket)) {
      if (!raw || typeof raw !== "object") continue;
      out.push({
        id,
        key: `${owner}/${id}`,
        owner: SCHED_OWNER_KEYS.includes(raw.owner) ? raw.owner : owner,
        title: String(raw.title || "(제목 없음)"),
        target: String(raw.target || ""),
        cadence: String(raw.cadence || ""),
        nextRunAt: Number(raw.nextRunAt) > 0 ? Number(raw.nextRunAt) : null,
        notifyTo: raw.notifyTo,
        status: SCHED_STATUS[raw.status] ? raw.status : "active",
        lastRunAt: Number(raw.lastRunAt) > 0 ? Number(raw.lastRunAt) : null,
        pausedAt: Number(raw.pausedAt) > 0 ? Number(raw.pausedAt) : null,
        updatedAt: Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : null,
        note: String(raw.note || ""),
        auto: false,
      });
    }
  }
  const order = { active: 0, pending: 1, paused: 2, done: 3 };
  return out.sort((a, b) => {
    const oa = order[a.status] ?? 9, ob = order[b.status] ?? 9;
    if (oa !== ob) return oa - ob;
    const na = a.nextRunAt || Number.MAX_SAFE_INTEGER, nb = b.nextRunAt || Number.MAX_SAFE_INTEGER;
    if (na !== nb) return na - nb;
    return a.title.localeCompare(b.title, "ko");
  });
}

/** 뮤즈 VM 하트비트를 상태판 한 줄로 만든다(없으면 null). */
function museHeartbeatItem() {
  const hb = state.museHeartbeat;
  if (!hb || typeof hb !== "object") return null;
  const at = Number(hb.at) > 0 ? Number(hb.at) : null;
  const gap = at ? Date.now() - at : null;
  const quiet = gap === null || gap > SCHED_MUSE_GAP_MS;
  const up = Number(hb.uptime);
  const upText = Number.isFinite(up) && up >= 0
    ? (up < 3600 ? `${Math.floor(up / 60)}분` : `${Math.floor(up / 3600)}시간 ${Math.floor((up % 3600) / 60)}분`)
    : "";
  return {
    id: "heartbeat",
    key: "heartbeat/muse",
    owner: "muse",
    title: "뮤즈 VM 하트비트",
    target: "",
    cadence: "2분",
    nextRunAt: null,
    notifyTo: "자체",
    status: quiet ? "paused" : "active",
    lastRunAt: at,
    pausedAt: null,
    updatedAt: at,
    note: [
      hb.boot_id ? `boot_id ${String(hb.boot_id).slice(0, 24)}` : "",
      upText ? `가동 ${upText}` : "",
      hb.pid ? `pid ${hb.pid}` : "",
      quiet ? (at ? `마지막 수신 ${timeLabel(at)} — 10분 넘게 조용함` : "수신 기록 없음") : "",
    ].filter(Boolean).join(" · "),
    auto: true,
  };
}

function schedNotifyText(v) {
  if (Array.isArray(v)) return v.filter(Boolean).join("+") || "—";
  const s = String(v === undefined || v === null ? "" : v).trim();
  return s || "—";
}

/** 다음 실행 시각을 짧게. 지난 시각이면 지남으로 표시한다. */
function schedNextText(at) {
  if (!at) return "다음 —";
  const diff = at - Date.now();
  if (diff <= 0) return `다음 지남(${timeLabel(at)})`;
  if (diff < 60e3) return "다음 곧";
  if (diff < 3600e3) return `다음 ${Math.floor(diff / 60e3)}분 뒤`;
  if (diff < 86400e3) return `다음 ${Math.floor(diff / 3600e3)}시간 뒤`;
  const d = new Date(at);
  return `다음 ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** 경고·신선도 배지 — 제미나이(pausedAt 기준)·GPT(updatedAt 기준) 제안 반영. */
function scheduleWarnings(s) {
  const out = [];
  if (s.status === "paused" && s.pausedAt && s.lastRunAt && s.lastRunAt > s.pausedAt) {
    out.push({ text: "⚠️ 미중지", cls: "warn" });
  }
  if (s.status === "active" && s.updatedAt && Date.now() - s.updatedAt > SCHED_STALE_MS) {
    out.push({ text: "⏳ 정보 오래됨", cls: "warn stale" });
  }
  return out;
}

function scheduleRowHtml(s) {
  const st = SCHED_STATUS[s.status] || SCHED_STATUS.active;
  const meta = [
    s.cadence ? `주기 ${s.cadence}` : "주기 —",
    schedNextText(s.nextRunAt),
    `알림 ${schedNotifyText(s.notifyTo)}`,
    `최근 ${s.lastRunAt ? timeLabel(s.lastRunAt) : "—"}`,
    `갱신 ${s.updatedAt ? timeLabel(s.updatedAt) : "—"}`,
    s.target ? `대상 ${s.target}` : "",
  ].filter(Boolean);
  const warns = scheduleWarnings(s).map((w) => `<span class="sched-warn ${w.cls}">${esc(w.text)}</span>`).join("");
  return `<div class="sched-row st-${st.cls}${s.auto ? " auto" : ""}">
    <span class="sched-badge ${st.cls}">${esc(st.label)}</span>
    <div class="sched-body">
      <div class="sched-title-line">
        <b>${esc(s.title)}</b>
        <span class="sched-who">${esc(OWNERS[s.owner] || s.owner)}</span>
        ${s.auto ? '<span class="sched-who">자동</span>' : ""}
        ${warns}
      </div>
      <div class="sched-meta">${meta.map((m) => `<span>${esc(m)}</span>`).join('<i> · </i>')}</div>
      ${s.note ? `<div class="sched-note">${esc(s.note)}</div>` : ""}
    </div>
  </div>`;
}

/* ===================== v44.6 공용 이력(/office/entries) ===================== */
/* 위닛·미닛·뮤즈가 한 곳에 남기는 응모·퀴즈·샘플·설문·링크 이력.
   - 데이터가 0건이면 제목·카드째 숨긴다(규칙이 열리기 전에도 화면은 그대로).
   - 정렬은 화면에서 한다 — 규칙의 .indexOn 에 기대지 않고 100건 규모를 한 번 읽어 내림차순으로 세운다. */
const ENTRY_KIND_LABEL = { event: "이벤트", quiz: "퀴즈", sample: "샘플", survey: "설문", link: "링크" };
const ENTRY_STATUS_LABEL = { new: "새로 찾음", applied: "응모함", won: "🏆 당첨", lost: "미당첨", expired: "마감", skip: "넘김" };
const ENTRY_AUTHOR_LABEL = { main: "엣셈", shop: "위닛", minit: "미닛", muse: "뮤즈" };
const ENTRY_RECENT = 6;

function entryItems() {
  return Object.entries(state.entries || {})
    .filter(([, e]) => e && typeof e === "object")
    .map(([id, e]) => ({ id, ...e }))
    .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
}

/* 마감 표기 — 3일 안이면 D-n, 지났으면 '마감 지남', 그 밖엔 짧은 날짜 */
function entryDueText(dueAt) {
  const t = Number(dueAt || 0);
  if (!t) return "";
  const left = t - Date.now();
  if (left < 0) return "마감 지남";
  const days = Math.ceil(left / 864e5);
  if (days <= 3) return `마감 D-${days}`;
  return `마감 ${new Date(t).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" })}`;
}

function renderEntries() {
  const card = $("entriesCard");
  const title = $("entriesTitle");
  if (!card || !title) return;
  const items = entryItems();
  const show = items.length > 0;
  card.hidden = !show;
  title.hidden = !show;
  if (!show) return;

  const badge = $("entriesBadge");
  if (badge) badge.textContent = `공용 이력 ${items.length}건`;
  const sub = $("entriesSub");
  if (sub) {
    const done = items.filter((e) => e.status === "applied").length;
    const won = items.filter((e) => e.status === "won").length;
    sub.textContent = `응모함 ${done} · 당첨 ${won} · 최근 갱신 ${items[0].updatedAt ? timeLabel(items[0].updatedAt) : "-"}`;
  }
  const list = $("entriesList");
  if (!list) return;
  list.innerHTML = items.slice(0, ENTRY_RECENT).map((e) => {
    const who = ENTRY_AUTHOR_LABEL[e.author] || e.author || "";
    const kind = ENTRY_KIND_LABEL[e.kind] || "";
    const status = ENTRY_STATUS_LABEL[e.status] || e.status || "";
    const due = entryDueText(e.dueAt);
    const name = String(e.title || "(제목 없음)");
    const label = e.url
      ? `<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`
      : `<b>${esc(name)}</b>`;
    return `<div class="monitor-row">
        ${label}
        <span>${esc([who, kind, status].filter(Boolean).join(" · "))}</span>
        <em>${esc(due || (e.updatedAt ? timeLabel(e.updatedAt) : ""))}</em>
      </div>`;
  }).join("");
}

function renderSchedules() {
  const list = $("schedList");  if (!list) return;
  const items = scheduleItems();
  const auto = museHeartbeatItem();
  const all = auto && (state.scheduleFilter === "all" || state.scheduleFilter === "muse")
    ? [...items, auto]
    : items;
  const shown = state.scheduleFilter === "all" ? all : all.filter((s) => s.owner === state.scheduleFilter);

  const counts = { all: items.length, active: 0, paused: 0, pending: 0, done: 0 };
  items.forEach((s) => { counts[s.status] = (counts[s.status] || 0) + 1; });
  const chips = $("schedChips");
  if (chips) {
    chips.innerHTML = [
      ["all", "전체"], ["active", "실행 중"], ["paused", "일시중지"], ["pending", "보류"], ["done", "완료"],
    ].map(([k, label]) => `<span class="sched-chip ${k}"><b>${counts[k] || 0}</b>${esc(label)}</span>`).join("");
  }

  const filter = $("schedFilter");
  if (filter) {
    filter.innerHTML = SCHED_FILTERS.map((f) => {
      const n = f.key === "all" ? items.length : items.filter((s) => s.owner === f.key).length;
      const on = state.scheduleFilter === f.key;
      return `<button type="button" data-sched-filter="${f.key}" aria-pressed="${on ? "true" : "false"}">${esc(f.label)} ${n}</button>`;
    }).join("");
  }

  const sub = $("schedSub");
  if (sub) {
    const warns = items.filter((s) => scheduleWarnings(s).length).length;
    const museNote = auto ? ` · 뮤즈 VM ${auto.status === "active" ? "정상" : "공백"}` : "";
    sub.textContent = items.length
      ? `정기 감시·루틴 ${items.length}건 · 실행 중 ${counts.active || 0} · 일시중지 ${counts.paused || 0} · 보류 ${counts.pending || 0} · 완료 ${counts.done || 0}${warns ? ` · 경고 ${warns}건` : ""}${museNote}`
      : `아직 등록된 정기 감시·루틴이 없어요${museNote}`;
  }

  list.innerHTML = shown.length
    ? shown.map(scheduleRowHtml).join("")
    : `<div class="sched-empty">${items.length ? "이 담당의 정기 감시·루틴이 없어요" : "각 피클이 자기 구역에 등록하면 여기에 보여요"}</div>`;
}

/* 담당 필터 — 한 번만 등록하고 버튼은 다시 그린다 */
if ($("schedFilter")) {
  $("schedFilter").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sched-filter]");
    if (!btn) return;
    const key = btn.getAttribute("data-sched-filter");
    if (!SCHED_FILTERS.some((f) => f.key === key)) return;
    state.scheduleFilter = key;
    renderSchedules();
  });
}

const MONITOR_COLLECT_SYSTEM = `너는 '모두의 오피스'의 총괄 팀장 GPT다. 아래는 가게 피클(위닛)이 AI 없이 돌린 자동 모니터링 결과를 모아 둔 것이다. 정기 자동 모니터링은 위닛 담당이므로 이 결과의 담당은 위닛이다.
- 한국어 반말. 결론 먼저, 4~8줄. 마크다운 기호(**, ##) 금지.
- 변화는 무엇이 어떻게 바뀌었는지, 실패·오류는 원인과 다음에 할 일을 한 줄로 적는다.
- 주어진 내용에 없는 사실은 지어내지 않는다.
- 예약·결제·주문 같은 외부 실행은 하지 않았고, 필요하면 승인을 받아야 한다고 분명히 쓴다.`;

async function collectMonitorReports({ reason = "auto", silent = false } = {}) {
  const pending = pendingMonitorReports();
  if (!pending.length) {
    if (!silent) toast("취합할 모니터 결과가 없어요");
    return { collected: 0 };
  }
  if (state.monitor.collecting) return { collected: 0, skipped: "busy" };
  if (!state.authOk) return { collected: 0, skipped: "no_auth" };
  state.monitor.collecting = true;
  renderMonitor();
  try {
    const list = pending.slice(0, 20);
    const lines = list.map((r) => {
      const when = r.at ? new Date(r.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
      const kind = r.status === "error" || r.errorCode ? `오류 ${r.errorCode || "UNKNOWN"} — ${r.errorMessage || ""}` : (r.summary || "");
      return `- [${when}] ${r.target || r.monitorId || "모니터"} (실행자 ${OWNERS[r.reportedBy] || "위닛"}) ${kind}`;
    }).join("\n");

    const data = await callProxyOpenAI({
      model: GPT_MODEL,
      messages: [
        { role: "system", content: MONITOR_COLLECT_SYSTEM },
        { role: "user", content: `[미회수 모니터 결과 ${list.length}건]\n${lines}` },
      ],
      max_completion_tokens: 500,
    });
    const text = gptReplyText(data);
    if (!text) throw Object.assign(new Error("GPT가 빈 답을 줬어요"), { code: "empty_reply" });

    await saveGptReply(text, {
      parentReqId: list[0].id,
      dedupeKey: `mon-collect:${list[0].dedupeKey || list[0].id}`,
      hopCount: 1,
      hop: 1,   /* v44.9: 모니터 결과 취합은 사용자 요청 답글이 아니므로 자동 핑퐁 대상에서 뺀다 */
      monitorDigest: true,
      monitorCollected: list.length,
      monitorReason: reason,
    });

    /* 한 번에 마킹 — 실패하면 아무것도 바꾸지 않는다(다음에 다시 시도) */
    const now = Date.now();
    const patch = {};
    for (const r of list) {
      patch[`${O}/monitorReports/${r.id}/reportedToGpt`] = true;
      patch[`${O}/monitorReports/${r.id}/reportedAt`] = now;
      patch[`${O}/monitorReports/${r.id}/reportedBy`] = state.role;
    }
    await update(ref(db), patch);

    state.monitor.attempts = 0;
    state.monitor.nextAttemptAt = 0;
    state.monitor.lastResult = "";
    state.proxy.usageAt = 0;
    loadProxyUsage(true);
    if (!silent) toast(`모니터 결과 ${list.length}건을 GPT가 취합했어요`);
    return { collected: list.length };
  } catch (e) {
    state.monitor.attempts += 1;
    const wait = MONITOR_BACKOFF_MS[Math.min(state.monitor.attempts - 1, MONITOR_BACKOFF_MS.length - 1)];
    state.monitor.nextAttemptAt = Date.now() + wait;
    state.monitor.lastResult = String(e?.code || e?.message || e).slice(0, 60);
    if (!silent) {
      toast(e?.code === "rate_limited"
        ? `GPT 호출 한도에 걸려 ${pending.length}건을 그대로 뒀어요 · 잠시 뒤 자동으로 다시 시도해요`
        : `GPT 취합 실패(${pending.length}건 보류) · ${state.monitor.lastResult}`);
    }
    return { collected: 0, error: state.monitor.lastResult };
  } finally {
    state.monitor.collecting = false;
    renderMonitor();
  }
}

/* GPT가 정상이라는 신호(프록시 사용량 조회 성공)에서만, 대기 중인 결과가 있으면 한 번 시도한다 */
function maybeCollectMonitorReports() {
  if (!state.authOk || state.monitor.collecting) return;
  if (!state.proxy.connected) return;
  if (!pendingMonitorReports().length) return;
  if (state.monitor.attempts >= MONITOR_MAX_ATTEMPTS) return;
  if (Date.now() < (state.monitor.nextAttemptAt || 0)) return;
  collectMonitorReports({ reason: "auto", silent: true }).catch(() => {});
}

const monitorCollectBtn = $("monitorCollect");
if (monitorCollectBtn) monitorCollectBtn.onclick = () => collectMonitorReports({ reason: "manual" });

/* ===================== v36 · 헤더 모니터링 현황 위젯 ===================== */
/* 위닛(shop)이 맡은 모니터링 업무만 골라 헤더 오른쪽에 짧게 보여 준다.
   - 0건이면 「모니터링 대기 · 0건」으로 자연스럽게 표시한다.
   - 업무 카드에 주기·대상이 자연어로 들어 있으므로 제목/메모에서 읽는다. */
function isMonitorTask(t) {
  if (!t || t.archived || t.owner !== "shop") return false;
  const s = `${t.title || ""} ${t.note || ""} ${t.kind || ""}`;
  return /모니터|감시|추적|체크|지켜|알림/.test(s);
}
function monitorIntervalLabel(t) {
  const s = `${t.note || ""} ${t.period || ""} ${t.interval || ""}`;
  const m = s.match(/(\d+)\s*(분|시간)\s*(?:마다|간격|주기)/);
  if (m) return `${m[1]}${m[2]} 주기`;
  if (/\d+\s*(분|시간)/.test(s)) return s.match(/\d+\s*(분|시간)/)[0].replace(/\s+/g, "") + " 주기";
  return "";
}
function monitorTargetLabel(t) {
  return String(t.title || "")
    .replace(/^\[[^\]]+\]\s*/, "")
    .replace(/\s*(모니터링|감시|추적|체크)$/, "")
    .trim().slice(0, 24);
}
/* v44.2: 헤더 위젯은 정기 감시·루틴(/office/schedules)의 '실행 중' 항목과 뮤즈 VM 하트비트를
   최우선으로 읽는다. 예전에는 12/09 보드 tasks 2건만 읽어서 시각이 멈춰 있었다.
   schedules 가 아직 비어 있을 때만 옛 active tasks / monitorStats 로 물러난다. */
function moniShortName(title) {
  const t = String(title || "").trim().replace(/\s+/g, " ");
  const chars = Array.from(t);
  return chars.length > 24 ? chars.slice(0, 23).join("") + "…" : t;
}
function moniScheduleRow(s) {
  return {
    name: moniShortName(s.title),
    period: [OWNERS[s.owner] || s.owner, s.cadence].filter(Boolean).join(" · "),
    last: Number(s.lastRunAt || s.updatedAt || 0),
    state: s.status === "active" ? "감시 중" : "대기",
  };
}
function monitorWidgetData() {
  const items = scheduleItems();
  const hb = museHeartbeatItem();
  if (items.length || hb) {
    const live = items
      .filter((s) => s.status === "active")
      /* 최근에 실제로 돈 순 — 첫 화면이 방금 돈 루틴으로 열린다 */
      .sort((a, b) => Number(b.lastRunAt || b.updatedAt || 0) - Number(a.lastRunAt || a.updatedAt || 0))
      .map(moniScheduleRow);
    const hbRow = hb ? moniScheduleRow(hb) : null;
    /* 하트비트가 살아 있으면 맨 앞, 10분 넘게 조용하면 뒤로 보낸다 —
       위젯이 처음 열릴 때 오래된 시각이 먼저 보이지 않게. */
    const list = hbRow && hbRow.state === "감시 중"
      ? [hbRow, ...live]
      : [...live, ...(hbRow ? [hbRow] : [])];
    return { count: list.length, source: "schedule", list };
  }
  /* ↓ 여기부터는 아직 정기 감시 데이터가 없을 때의 옛 경로 */
  const active = taskList().filter((t) => isMonitorTask(t) && ((t.col || "todo") === "todo" || t.col === "doing"));
  if (active.length) {
    return {
      count: active.length,
      source: "task",
      list: active.map((t) => ({
        name: monitorTargetLabel(t),
        period: monitorIntervalLabel(t),
        last: Number(t.updatedAt || t.at || 0),
        state: (t.col || "todo") === "doing" ? "진행 중" : "대기",
      })),
    };
  }
  const mon = monitorEntries().filter((e) => e.runs > 0);
  if (mon.length) {
    const first = mon[0];
    return {
      count: mon.length,
      source: "monitorStats",
      list: [{
        name: String(first.label || first.id).slice(0, 24),
        period: "",
        last: Number(first.updatedAt || 0),
        state: "감시 중",
      }],
    };
  }
  return { count: 0, source: "none", list: [] };
}
/* v42.8: 위젯이 감시 항목을 10초마다 플립시계처럼 돌려 보여준다.
   항목이 2개 이상일 때만 순환하고(1/2 표시), 1개 이하면 정적으로 둔다. */
const MONI_FLIP_MS = 10000;
const MONI_FLIP_HALF_MS = 300;
let moniIdx = 0;
let moniCountNow = -1;
let moniTimer = null;
let moniFlipping = false;

function moniSnapshot() {
  const d = monitorWidgetData();
  const list = Array.isArray(d.list) ? d.list : [];
  return {
    count: Number(d.count || 0),
    list,
    sig: `${d.count || 0}|${list.map((x) => `${x.name}~${x.period}~${x.last}~${x.state}`).join("|")}`,
  };
}

function paintMonitorFace(snap, idx) {
  const title = $("moniTitle");
  if (!title) return;
  const line = $("moniLine");
  const line2 = $("moniLine2");
  const dot = $("moniDot");
  const cnt = $("moniCount");
  if (!snap.count || !snap.list.length) {
    title.textContent = "모니터링 대기 · 0건";
    if (line) line.textContent = "지금 도는 정기 감시 없음";
    if (line2) line2.textContent = "정기 감시·루틴이 등록되면 여기에 표시";
    if (dot) dot.className = "moni-dot wait";
    if (cnt) { cnt.hidden = true; cnt.textContent = ""; }
    return;
  }
  const i = Math.min(Math.max(idx, 0), snap.count - 1);
  const it = snap.list[i] || {};
  title.textContent = it.name || "모니터링";
  title.title = it.name || "";
  if (line) line.textContent = [`모니터 ${snap.count}건`, it.period || it.state || "감시 중"].filter(Boolean).join(" · ");
  if (line2) line2.textContent = it.last ? `마지막 확인 ${timeLabel(it.last)}` : "마지막 확인 기록 없음";
  if (dot) dot.className = "moni-dot " + ((it.state || "").includes("대기") ? "wait" : "on");
  if (cnt) {
    cnt.hidden = snap.count < 2;
    cnt.textContent = snap.count > 1 ? `${i + 1}/${snap.count}` : "";
  }
}

function flipMonitorFace(snap, idx) {
  const flip = $("moniFlip");
  if (!flip) { paintMonitorFace(snap, idx); return; }
  moniFlipping = true;
  flip.classList.remove("flip-in");
  flip.classList.add("flip-out");
  setTimeout(() => {
    paintMonitorFace(snap, idx);
    flip.classList.remove("flip-out");
    void flip.offsetWidth; /* 애니메이션 재시작 */
    flip.classList.add("flip-in");
    setTimeout(() => { flip.classList.remove("flip-in"); moniFlipping = false; }, MONI_FLIP_HALF_MS + 40);
  }, MONI_FLIP_HALF_MS);
}

function startMoniCycle(count) {
  if (moniTimer) { clearInterval(moniTimer); moniTimer = null; }
  if (count < 2) return;
  moniTimer = setInterval(() => {
    const snap = moniSnapshot();
    if (snap.count < 2) { /* 감시 항목이 줄면 정적으로 */
      clearInterval(moniTimer); moniTimer = null;
      moniCountNow = snap.count; moniIdx = 0; moniFlipping = false;
      const flip = $("moniFlip");
      if (flip) flip.classList.remove("flip-out", "flip-in");
      paintMonitorFace(snap, 0);
      return;
    }
    if (moniFlipping) return;
    moniIdx = (moniIdx + 1) % snap.count;
    flipMonitorFace(snap, moniIdx);
  }, MONI_FLIP_MS);
}

function renderMonitorWidget() {
  if (!$("moniTitle")) return;
  const snap = moniSnapshot();
  if (snap.count !== moniCountNow) {
    moniCountNow = snap.count;
    moniIdx = 0;
    startMoniCycle(snap.count);
  }
  if (moniIdx >= snap.count) moniIdx = 0;
  if (moniFlipping) return; /* 플립 중에는 새 데이터로 덮어쓰지 않는다 */
  paintMonitorFace(snap, moniIdx);
  const flip = $("moniFlip");
  if (flip) flip.classList.remove("flip-out", "flip-in");
}
const moniWidgetBtn = $("monitorWidget");
if (moniWidgetBtn) {
  moniWidgetBtn.addEventListener("click", () => {
    showTab("usage");
    setTimeout(() => {
      const card = $("monitorCard");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 220);
  });
}

/* ===================== v36 · GPT 장기기억 UI ===================== */
const MEMORY_PATHS = ["profile", "rules", "lessons", "examples", "feedback", "summaries", "meta"];
const MEM_BUCKETS = [
  { key: "rules", label: "지침" },
  { key: "lessons", label: "교훈" },
  { key: "examples", label: "사례" },
  { key: "feedback", label: "피드백" },
  { key: "summaries", label: "요약" },
];
const MEM_GRADE_NAME = { S: "S 확정", A: "A 승인", B: "B 후보" };
const MEM_SOURCE_NAME = {
  user_confirmed: "사용자 확정",
  gpt_candidate: "GPT 학습 후보",
  user_feedback: "사용자 피드백",
};

function memEntryText(e) {
  return String(e?.text ?? e?.note ?? e?.title ?? e?.summary ?? e?.feedbackText ?? e?.lesson ?? "").trim();
}
function memGrade(e) {
  const g = String(e?.grade || "").toUpperCase();
  return ["S", "A", "B"].includes(g) ? g : "B";
}
function memEntries() {
  const out = [];
  for (const b of MEM_BUCKETS) {
    const node = state.memory?.[b.key];
    if (!node || typeof node !== "object") continue;
    for (const [id, e] of Object.entries(node)) {
      if (!e || typeof e !== "object" || Array.isArray(e)) continue;
      if (e.kind === "placeholder" || e.archived === true) continue;
      const text = memEntryText(e);
      if (!text) continue;
      out.push({
        id,
        bucket: b.key,
        bucketLabel: b.label,
        grade: memGrade(e),
        text,
        topic: String(e.topic || "").trim(),
        conflictsWith: e.conflictsWith,
        count: Number(e.count || 1) || 1,
        updatedAt: Number(e.updatedAt ?? e.createdAt ?? e.at ?? 0) || 0,
        source: String(e.source || ""),
        approved: e.approved === true,
      });
    }
  }
  const order = { S: 0, A: 1, B: 2 };
  return out.sort((x, y) => (order[x.grade] - order[y.grade]) || (y.updatedAt - x.updatedAt));
}
function memConflictGroups(entries) {
  const groups = [];
  const seen = new Set();
  const add = (keys, reason, topic) => {
    const uniq = [...new Set(keys)];
    if (uniq.length < 2) return;
    const id = [...uniq].sort().join("|") + `:${reason}`;
    if (seen.has(id)) return;
    seen.add(id);
    groups.push({ keys: uniq, reason, topic });
  };
  const byTopic = new Map();
  for (const e of entries) {
    const t = String(e.topic || "").trim().toLowerCase();
    if (!t) continue;
    if (!byTopic.has(t)) byTopic.set(t, []);
    byTopic.get(t).push(e);
  }
  for (const [t, list] of byTopic) {
    if (list.length > 1) add(list.map((e) => `${e.bucket}:${e.id}`), "same_topic", list[0].topic || t);
  }
  for (const e of entries) {
    const refs = e.conflictsWith;
    const list = Array.isArray(refs) ? refs : (refs ? [refs] : []);
    for (const ref of list) {
      const other = entries.find((x) => x.id === String(ref));
      if (!other || other.id === e.id) continue;
      add([`${e.bucket}:${e.id}`, `${other.bucket}:${other.id}`], "conflictsWith", e.topic || other.topic || "");
    }
  }
  return groups;
}
/* ---------- v38 · 기억 충돌 게이트: 응답 meta.memory.conflicts 처리 ---------- */
function memConflictList(mem) {
  const raw = mem && Array.isArray(mem.conflicts) ? mem.conflicts : [];
  return raw.filter((c) => c && typeof c === "object");
}
function memFindEntryById(id) {
  const want = String(id || "");
  if (!want) return null;
  for (const b of MEM_BUCKETS) {
    const raw = state.memory?.[b.key]?.[want];
    if (!raw || typeof raw !== "object") continue;
    const text = memEntryText(raw);
    if (!text) continue;
    return { id: want, bucket: b.key, bucketLabel: b.label, grade: memGrade(raw), text, topic: String(raw.topic || "") };
  }
  return null;
}
function memConflictTopicLabel(conflicts) {
  const topics = [];
  for (const c of conflicts) {
    const t = String(c?.topic || "").trim();
    if (t && !topics.includes(t)) topics.push(t);
  }
  if (topics.length) return topics.slice(0, 3).join(" / ");
  const ids = conflicts
    .map((c) => (Array.isArray(c?.ids) ? c.ids.join(" ↔ ") : ""))
    .filter(Boolean);
  return ids.slice(0, 3).join(" / ") || "확인 필요";
}
function memConflictLines(conflicts, limit = 6) {
  const lines = [];
  const seen = new Set();
  for (const c of conflicts) {
    const ids = Array.isArray(c?.ids) ? c.ids : [];
    for (const id of ids) {
      const e = memFindEntryById(id);
      if (!e) continue;
      const key = `${e.bucket}:${e.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`· [${MEM_GRADE_NAME[e.grade]}] ${e.text.slice(0, 120)}`);
      if (lines.length >= limit) return lines;
    }
  }
  return lines;
}
function conflictGateText(conflicts) {
  const lines = memConflictLines(conflicts);
  return [
    `⚠️ 기억이 서로 충돌해서 먼저 확인이 필요해! (주제: ${memConflictTopicLabel(conflicts)})`,
    "",
    ...(lines.length ? [...lines, ""] : []),
    "🧠 기억 탭에서 남길 쪽을 골라 주세요(S 확정 또는 보관). 그다음에 다시 물어봐 주면 그 기준으로 답할게.",
    "이번 답변과 업무 배정은 실행하지 않고 보류했어 — 확인 전에는 한쪽을 임의로 고르지 않아.",
  ].join("\n");
}
function showConflictGateNotice(conflicts) {
  const n = $("chatNotice");
  if (!n) return;
  const topic = memConflictTopicLabel(conflicts);
  n.hidden = false;
  n.innerHTML = `<span><b>⚠️ 기억 충돌 확인 필요</b>${topic ? ` · ${esc(topic)}` : ""} — 남길 쪽을 먼저 골라 주세요.</span>
    <button class="btn tiny" type="button" id="chatNoticeMemory">🧠 기억 탭에서 선택</button>`;
  const b = $("chatNoticeMemory");
  if (b) b.onclick = () => { hideChatNotice(); showTab("memory"); };
}

function memSourceLabel(e) {
  if (MEM_SOURCE_NAME[e.source]) return MEM_SOURCE_NAME[e.source];
  if (e.source) return e.source.slice(0, 24);
  return e.approved ? "승인됨" : "출처 미기록";
}
function memActionButtons(e) {
  const attrs = (act) => `data-mem-act="${act}" data-bucket="${e.bucket}" data-id="${esc(e.id)}"`;
  const out = [];
  if (e.grade === "B") out.push(`<button class="btn tiny ghost mem-act" ${attrs("promoteA")}>A 승인</button>`);
  if (e.grade !== "S") out.push(`<button class="btn tiny ghost mem-act" ${attrs("promoteS")}>S 확정</button>`);
  out.push(`<button class="btn tiny ghost mem-act danger" ${attrs("archive")}>보관(거절)</button>`);
  return out.join("");
}
function memItemHtml(e) {
  const g = e.grade.toLowerCase();
  return `<article class="mem-item g-${g}">
    <div class="mem-item-top">
      <span class="mem-badge ${g}">${MEM_GRADE_NAME[e.grade]}</span>
      <span class="mem-bucket">${e.bucketLabel}</span>
      ${e.count > 1 ? `<span class="mem-count">누적 ${e.count}회</span>` : ""}
      <span class="mem-when">${e.updatedAt ? timeLabel(e.updatedAt) : ""}</span>
    </div>
    <p class="mem-text">${esc(e.text)}</p>
    <div class="mem-item-foot">
      <span class="mem-src">${esc(memSourceLabel(e))}${e.topic ? ` · 주제 ${esc(e.topic)}` : ""}</span>
      <span class="mem-actions">${memActionButtons(e)}</span>
    </div>
  </article>`;
}
function renderMemProfile() {
  const box = $("memProfile");
  if (!box) return;
  const p = state.memory?.profile || {};
  const lines = [];
  const walk = (prefix, obj) => {
    for (const [k, v] of Object.entries(obj || {})) {
      if (v == null) continue;
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) walk(key, v);
      else lines.push([key, String(v)]);
    }
  };
  walk("", p);
  box.innerHTML = lines.length
    ? `<dl class="mem-profile-list">${lines.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`
    : `<p class="mem-empty">프로필이 아직 없어요.</p>`;
}
function renderMemory() {
  const list = $("memList");
  if (!list) return;
  const all = memEntries();
  const counts = { S: 0, A: 0, B: 0 };
  all.forEach((e) => { counts[e.grade] += 1; });

  const stats = $("memStats");
  if (stats) {
    stats.innerHTML = [
      `<span class="mem-stat s"><b>${counts.S}</b>확정 지침</span>`,
      `<span class="mem-stat a"><b>${counts.A}</b>승인 개선</span>`,
      `<span class="mem-stat b"><b>${counts.B}</b>학습 후보</span>`,
      `<span class="mem-stat all"><b>${all.length}</b>전체</span>`,
    ].join("");
  }
  const live = $("memLive");
  if (live) live.textContent = state.connected ? "실시간" : "연결 중";

  const applied = $("memApplied");
  if (applied) {
    const lm = state.lastMemory;
    applied.textContent = lm
      ? `최근 응답 적용 — 기억 S${lm.grades?.S || 0} · A${lm.grades?.A || 0} · B${lm.grades?.B || 0} · 주입 ${lm.injectedCount || 0}개${lm.conflicts ? ` · ⚠ 충돌 ${lm.conflicts}` : ""} · ${timeLabel(lm.at)}`
      : "최근 응답 적용 — 아직 기록 없음 (@GPT에게 수정·지시를 보내면 여기에 표시돼요)";
  }

  /* 충돌 경고 배너 */
  const cbox = $("memConflict");
  if (cbox) {
    const groups = memConflictGroups(all);
    if (!groups.length) {
      cbox.hidden = true;
      cbox.innerHTML = "";
    } else {
      cbox.hidden = false;
      cbox.innerHTML = `<div class="mem-conflict-head">⚠️ 충돌 기억 ${groups.length}건 — 같은 주제에 서로 다른 지침이 있어요. 남길 쪽을 골라 주세요.</div>`
        + groups.map((g) => {
          const items = g.keys.map((k) => {
            const [bucket, ...rest] = k.split(":");
            const id = rest.join(":");
            const e = all.find((x) => x.bucket === bucket && x.id === id);
            if (!e) return "";
            return `<div class="mem-conflict-item">
              <span class="mem-badge ${e.grade.toLowerCase()}">${MEM_GRADE_NAME[e.grade]}</span>
              <p>${esc(e.text)}</p>
              <span class="mem-actions">${memActionButtons(e)}</span>
            </div>`;
          }).join("");
          return `<div class="mem-conflict-group">
            <span class="mem-conflict-topic">${g.reason === "same_topic" ? "같은 주제" : "서로 다른 기억"}${g.topic ? ` · ${esc(g.topic)}` : ""}</span>
            ${items}
          </div>`;
        }).join("");
    }
  }

  /* 필터 */
  document.querySelectorAll("[data-mem-filter]").forEach((b) => {
    b.classList.toggle("on", (b.dataset.memFilter || "") === (state.memoryFilter || ""));
  });

  const shown = state.memoryFilter ? all.filter((e) => e.grade === state.memoryFilter) : all;
  list.innerHTML = shown.length
    ? shown.map(memItemHtml).join("")
    : `<p class="mem-empty">${all.length
      ? `${MEM_GRADE_NAME[state.memoryFilter] || "이"} 등급 기억이 없어요.`
      : "아직 기억이 없어요. @GPT와 대화하면서 수정·지시를 남기면 B 후보부터 쌓여요."}</p>`;

  const foot = $("memFoot");
  if (foot) {
    const meta = state.memory?.meta || {};
    const sc = meta.schemaVersion ? `schema v${meta.schemaVersion}` : "schema 미기록";
    const at = Number(meta.updatedAt || 0);
    foot.textContent = `기억은 삭제하지 않아요 — S는 보관(archived)만, 승격은 rules/{ruleId} 한 건 단위로만 처리합니다. · ${sc}${at ? ` · 마지막 갱신 ${timeLabel(at)}` : ""}`;
  }
  renderMemProfile();
}

async function memoryAct(bucket, id, act) {
  const entry = memEntries().find((e) => e.bucket === bucket && e.id === String(id));
  if (!entry) { toast("기억을 찾지 못했어요"); return; }
  const now = Date.now();
  try {
    if (act === "archive") {
      await update(ref(db, `${O}/gptMemory/${bucket}/${id}`), {
        archived: true,
        archivedAt: now,
        archivedBy: state.role,
      });
      toast("보관했어요 — 삭제하지 않고 기억에서만 뺐어요");
      renderMemory();
      return;
    }
    const grade = act === "promoteS" ? "S" : "A";
    /* 1단계 보안 규칙: rules 통짜 쓰기 금지, ruleId 단위 PATCH/PUT 만 */
    const ruleId = entry.bucket === "rules" ? entry.id : `rule-${entry.id}`;
    const patch = {
      grade,
      approved: true,
      archived: false,
      source: "user_confirmed",
      text: entry.text.slice(0, 3900),
      updatedAt: now,
    };
    if (entry.topic) patch.topic = entry.topic.slice(0, 80);
    if (entry.bucket !== "rules") {
      patch.createdAt = now;
      patch.count = entry.count;
      patch.promotedFrom = { bucket: entry.bucket, id: entry.id };
      patch.promotedBy = state.role;
    }
    await update(ref(db, `${O}/gptMemory/rules/${ruleId}`), patch);
    if (entry.bucket !== "rules") {
      await update(ref(db, `${O}/gptMemory/${entry.bucket}/${entry.id}`), {
        archived: true,
        promotedRuleId: ruleId,
        archivedAt: now,
        archivedBy: state.role,
      });
    }
    toast(grade === "S" ? "S 확정 — 이제 항상 지키는 지침이에요" : "A 승인 — 참고 지침으로 올렸어요");
    renderMemory();
  } catch (e) {
    toast("기억 저장 실패: " + String(e?.code || e?.message || e).slice(0, 60));
  }
}

function memoryFilterBind() {
  const bar = $("memFilters");
  if (bar) {
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mem-filter]");
      if (!b) return;
      state.memoryFilter = b.dataset.memFilter || "";
      renderMemory();
    });
  }
  for (const box of [$("memList"), $("memConflict")]) {
    if (!box) continue;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mem-act]");
      if (!b) return;
      memoryAct(b.dataset.bucket, b.dataset.id, b.dataset.memAct);
    });
  }
}
memoryFilterBind();

/* ---------- @GPT 요청에서 수정·지시성 피드백만 골라 memoryMeta 로 보낸다 ---------- */
const MEMORY_FEEDBACK_RE = /(아니|아냐|말고|틀렸|틀린|잘못|고쳐|고치|수정|바꿔|바꾸|대신|빼줘|빼고|넣어|넣지|하지\s*마|하지마|하지\s*말|다시\s*해|다시\s*보내|이렇게\s*해|이렇게\s*하지|앞으로|기억해|명심|규칙으로|지침으로)/;
function memoryMetaFor(text) {
  const s = String(text || "").replace(/@\S+/g, " ").replace(/\s+/g, " ").trim();
  if (s.length < 4 || !MEMORY_FEEDBACK_RE.test(s)) return null;
  const topic = (s.match(/[가-힣A-Za-z0-9]{2,}/g) || []).slice(0, 3).join(" ").slice(0, 60);
  return {
    kind: "feedback",
    feedbackText: s.slice(0, 500),
    topic,
    outcome: "user_correction",
    source: "office_chat",
    dedupeKey: `fb:${h32(normText(s))}`,
  };
}
function compactMemoryMeta(mem) {
  if (!mem || typeof mem !== "object") return null;
  const g = mem.grades || {};
  const w = mem.write || null;
  return {
    grades: { S: Number(g.S || 0), A: Number(g.A || 0), B: Number(g.B || 0) },
    injectedCount: Number(mem.injectedCount || 0),
    totalActive: Number(mem.totalActive || 0),
    conflicts: Array.isArray(mem.conflicts) ? mem.conflicts.length : Number(mem.conflicts || 0),
    writeOk: mem.writeOk === undefined ? null : mem.writeOk,
    write: w ? { written: !!w.written, deduped: !!w.deduped, bucket: w.bucket || "", reason: w.reason || "" } : null,
    reason: mem.reason || "",
  };
}
function noteMemoryApplied(mem) {
  if (!mem) return;
  state.lastMemory = { at: Date.now(), ...mem };
  renderMemory();
}

/* ===================== v43.8 · 🍽️ 창원 맛집 ===================== */
/* v44.0(2): 뮤즈 3차 통합 21곳(+신규 4곳, 좌표 4곳 보강) — v43.9 기준 17곳(대표 이미지 13곳 포함). 좌표가 없는 곳은 지도에 억지로 찍지 않고
   '위치 미확인' 영역으로 따로 보여 준다. 방문 기록·숨김은 /office/places/visits 에 따로 남긴다. */
const PL_SEED = [
  { id: "masan-monster-roasters", name: "몬스터로스터스", region: "마산", district: "마산합포구 월영동", category: "카페", address: "경남 창원시 마산합포구 월영동9길 14", lat: 35.180334, lng: 128.563698, hours: "월-금 07:30-21:00, 토-일 12:00-20:00", closedDays: "확인필요", parking: "확인필요", menu: "바닐라라떼, 코코넛라떼, 소금빵, 바스크치즈케이크 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/87fcf285-8c94-49ef-b2cb-0a28469d02b3-masan-monster-roasters.webp", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "masan-ttungbojip", name: "뚱보집", region: "마산", district: "마산합포구 해운동", category: "맛집", address: "경남 창원시 마산합포구 해운동 39-1 1층", lat: 35.178718, lng: 128.561657, hours: "매일 17:00-02:00", closedDays: "확인필요", parking: "확인필요", menu: "벌집껍데기, 짜글이밥, 도토리묵사발 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/b6499c19-1707-44b6-ae3c-14963b5268ca-masan-ttungbojip.jpg", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "masan-ascend-coffee", name: "어센드커피", region: "마산", district: "마산합포구 월영동", category: "카페", address: "경남 창원시 마산합포구 월영동 17-1", lat: 35.189788, lng: 128.557427, hours: "11:00-22:30 (화요일 정보 없음)", closedDays: "화요일 휴무 추정·확인필요", parking: "확인필요", menu: "딸기라떼, 딸기케이크, 말차라떼, 딸기크레이프 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/5d791cff-19c1-4767-94b4-bb392340916d-masan-ascend-coffee.jpg", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "masan-myeongryun-gyeongnamdae", name: "명륜진사갈비 창원경남대점", region: "마산", district: "마산합포구 월남동", category: "맛집", address: "경남 창원시 마산합포구 월남동5가 4-1 경남은행 207호", lat: 35.180883, lng: 128.559951, hours: "매일 11:30-22:30", closedDays: "확인필요", parking: "확인필요", menu: "통삼겹살, 벌집껍데기, 돼지갈비, 닭갈비 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/2f0ff932-e606-4007-8cdc-2ecad27b4ae8-masan-myeongryun-gyeongnamdae.jpg", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "changwon-vips-jungang", name: "빕스 창원중앙점", region: "창원", district: "성산구 상남동", category: "맛집", address: "경남 창원시 성산구 상남동 78-3", lat: 35.223598, lng: 128.68058, hours: "매일 11:00-22:00", closedDays: "확인필요", parking: "확인필요", menu: "스테이크, 그릴 다이닝, 와인 (가격대 높음)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/683a0ff4-82ab-4fce-80d9-fa93be4e72f2-changwon-vips-jungang.jpg", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "changwon-cafe051-sangnam", name: "카페051 창원 상남 분수점", region: "창원", district: "성산구 상남동", category: "카페", address: "경남 창원시 성산구 상남동 (상세주소 확인필요)", lat: 35.220223, lng: 128.682363, hours: "매일 10:00-22:00", closedDays: "확인필요", parking: "확인필요", menu: "커피·음료 (메뉴·가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/7650bbef-af31-458a-9492-10add169b03d-changwon-cafe051-sangnam.jpg", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "changwon-kanpei-sangnam", name: "간빠맥주 창원상남형제점", region: "창원", district: "성산구 상남동", category: "술집", address: "경남 창원시 성산구 마디미로43번길 10 모아엔트몰 105호", lat: 35.220424, lng: 128.683882, coordApprox: true, hours: "매일 18:00-02:00 (라스트오더 01:00)", closedDays: "정기휴무 없음", parking: "가능", menu: "삿포로 생맥주 8,900원, 테바사키 9,900원, 야키소바 9,900원", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "changwon-bulkkoch-dajji", name: "불꽃다찌", region: "창원", district: "성산구 상남동", category: "술집", address: "경남 창원시 성산구 마디미서로 34 204호", lat: 35.222062, lng: 128.682219, coordApprox: true, hours: "11:00-24:00", closedDays: "매주 일요일 정기휴무 (출처 간 차이 있어 확인필요)", parking: "확인필요", menu: "회·해산물 구이 한상, 요리 안주 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "jinhae-owl-cafe", name: "부엉이카페", region: "진해", district: "진해구 제황산동", category: "카페", address: "경남 창원시 진해구 벚꽃로60번길 20-8", lat: 35.150331, lng: 128.66473, hours: "매일 10:00-22:00", closedDays: "확인필요", parking: "확인필요", menu: "벚꽃라떼, 팥빙수, 대추차, 단팥죽 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/0b4949b9-02c0-44fd-a752-08f35868b8cd-jinhae-owl-cafe.png", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "jinhae-chicago-bar-pizza", name: "시카고바앤피자", region: "진해", district: "진해구 중앙동", category: "술집", address: "경남 창원시 진해구 중원로86번길 21", lat: 35.151846, lng: 128.662294, hours: "매일 18:00-02:30", closedDays: "확인필요", parking: "확인필요", menu: "페퍼로니피자, 하프앤하프피자, 생맥주 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/039a4a03-3878-45a7-87a4-2b96c7b3de0e-jinhae-chicago-bar-pizza.png", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "jinhae-the-haemul", name: "더해물", region: "진해", district: "진해구 회현동", category: "맛집", address: "경남 창원시 진해구 회현동 26-2", lat: 35.151419, lng: 128.657364, hours: "월-금 11:00-21:40, 토-일 11:00-21:00", closedDays: "확인필요", parking: "확인필요", menu: "해물탕, 수제돈까스, 백숙 (가격대 높음)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/295f1205-7be6-4e10-b618-b74d04e8d0fe-jinhae-the-haemul.webp", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "jinhae-bokgaecheon-jjigae", name: "복개천 찌개천국", region: "진해", district: "진해구 중앙동", category: "맛집", address: "경남 창원시 진해구 중원서로 79", lat: 35.151238, lng: 128.658883, hours: "06:30-20:30 (수요일 정보 없음)", closedDays: "수요일 휴무 추정·확인필요", parking: "확인필요", menu: "돼지김치찌개, 돼지국밥, 생선구이, 계란후라이 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "masan-youngcoffee-seokjeon", name: "영커피 석전메트로시티점", region: "마산", district: "마산회원구 석전동", category: "신규업소", address: "경남 창원시 마산회원구 석전남8길 15 1층", lat: 35.22766, lng: 128.572178, coordApprox: true, hours: "매일 09:00-22:00 (라스트오더 21:30)", closedDays: "확인필요", parking: "가능", menu: "붕어빵 모찌(팥·말차·우유크림), 생딸기우유, 생딸기요거트치즈빙수 10,900원(선착순 할인)", baseCategory: "카페", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/785b73f8-1995-4b15-97bc-8a5f7f9e246e-masan-youngcoffee-seokjeon.jpg", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "masan-yeongju-gopchang", name: "영주곱창전골 마산댓거리본점", region: "마산", district: "마산합포구 월영동", category: "맛집", address: "경남 창원시 마산합포구 월영동6길 12 1층", lat: 35.179132, lng: 128.5618, coordApprox: true, hours: "매일 16:30-00:30 (라스트오더 23:30)", closedDays: "확인필요", parking: "확인필요", menu: "곱창전골, 돼지석갈비, 커플세트 소(곱창전골+석갈비 반판) (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/3e75051e-a582-4177-9ec8-0fe55540f0fd-masan-yeongju-gopchang.webp", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "masan-cafe-neighbourhood", name: "카페 네이버후드", region: "마산", district: "마산합포구 (동 확인필요)", category: "카페", address: "경남 창원시 마산합포구 해안대로 6", lat: 35.180313, lng: 128.559501, hours: "매일 11:00-23:00", closedDays: "확인필요", parking: "확인필요", menu: "크림커피, 아인슈페너, 밀크티, 스모어쿠키, 블루베리 크림치즈 스콘 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/11aee95a-70ed-4eca-95a8-1f7cf786d7ae-masan-cafe-neighbourhood.webp", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "changwon-segwang-yangdaechang-sangnam", name: "세광양대창 창원상남점", region: "창원", district: "성산구 상남동", category: "맛집", address: "경남 창원시 성산구 마디미로9번길 9", lat: 35.222882, lng: 128.686405, hours: "매일 16:00-01:00", closedDays: "확인필요", parking: "확인필요", menu: "양대창 구이 (메뉴·가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: "https://pickle-office-proxy.atssem.workers.dev/api/files/2026-12/533bfab7-7d26-4c4d-8585-34b5db460a7b-changwon-segwang-yangdaechang-sangnam.webp", postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "jinhae-gomapso-cafe", name: "고맙소카페", region: "진해", district: "진해구 (동 확인필요)", category: "카페", address: "경남 창원시 진해구 중원로40번길 1", lat: 35.1484, lng: 128.658651, hours: "일 09:00-24:00, 월 09:00-23:30 (그 외 요일 확인필요)", closedDays: "확인필요", parking: "확인필요", menu: "쌍화차, 대추차, 미숫가루, 식혜 (가격대 확인필요)", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업" },
  { id: "jinhae-pungho-sotddukkeong", name: "풍호동 솥뚜껑", region: "진해", district: "진해구 풍호동", category: "신규업소", address: "경남 창원시 진해구 동진로 189", lat: 35.13372, lng: 128.71554, coordApprox: true, hours: "16:00-22:00", closedDays: "매주 일요일", parking: "확인필요", menu: "국내산 한돈 솥뚜껑구이(묵은지·갓김치·두부), 계란찜, 볶음밥 (가격대 확인필요)", openedAt: "2026-12-08", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업", baseCategory: "맛집" },
  { id: "jinhae-dongbu-hoecenter-2", name: "동부회센타 2호점", region: "진해", district: "진해구 두동", category: "신규업소", address: "경남 창원시 진해구 청안로 76 C동 1~2층", lat: 35.12559, lng: 128.80824, coordApprox: true, hours: "확인필요 (12월 초 가오픈, 정식오픈 일정 확인필요)", closedDays: "확인필요", parking: "확인필요", menu: "모둠회, 대방어(기존점 기준 대 44,000원·특대 66,000원, 2호점 가격 확인필요)", openedAt: "2026-11-12", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "가오픈", baseCategory: "맛집" },
  { id: "masan-baekyang-samgye", name: "백양숯불갈비 마산삼계점", region: "마산", district: "마산회원구 내서읍", category: "신규업소", address: "경남 창원시 마산회원구 내서읍 경남대로 913", lat: 35.242887, lng: 128.506333, coordApprox: true, hours: "매일 16:00-23:00 (라스트오더 22:00)", closedDays: "확인필요", parking: "확인필요", menu: "진짜 양념갈비 100g 3,300원, 진짜 생갈비 100g 3,900원, 머슴밥 1,000원, 양푼이 김치찌개, 살얼음 냉면", openedAt: "2026-11-18", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업", baseCategory: "맛집" },
  { id: "masan-mangyeong-ssaengmaek-hapseong", name: "만경쌩맥 합성점", region: "마산", district: "마산회원구 합성동", category: "신규업소", address: "경남 창원시 마산회원구 합성남로 21-1", lat: 35.23703, lng: 128.585798, coordApprox: true, hours: "확인필요", closedDays: "확인필요", parking: "확인필요", menu: "주전자 생맥주, 만보원치킨 26,000원, 반건조노가리 19,000원, 섭섭한 해물 오뎅탕 26,000원, 기본안주 4종", openedAt: "2026-11", reelsUrl: null, naverUrl: null, imageUrl: null, postedAt: null, checkedAt: "2026-12-12", status: "영업", baseCategory: "술집" },
];

const PL_CATS = {
  맛집: { color: "#F0913F", line: "#B96A1C", cls: "food" },
  카페: { color: "#37C6A4", line: "#118C73", cls: "cafe" },
  술집: { color: "#9B7BE0", line: "#6B4CB6", cls: "bar" },
  신규업소: { color: "#5B9DF0", line: "#2C6CBB", cls: "new" },
  기타: { color: "#8FA6A0", line: "#5E7A73", cls: "etc" },
};
const PL_REGION_ORDER = ["전체", "마산", "창원", "진해", "권역 미확인"];
const PL_CAT_ORDER = ["전체", "맛집", "카페", "술집", "신규업소"];
const PL_REVISIT_OPTS = ["또 감", "보통", "안 감"];
const PL_COURSE_MAX = 3;
/* v44.0: 게시판형 목록 — 1페이지 10곳 */
const PL_PER_PAGE = 10;
const PL_VIEW = {
  전체: { center: [35.19, 128.615], zoom: 11 },
  마산: { center: [35.184, 128.561], zoom: 13 },
  창원: { center: [35.224, 128.681], zoom: 13 },
  진해: { center: [35.151, 128.661], zoom: 14 },
  "권역 미확인": { center: [35.19, 128.615], zoom: 11 },
};
const PL_KEYS = {
  radius: "pickle_office_place_radius",
  unvisited: "pickle_office_place_unvisited",
  course: "pickle_office_place_course",
  seeded: "pickle_office_places_seeded_v2",
};
let plLeafletWait = null;
let plMapObj = null;
let plTileLayer = null;
/* v44.3: 글씨 없는 초미니멀 지도 — ESRI Gray Canvas Base(네이티브 줌 16 → maxZoom 19로 확대 보정) */
const PL_TILE_URL = {
  dark: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  light: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
};
function plTileUrl() {
  return currentTheme() === "dark" ? PL_TILE_URL.dark : PL_TILE_URL.light;
}
function plSyncTileTheme() {
  if (plTileLayer) plTileLayer.setUrl(plTileUrl());
}
let plPinLayer = null;
let plCourseLayer = null;
let plMarkers = {};
let plPendingRender = false;

function plLS(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, val);
  } catch (e) {}
  return null;
}
function plInitPrefs() {
  const unv = plLS(PL_KEYS.unvisited);
  state.plUnvisited = unv === null || unv === "1";
  const r = Number(plLS(PL_KEYS.radius));
  state.plRadius = r === 1 ? 1 : 2;
  try {
    const raw = plLS(PL_KEYS.course);
    const list = raw ? JSON.parse(raw) : [];
    state.plCourse = Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, PL_COURSE_MAX) : [];
  } catch (e) { state.plCourse = []; }
}
function plToday() { return rwToday(); }
function plNum(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function plCoords(p) {
  if (!p) return null;
  const lat = plNum(p.lat), lng = plNum(p.lng);
  return lat === null || lng === null ? null : { lat, lng };
}
function plPlaces() {
  const items = (state.places && state.places.items) || {};
  return Object.values(items).filter((p) => p && typeof p === "object" && (p.name || p.id));
}
function plById(id) { return plPlaces().find((p) => p.id === id) || null; }
function plVisit(id) {
  const v = (state.places && state.places.visits && state.places.visits[id]) || {};
  return {
    visited: !!v.visited,
    visitedAt: String(v.visitedAt || ""),
    revisit: String(v.revisit || ""),
    note: String(v.note || ""),
    /* v43.9: 숨김은 삭제가 아니다 — 방문 여부·날짜·재방문·메모는 그대로 두고 목록에서만 뺀다 */
    hidden: v.hidden === true,
    updatedAt: Number(v.updatedAt) || 0,
  };
}
function plIsHidden(id) { return plVisit(id).hidden; }
function plHiddenPlaces() { return plPlaces().filter((p) => plIsHidden(p.id)); }
function plShownPlaces() { return plPlaces().filter((p) => !plIsHidden(p.id)); }
function plRegionOf(p) {
  const r = String((p && p.region) || "").trim();
  if (r === "마산" || r === "창원" || r === "진해") return r;
  const text = `${(p && p.district) || ""} ${(p && p.address) || ""}`;
  if (/마산/.test(text)) return "마산";
  if (/진해/.test(text)) return "진해";
  if (/성산구|의창구/.test(text)) return "창원";
  return "권역 미확인";
}
function plRawCat(p) {
  const c = String((p && p.category) || "").trim();
  return PL_CATS[c] ? c : "기타";
}
/* v43.9: 신규업소는 기한제 — newUntil(없으면 postedAt/checkedAt + 14일)이 지나면
   기본 카테고리(baseCategory, 없으면 맛집)로 내려간다. */
const PL_NEW_DAYS = 14;
function plAddDays(date, days) {
  const t = rwParseDate(date);
  if (t === null) return "";
  return new Date(t + days * 86400e3).toISOString().slice(0, 10);
}
function plNewUntil(p) {
  const own = String((p && p.newUntil) || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(own)) return own;
  const base = String((p && (p.postedAt || p.checkedAt)) || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base)) return "";
  return plAddDays(base, PL_NEW_DAYS);
}
function plNewActive(p) {
  if (plRawCat(p) !== "신규업소") return false;
  const u = plNewUntil(p);
  if (!u) return true;
  return plToday() <= u;
}
function plNewLeftDays(p) {
  const u = plNewUntil(p);
  const t0 = rwParseDate(plToday());
  const t1 = rwParseDate(u);
  if (t1 === null || t0 === null) return null;
  return Math.round((t1 - t0) / 86400e3);
}
function plCatOf(p) {
  const c = plRawCat(p);
  if (c !== "신규업소") return c;
  if (plNewActive(p)) return "신규업소";
  const base = String((p && p.baseCategory) || "").trim();
  return PL_CATS[base] && base !== "신규업소" ? base : "맛집";
}
function plCatMeta(p) { return PL_CATS[plCatOf(p)] || PL_CATS.기타; }
function plNaverUrl(p) {
  const own = String((p && p.naverUrl) || "");
  if (/^https?:\/\//i.test(own)) return own;
  const where = [p && p.name, (p && p.district) || plRegionOf(p)].filter(Boolean).join(" ");
  return "https://map.naver.com/p/search/" + encodeURIComponent(where);
}
function plReelsUrl(p) {
  const u = String((p && p.reelsUrl) || "");
  return /^https?:\/\//i.test(u) ? u : "";
}
/* v44.1: 업체 전화번호 — 값이 있으면 tel: 링크(모바일 바로 통화), 없으면 '확인필요' */
function plPhoneRaw(p) {
  return String((p && p.phone) || "").trim();
}
function plTelHref(p) {
  const digits = plPhoneRaw(p).replace(/[^0-9]/g, "");
  if (digits.length < 7) return "";
  /* 055-123-4567 → tel:0551234567 (국내번호는 0을 그대로 둔다) */
  return `tel:${digits}`;
}
function plPhoneCellHTML(p, name) {
  const raw = plPhoneRaw(p);
  if (!raw) return "확인필요";
  const href = plTelHref(p);
  if (!href) return esc(raw);
  return `<a class="pl-tel" href="${esc(href)}" aria-label="${esc(`${name || p.id} 전화 걸기 ${raw}`)}">${esc(raw)}</a>`;
}
/* v44.0: 검색어는 상호명·구/동·주소·메뉴를 띄어쓰기 단위로 모두 만족할 때만 통과 */
function plMatchQuery(p, q) {
  const needle = String(q || "").trim().toLowerCase();
  if (!needle) return true;
  const hay = [p.name, p.district, p.address, p.menu, p.phone, plCatOf(p), plRegionOf(p)]
    .filter(Boolean).join(" ").toLowerCase();
  return needle.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
}
function plFiltered() {
  const region = state.plRegion || "전체";
  const cat = state.plCat || "전체";
  return plPlaces().filter((p) => {
    /* v43.9: 기본은 숨긴 곳을 빼고, '숨긴 곳 보기'를 켜면 숨긴 곳만 보여 준다 */
    if (plIsHidden(p.id) !== !!state.plShowHidden) return false;
    if (region !== "전체" && plRegionOf(p) !== region) return false;
    if (cat !== "전체" && plCatOf(p) !== cat) return false;
    if (state.plUnvisited && plVisit(p.id).visited) return false;
    if (!plMatchQuery(p, state.plQuery)) return false;
    return true;
  }).sort((a, b) => {
    const ra = PL_REGION_ORDER.indexOf(plRegionOf(a)), rb = PL_REGION_ORDER.indexOf(plRegionOf(b));
    if (ra !== rb) return ra - rb;
    return String(a.name || "").localeCompare(String(b.name || ""), "ko");
  });
}
function plKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
function plDistLabel(km) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "—";
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
}
function plMinLabel(km, speed) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "—";
  const min = (km / speed) * 60;
  return min < 1 ? "1분" : `${Math.round(min)}분`;
}

/* ---------- 방문 기록 · 코스 저장 ---------- */
async function plSaveVisit(id, patch) {
  if (!state.authOk) { toast("로그인하면 방문 기록을 저장할 수 있어요"); return false; }
  const next = { ...plVisit(id), ...patch, updatedAt: Date.now() };
  if (!next.visited) next.visitedAt = "";
  try {
    await set(ref(db, `${O}/places/visits/${id}`), next);
    state.places = state.places || { items: {}, visits: {} };
    state.places.visits = state.places.visits || {};
    state.places.visits[id] = next;
    return true;
  } catch (e) {
    toast("저장하지 못했어요: " + (e?.code || e?.message || "권한 확인"));
    return false;
  }
}
function plSaveCourse() { plLS(PL_KEYS.course, JSON.stringify(state.plCourse)); }
function plCourseIds() {
  /* 숨긴 곳은 오늘 코스에서도 지도에 찍지 않는다 (기기에 담아 둔 값은 지우지 않는다) */
  return state.plCourse.filter((id) => plById(id) && !plIsHidden(id));
}
function plToggleCourse(id) {
  const i = state.plCourse.indexOf(id);
  if (i >= 0) {
    state.plCourse.splice(i, 1);
    toast("코스에서 뺐어요");
  } else {
    if (state.plCourse.length >= PL_COURSE_MAX) {
      toast(`오늘 코스는 ${PL_COURSE_MAX}곳까지 담을 수 있어요`);
      return;
    }
    state.plCourse.push(id);
    toast(`코스 ${state.plCourse.length}번째로 담았어요`);
  }
  plSaveCourse();
  renderPlaces({ popup: id });
  if (state.tab === "places") plRenderCourseLayer();
}

/* ---------- 시딩 (뮤즈 1차 샘플 12곳) ---------- */
async function plSeedIfEmpty() {
  if (!state.authOk || state.plSeededThisSession) return;
  state.plSeededThisSession = true;
  const items = (state.places && state.places.items) || {};
  if (Object.keys(items).length) return;
  if (plLS(PL_KEYS.seeded) === "1") return;
  try {
    const now = Date.now();
    /* 규칙 v41 은 items/{id} 단위로만 쓰기를 허용한다 → 한 건씩 저장한다 */
    await Promise.all(PL_SEED.map((p, i) =>
      set(ref(db, `${O}/places/items/${p.id}`), { ...p, order: i, updatedAt: now })));
    plLS(PL_KEYS.seeded, "1");
  } catch (e) {
    console.warn("places seed failed", e);
  }
}

/* ---------- Leaflet (CDN · 키 없음) ---------- */
function plEnsureLeaflet() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (plLeafletWait) return plLeafletWait;
  plLeafletWait = new Promise((resolve, reject) => {
    const v = "1.9.4";
    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = `https://unpkg.com/leaflet@${v}/dist/leaflet.css`;
      document.head.appendChild(link);
    }
    const s = document.createElement("script");
    s.src = `https://unpkg.com/leaflet@${v}/dist/leaflet.js`;
    s.async = true;
    s.onload = () => (window.L && window.L.map ? resolve(window.L) : reject(new Error("leaflet empty")));
    s.onerror = () => reject(new Error("leaflet load failed"));
    document.head.appendChild(s);
  }).catch((e) => {
    console.warn("leaflet", e);
    plLeafletWait = null;
    const el = $("plMap");
    if (el) el.innerHTML = `<div class="pl-map-fail">지도를 불러오지 못했어요. 목록·방문 체크는 그대로 쓸 수 있어요.</div>`;
    return null;
  });
  return plLeafletWait;
}
function plInitMap() {
  if (plMapObj) { plMapObj.invalidateSize(); return true; }
  const el = $("plMap");
  if (!el || !window.L || !window.L.map) return false;
  plMapObj = L.map(el, { zoomControl: true, scrollWheelZoom: true, attributionControl: true });
  plTileLayer = L.tileLayer(plTileUrl(), {
    /* v44.3: ESRI Gray Canvas는 네이티브 줌이 16까지 → 더 확대해도 타일을 늘려 쓰도록 보정 */
    maxNativeZoom: 16,
    maxZoom: 19,
    attribution: '지도 &copy; Esri',
  }).addTo(plMapObj);
  plPinLayer = L.layerGroup().addTo(plMapObj);
  plCourseLayer = L.layerGroup().addTo(plMapObj);
  plMapObj.setView(PL_VIEW.전체.center, PL_VIEW.전체.zoom);
  return true;
}
function plFitRegion() {
  if (!plMapObj) return;
  const region = state.plRegion || "전체";
  const pts = plFiltered().map(plCoords).filter(Boolean);
  if (pts.length > 1 && region !== "전체") {
    const b = L.latLngBounds(pts.map((c) => [c.lat, c.lng]));
    plMapObj.fitBounds(b.pad(0.18), { maxZoom: 15 });
    return;
  }
  const view = PL_VIEW[region] || PL_VIEW.전체;
  plMapObj.setView(view.center, view.zoom);
}
function plRenderCourseLayer() {
  if (!plCourseLayer) return;
  plCourseLayer.clearLayers();
  const ids = plCourseIds();
  const pts = [];
  ids.forEach((id, i) => {
    const p = plById(id);
    const c = plCoords(p);
    if (!p || !c) return;
    pts.push([c.lat, c.lng]);
    const icon = L.divIcon({
      className: "pl-course-pin",
      html: `<span>${i + 1}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    });
    L.marker([c.lat, c.lng], { icon, zIndexOffset: 600, title: `${i + 1}. ${p.name || id}` })
      .bindPopup(`<div class="pl-pop"><div class="pl-pop-head"><b>${i + 1}. ${esc(p.name || "")}</b></div>
        <div class="pl-pop-meta">오늘 코스 ${i + 1}번째 · ${esc(plCatOf(p))} · ${esc(plRegionOf(p))}</div></div>`)
      .addTo(plCourseLayer);
  });
  if (pts.length > 1) {
    L.polyline(pts, { color: "#0EA97C", weight: 4, opacity: 0.85, dashArray: "9 7", lineCap: "round" })
      .addTo(plCourseLayer);
  }
}
function plRenderMap({ fit = false } = {}) {
  const ready = plInitMap();
  if (!ready) {
    plEnsureLeaflet().then((L2) => { if (L2) plRenderMap({ fit }); });
    return;
  }
  plPinLayer.clearLayers();
  plMarkers = {};
  plFiltered().forEach((p) => {
    const c = plCoords(p);
    if (!c) return;
    const v = plVisit(p.id);
    const meta = plCatMeta(p);
    const sel = state.plSelected === p.id;
    const style = v.visited
      ? { radius: 4.5, weight: 1, color: "#7F8C88", fillColor: "#9AA6A2", fillOpacity: 0.5 }
      : {
          radius: sel ? 10 : 8,
          weight: sel ? 3 : 2,
          color: meta.line,
          fillColor: meta.color,
          fillOpacity: 0.9,
          dashArray: plCatOf(p) === "신규업소" ? "4 3" : null,
        };
    const marker = L.circleMarker([c.lat, c.lng], style);
    marker.bindPopup(plPopupHTML(p), { maxWidth: 300, minWidth: 240, autoPanPadding: [18, 18] });
    marker.on("click", () => {
      state.plSelected = p.id;
      plRenderNearby();
      plRenderMapTools();
      plSyncSelectedCards();
    });
    marker.addTo(plPinLayer);
    plMarkers[p.id] = marker;
  });
  plRenderCourseLayer();
  if (fit) plFitRegion();
}

function plImgUrl(p) {
  const u = String((p && p.imageUrl) || "").trim();
  return /^https?:\/\//i.test(u) ? u : "";
}
/* 썸네일 — 이미지가 없으면 영역 자체를 그리지 않는다 */
function plThumbHTML(p, cls) {
  const u = plImgUrl(p);
  if (!u) return "";
  return `<button type="button" class="${cls}" data-pl-img="${esc(p.id)}" aria-label="${esc(p.name || p.id)} 사진 크게 보기">
      <img src="${esc(u)}" alt="${esc(p.name || p.id)} 사진" loading="lazy" decoding="async">
    </button>`;
}
function plShowImg(id) {
  const p = plById(id);
  const u = p ? plImgUrl(p) : "";
  if (!u) return;
  const box = $("plLightbox");
  if (!box) return;
  box.querySelector(".pl-lb-img").src = u;
  box.querySelector(".pl-lb-img").alt = `${p.name || ""} 사진`;
  box.querySelector(".pl-lb-cap").textContent = p.name || "";
  const naver = box.querySelector(".pl-lb-link");
  if (naver) naver.href = plNaverUrl(p);
  box.hidden = false;
  state.plLightbox = true;
  document.body.classList.add("pl-lb-open");
}
function plHideImg() {
  const box = $("plLightbox");
  if (!box) return;
  box.hidden = true;
  state.plLightbox = false;
  document.body.classList.remove("pl-lb-open");
  const img = box.querySelector(".pl-lb-img");
  if (img) img.removeAttribute("src");
}
function plEnsureLightbox() {
  if ($("plLightbox")) return;
  const box = document.createElement("div");
  box.id = "plLightbox";
  box.className = "pl-lb";
  box.hidden = true;
  box.innerHTML = `<div class="pl-lb-card" role="dialog" aria-modal="true" aria-label="업소 사진">
      <button type="button" class="pl-lb-close" data-pl-img-close aria-label="닫기">✕</button>
      <img class="pl-lb-img" alt="업소 사진">
      <div class="pl-lb-foot"><b class="pl-lb-cap"></b><a class="pl-lb-link" href="#" target="_blank" rel="noopener noreferrer">네이버지도</a></div>
    </div>`;
  box.addEventListener("click", (e) => {
    if (!e.target.closest(".pl-lb-card") || e.target.closest("[data-pl-img-close]")) plHideImg();
  });
  document.body.appendChild(box);
}
function plToggleHidden(id) {
  const cur = plVisit(id);
  const next = !cur.hidden;
  plSaveVisit(id, { hidden: next }).then((ok) => {
    if (!ok) return;
    if (next && state.plCourse.includes(id)) toast("숨겼어요 — 오늘 코스에서는 빠지고 기록은 남아 있어요");
    else toast(next ? "숨겼어요 — '숨긴 곳 보기'에서 되돌릴 수 있어요" : "다시 목록에 넣었어요");
    state.plPage = 1;
    renderPlaces();
    if (state.tab === "places") plRenderMap();
  });
}

/* ---------- 지도 팝업 ---------- */
function plPopupHTML(p) {
  const v = plVisit(p.id);
  const meta = plCatMeta(p);
  const reels = plReelsUrl(p);
  const rows = [
    ["영업", p.hours],
    ["휴무", p.closedDays],
    ["주차", p.parking],
    ["메뉴", p.menu],
  ].map(([k, val]) => `<div><dt>${k}</dt><dd>${esc(val || "확인필요")}</dd></div>`).join("");
  const thumb = plThumbHTML(p, "pl-pop-thumb");
  return `<div class="pl-pop">
    <div class="pl-pop-top">
      ${thumb}
      <div class="pl-pop-main">
        <div class="pl-pop-head">
          <span class="pl-dot ${meta.cls}"></span>
          <b>${esc(p.name || p.id)}</b>
          ${v.visited ? `<span class="pl-pop-visit">방문 ${esc(v.visitedAt || "")}</span>` : ""}
          ${v.hidden ? `<span class="pl-pop-visit grey">숨김</span>` : ""}
        </div>
        <div class="pl-pop-meta">${esc(plCatOf(p))} · ${esc(plRegionOf(p))}${p.district ? ` · ${esc(p.district)}` : ""}</div>
      </div>
    </div>
    <dl class="pl-pop-rows">${rows}</dl>
    <div class="pl-pop-btns">
      <a class="pl-pop-link" href="${esc(plNaverUrl(p))}" target="_blank" rel="noopener noreferrer">네이버지도</a>
      ${reels ? `<a class="pl-pop-link" href="${esc(reels)}" target="_blank" rel="noopener noreferrer">릴스</a>` : ""}
      <button type="button" class="pl-pop-btn${v.visited ? " on" : ""}" data-pl-visit="${esc(p.id)}">${v.visited ? "✓ 방문 완료" : "방문 완료"}</button>
      <button type="button" class="pl-pop-btn" data-pl-course="${esc(p.id)}">${state.plCourse.includes(p.id) ? "코스에서 빼기" : "코스에 담기"}</button>
      <button type="button" class="pl-pop-btn hide" data-pl-hide="${esc(p.id)}">${v.hidden ? "숨김 해제" : "숨기기"}</button>
    </div>
  </div>`;
}

/* ---------- 필터 · 범례 · 지도 도구 ---------- */
function plRenderFilters() {
  const all = plPlaces();
  const scope = state.plShowHidden ? all.filter((p) => plIsHidden(p.id)) : all.filter((p) => !plIsHidden(p.id));
  const rc = $("plRegionChips");
  if (rc) {
    rc.innerHTML = PL_REGION_ORDER.map((r) => {
      const n = r === "전체" ? scope.length : scope.filter((p) => plRegionOf(p) === r).length;
      if (r === "권역 미확인" && n === 0) return "";
      return `<button type="button" class="pl-chip${state.plRegion === r ? " on" : ""}" data-pl-region="${esc(r)}">${esc(r)}<em>${n}</em></button>`;
    }).join("");
  }
  const cc = $("plCatChips");
  if (cc) {
    cc.innerHTML = PL_CAT_ORDER.map((c) => {
      const n = c === "전체" ? scope.length : scope.filter((p) => plCatOf(p) === c).length;
      return `<button type="button" class="pl-chip${state.plCat === c ? " on" : ""}" data-pl-cat="${esc(c)}">${esc(c)}<em>${n}</em></button>`;
    }).join("");
  }
  const unv = $("plUnvisitedOnly");
  if (unv) unv.checked = !!state.plUnvisited;
  const hid = $("plShowHidden");
  if (hid) hid.checked = !!state.plShowHidden;
  const hidN = $("plHiddenCount");
  const hiddenCount = all.filter((p) => plIsHidden(p.id)).length;
  if (hidN) hidN.textContent = String(hiddenCount);
  const hidWrap = $("plHiddenWrap");
  if (hidWrap) hidWrap.classList.toggle("on", !!state.plShowHidden);
  const hint = $("plFilterHint");
  if (hint) {
    const left = plFiltered().length;
    hint.textContent = state.plShowHidden
      ? `숨긴 곳만 · ${left}곳`
      : (state.plUnvisited ? `가 본 곳은 숨김 · ${left}곳` : `전체 ${left}곳`);
  }
  const count = $("plCount");
  if (count) {
    const shown = all.filter((p) => !plIsHidden(p.id));
    const visited = shown.filter((p) => plVisit(p.id).visited).length;
    count.textContent = all.length
      ? `${shown.length}곳 · 가 본 곳 ${visited}${hiddenCount ? ` · 숨김 ${hiddenCount}` : ""}`
      : "목록 비어 있음";
  }
}
function plRenderLegend() {
  const box = $("plLegend");
  if (!box) return;
  box.innerHTML = Object.entries(PL_CATS).filter(([k]) => k !== "기타").map(([k, m]) =>
    `<span class="pl-lg"><i class="${m.cls}${k === "신규업소" ? " dash" : ""}"></i>${k}</span>`
  ).join("") + `<span class="pl-lg"><i class="seen"></i>방문 완료</span>`;
}
function plRenderMapTools() {
  const sel = state.plSelected ? plById(state.plSelected) : null;
  const food = sel && plCatOf(sel) === "맛집" ? sel : null;
  const radius = $("plRadius");
  if (radius) {
    radius.hidden = !food;
    radius.querySelectorAll("button[data-radius]").forEach((b) => {
      b.classList.toggle("on", Number(b.dataset.radius) === state.plRadius);
    });
  }
  const title = $("plMapTitle");
  if (title) title.textContent = `${state.plRegion === "전체" ? "창원 전체" : state.plRegion} 지도`;
  const hint = $("plMapHint");
  /* v44.0: 지도에 핀이 0곳인데 위치 미확인 업소가 있으면 빈 화면으로 오해하지 않게 알려 준다 */
  const list = plFiltered();
  const pins = list.filter((p) => plCoords(p)).length;
  const note = $("plMapNote");
  if (hint) {
    if (!list.length) hint.textContent = "지도 핀 0곳 · 조건에 맞는 곳이 없어요";
    else if (!pins) hint.textContent = `지도 핀 0곳 · 아래 위치 미확인/목록에 ${list.length}곳이 있어요`;
    else if (food) hint.textContent = `${food.name} 기준 주변 추천을 보고 있어요`;
    else hint.textContent = "핀을 누르면 자세히 보여요";
  }
  if (note) {
    const show = !pins && list.length > 0;
    note.hidden = !show;
    if (show) note.textContent = `📍 지도에 찍힌 핀 0곳 — 아래 '위치 미확인' 목록에 ${list.length}곳이 있어요`;
  }
}

/* ---------- 주변 추천 ---------- */
function plNearbyList() {
  const sel = state.plSelected ? plById(state.plSelected) : null;
  if (!sel || plCatOf(sel) !== "맛집") return [];
  const origin = plCoords(sel);
  if (!origin) return [];
  return plPlaces()
    .filter((p) => p.id !== sel.id && !plIsHidden(p.id) && !plVisit(p.id).visited)
    .filter((p) => ["카페", "술집"].includes(plCatOf(p)))
    .map((p) => ({ p, c: plCoords(p) }))
    .filter((x) => x.c)
    .map((x) => ({ p: x.p, km: plKm(origin, x.c) }))
    .filter((x) => x.km !== null && x.km <= state.plRadius)
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);
}
function plRenderNearby() {
  const box = $("plNearbyCard");
  if (!box) return;
  const sel = state.plSelected ? plById(state.plSelected) : null;
  if (!sel) {
    box.innerHTML = `<div class="pl-card-head"><b>☕ 주변 추천</b><span class="pl-card-sub">맛집 핀을 누르면 채워져요</span></div>
      <p class="pl-empty">지도에서 <b>맛집 핀</b>을 골라 보세요. 반경 ${state.plRadius}km 안의 <b>미방문</b> 카페·술집을 가까운 순으로 최대 3곳 보여 줘요.</p>`;
    return;
  }
  if (plCatOf(sel) !== "맛집") {
    box.innerHTML = `<div class="pl-card-head"><b>☕ 주변 추천</b><span class="pl-card-sub">${esc(sel.name || "")}</span></div>
      <p class="pl-empty">주변 추천은 <b>맛집</b>을 골랐을 때 카페·술집으로 채워 드려요.</p>`;
    return;
  }
  const origin = plCoords(sel);
  const list = plNearbyList();
  const head = `<div class="pl-card-head"><b>☕ 주변 추천</b><span class="pl-card-sub">${esc(sel.name || "")} · 반경 ${state.plRadius}km · 미방문</span></div>`;
  if (!origin) {
    box.innerHTML = head + `<p class="pl-empty">${esc(sel.name || "")}의 좌표가 없어 거리 계산을 하지 못했어요. 네이버지도 링크로 확인해 주세요.</p>`;
    return;
  }
  if (!list.length) {
    box.innerHTML = head + `<p class="pl-empty">반경 ${state.plRadius}km 안에 아직 안 가 본 카페·술집이 없어요. 반경을 넓히거나 <b>미방문만 보기</b>를 꺼 보세요.</p>`;
    return;
  }
  box.innerHTML = head + `<ul class="pl-near-list">${list.map(({ p, km }, i) => {
    const meta = plCatMeta(p);
    return `<li>
      <span class="pl-near-no">${i + 1}</span>
      <span class="pl-dot ${meta.cls}"></span>
      <div class="pl-near-body">
        <b>${esc(p.name || p.id)}</b>
        <em>${esc(plCatOf(p))} · ${esc(p.district || plRegionOf(p))}</em>
      </div>
      <div class="pl-near-time">
        <span>${plDistLabel(km)}</span>
        <em>🚶 ${plMinLabel(km, 4)} · 🚗 ${plMinLabel(km, 25)}</em>
      </div>
      <button type="button" class="pl-near-btn" data-pl-center="${esc(p.id)}">지도</button>
      <button type="button" class="pl-near-btn add" data-pl-course="${esc(p.id)}">담기</button>
    </li>`;
  }).join("")}</ul>
  <p class="pl-note-line">도보 시속 4km · 차 시속 25km 기준 직선거리 예상 시간이에요.</p>`;
}

/* ---------- 오늘 코스 ---------- */
function plRenderCourse() {
  const box = $("plCourseCard");
  if (!box) return;
  const ids = plCourseIds();
  const head = `<div class="pl-card-head"><b>🗓️ 오늘 코스</b><span class="pl-card-sub">${ids.length}/${PL_COURSE_MAX}곳</span>
    ${ids.length ? `<button type="button" class="pl-reset" data-pl-course-reset>초기화</button>` : ""}</div>`;
  if (!ids.length) {
    box.innerHTML = head + `<p class="pl-empty">핀이나 카드에서 <b>코스에 담기</b>를 누르면 지도에 1·2·3 순서로 이어지고, 구간 거리와 예상 시간을 계산해요.</p>`;
    return;
  }
  let total = 0, missing = 0;
  const legs = [];
  for (let i = 1; i < ids.length; i += 1) {
    const a = plCoords(plById(ids[i - 1])), b = plCoords(plById(ids[i]));
    const km = plKm(a, b);
    if (km === null) missing += 1; else total += km;
    legs.push(km);
  }
  const rows = ids.map((id, i) => {
    const p = plById(id);
    const v = plVisit(id);
    const meta = plCatMeta(p);
    const leg = i > 0 ? legs[i - 1] : null;
    return `${i > 0 ? `<li class="pl-leg"><span></span><em>${leg === null ? "좌표 없음" : `${plDistLabel(leg)} · 🚶 ${plMinLabel(leg, 4)} · 🚗 ${plMinLabel(leg, 25)}`}</em></li>` : ""}
      <li class="pl-course-item">
        <span class="pl-course-no">${i + 1}</span>
        <span class="pl-dot ${meta.cls}"></span>
        <div class="pl-near-body">
          <b>${esc(p.name || id)}</b>
          <em>${esc(plCatOf(p))} · ${esc(p.district || plRegionOf(p))}${v.visited ? " · 방문함" : ""}</em>
        </div>
        <button type="button" class="pl-near-btn" data-pl-center="${esc(id)}">지도</button>
        <button type="button" class="pl-near-btn del" data-pl-course="${esc(id)}" aria-label="코스에서 빼기">✕</button>
      </li>`;
  }).join("");
  box.innerHTML = head + `<ul class="pl-course-list">${rows}</ul>
    <div class="pl-course-sum">
      <span>총 직선거리 <b>${plDistLabel(total)}</b></span>
      <span>🚶 <b>${plMinLabel(total, 4)}</b></span>
      <span>🚗 <b>${plMinLabel(total, 25)}</b></span>
    </div>
    ${missing ? `<p class="pl-note-line">좌표가 없는 ${missing}곳은 선으로 잇지 못했어요.</p>` : ""}
    <p class="pl-note-line">직선거리 기준 예상 시간이에요 (도보 4km/h · 차 25km/h).</p>`;
}

/* ---------- 위치 미확인 영역 ---------- */
function plRenderUnlocated() {
  const box = $("plUnloc");
  if (!box) return;
  const list = plFiltered().filter((p) => !plCoords(p));
  if (!list.length) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  box.innerHTML = `<div class="pl-card-head"><b>📍 위치 미확인</b><span class="pl-card-sub">좌표가 없어 지도에 찍지 않았어요</span></div>
    <ul class="pl-unloc-list">${list.map((p) => `
      <li>
        <span class="pl-dot ${plCatMeta(p).cls}"></span>
        <div class="pl-near-body">
          <b>${esc(p.name || p.id)}</b>
          <em>${esc(p.address || "주소 확인필요")}</em>
        </div>
        <a class="pl-mini-link" href="${esc(plNaverUrl(p))}" target="_blank" rel="noopener noreferrer">네이버지도</a>
      </li>`).join("")}</ul>
    <p class="pl-note-line">주소로 네이버지도에서 찾을 수 있어요. 좌표가 들어오면 다음 새로고침 때 지도에 자동으로 나타납니다.</p>`;
}

/* ---------- 목록: 게시판형 행 + 상세 펼침 + 페이지네이션 (v44.0) ---------- */
function plBadgesHTML(p, v) {
  const coords = plCoords(p);
  const newLeft = plNewActive(p) ? plNewLeftDays(p) : null;
  return [
    v.visited ? `<span class="pl-badge seen">✓ 방문${v.visitedAt ? ` ${esc(v.visitedAt)}` : ""}</span>` : "",
    newLeft !== null && newLeft >= 0 ? `<span class="pl-badge new">신규 D-${newLeft}</span>` : "",
    coords ? "" : `<span class="pl-badge grey">위치 미확인</span>`,
    v.hidden ? `<span class="pl-badge grey">숨김</span>` : "",
  ].filter(Boolean).join("");
}
/* 접힌 한 줄: [카테고리] [상호명] [구·동] [상태 배지] … 우측 빠른 버튼 */
function plRowHTML(p) {
  const v = plVisit(p.id);
  const meta = plCatMeta(p);
  const sel = state.plSelected === p.id;
  const open = !!state.plOpen[p.id];
  return `<article class="pl-row${v.visited ? " visited" : ""}${sel ? " sel" : ""}${v.hidden ? " hidden-item" : ""}${open ? " open" : ""}" data-pl-card="${esc(p.id)}">
    <div class="pl-row-line" data-pl-toggle="${esc(p.id)}">
      <span class="pl-cat ${meta.cls}">${esc(plCatOf(p))}</span>
      <b class="pl-row-name">${esc(p.name || p.id)}</b>
      <span class="pl-row-dist">${esc(p.district || plRegionOf(p))}</span>
      <span class="pl-row-badges">${plBadgesHTML(p, v)}</span>
      <span class="pl-row-actions">
        <button type="button" class="pl-qbtn visit${v.visited ? " on" : ""}" data-pl-visit="${esc(p.id)}" aria-pressed="${v.visited ? "true" : "false"}" title="방문 완료 표시">${v.visited ? "✓ 방문" : "방문"}</button>
        <button type="button" class="pl-qbtn" data-pl-center="${esc(p.id)}" title="지도에서 보기">지도</button>
        <button type="button" class="pl-qbtn more" data-pl-toggle="${esc(p.id)}" aria-expanded="${open ? "true" : "false"}">${open ? "접기 ▲" : "펼치기 ▼"}</button>
      </span>
    </div>
    <div class="pl-detail"${open ? "" : " hidden"}>${plDetailHTML(p)}</div>
  </article>`;
}
/* 펼친 상세: 예전 카드에 있던 정보를 그대로 담는다 (사진·주소·영업·휴무·전화·주차·메뉴·방문일·재방문·메모·버튼)
   v44.1: 전화 행 — p.phone 이 있으면 번호를 tel: 링크로 보여 주고, 없으면 '확인필요' */
function plDetailHTML(p) {
  const v = plVisit(p.id);
  const coords = plCoords(p);
  const reels = plReelsUrl(p);
  const inCourse = state.plCourse.includes(p.id);
  const rows = [
    ["영업", esc(p.hours || "확인필요")],
    ["휴무", esc(p.closedDays || "확인필요")],
    ["전화", plPhoneCellHTML(p, p.name)],
    ["주차", esc(p.parking || "확인필요")],
    ["메뉴", esc(p.menu || "확인필요")],
  ].map(([k, html]) => `<div><dt>${k}</dt><dd>${html}</dd></div>`).join("");
  return `<div class="pl-detail-in">
    <div class="pl-item-head">
      ${plThumbHTML(p, "pl-thumb")}
      <div class="pl-item-main">
        <p class="pl-item-addr">${esc(p.address || "주소 확인필요")}<span>${esc(plRegionOf(p))}${p.district ? ` · ${esc(p.district)}` : ""}</span></p>
      </div>
    </div>
    <dl class="pl-rows">${rows}</dl>
    <div class="pl-visit-row">
      <label class="pl-check">
        <input type="checkbox" data-pl-visit="${esc(p.id)}"${v.visited ? " checked" : ""}>
        <i aria-hidden="true"></i><span>방문 완료</span>
      </label>
      <input class="pl-date" type="date" data-pl-date="${esc(p.id)}" value="${esc(v.visitedAt)}"
        aria-label="${esc(p.name || p.id)} 방문 날짜"${v.visited ? "" : " disabled"}>
      <select class="pl-revisit" data-pl-revisit="${esc(p.id)}" aria-label="${esc(p.name || p.id)} 재방문 의사">
        <option value="">재방문 의사</option>
        ${PL_REVISIT_OPTS.map((o) => `<option value="${esc(o)}"${v.revisit === o ? " selected" : ""}>${esc(o)}</option>`).join("")}
      </select>
    </div>
    <div class="pl-note-row">
      <input class="pl-note" type="text" data-pl-note="${esc(p.id)}" value="${esc(v.note)}" maxlength="200"
        placeholder="한줄 메모 (예: 벌집껍데기 또 먹으러)" aria-label="${esc(p.name || p.id)} 한줄 메모">
      <button type="button" class="btn tiny ghost" data-pl-note-save="${esc(p.id)}">메모 저장</button>
    </div>
    <div class="pl-item-btns">
      <a class="pl-mini-link" href="${esc(plNaverUrl(p))}" target="_blank" rel="noopener noreferrer">네이버지도</a>
      ${reels ? `<a class="pl-mini-link reels" href="${esc(reels)}" target="_blank" rel="noopener noreferrer">릴스</a>` : ""}
      ${coords ? `<button type="button" class="pl-mini-btn" data-pl-center="${esc(p.id)}">지도에서 보기</button>` : ""}
      <button type="button" class="pl-mini-btn${inCourse ? " on" : ""}" data-pl-course="${esc(p.id)}">${inCourse ? "코스에서 빼기" : "코스에 담기"}</button>
      <button type="button" class="pl-mini-btn hide" data-pl-hide="${esc(p.id)}">${v.hidden ? "숨김 해제" : "숨기기"}</button>
    </div>
  </div>`;
}
function plPageCount(n) { return Math.max(1, Math.ceil(n / PL_PER_PAGE)); }
function plPagerHTML(total) {
  const pages = plPageCount(total);
  const cur = Math.min(Math.max(1, state.plPage), pages);
  const from = (cur - 1) * PL_PER_PAGE + 1;
  const to = Math.min(total, cur * PL_PER_PAGE);
  const win = 5;
  let s = Math.max(1, cur - Math.floor(win / 2));
  let e = Math.min(pages, s + win - 1);
  s = Math.max(1, e - win + 1);
  const nums = [];
  if (s > 1) {
    nums.push(`<button type="button" class="pl-pager-num" data-pl-page="1">1</button>`);
    if (s > 2) nums.push(`<span class="pl-pager-gap">…</span>`);
  }
  for (let i = s; i <= e; i += 1) {
    nums.push(`<button type="button" class="pl-pager-num${i === cur ? " on" : ""}" data-pl-page="${i}"${i === cur ? ' aria-current="page"' : ""}>${i}</button>`);
  }
  if (e < pages) {
    if (e < pages - 1) nums.push(`<span class="pl-pager-gap">…</span>`);
    nums.push(`<button type="button" class="pl-pager-num" data-pl-page="${pages}">${pages}</button>`);
  }
  return `<nav class="pl-pager" aria-label="맛집 목록 페이지">
    <button type="button" class="pl-pager-step" data-pl-page="${cur - 1}"${cur <= 1 ? " disabled" : ""}>이전</button>
    <span class="pl-pager-nums">${nums.join("")}</span>
    <button type="button" class="pl-pager-step" data-pl-page="${cur + 1}"${cur >= pages ? " disabled" : ""}>다음</button>
    <span class="pl-pager-range">${from}-${to} / ${total}곳</span>
  </nav>`;
}
function plRenderList() {
  const box = $("plList");
  if (!box) return;
  const list = plFiltered();
  const q = String(state.plQuery || "").trim();
  const hint = $("plListHint");
  if (hint) hint.textContent = `${list.length}곳 · ${state.plRegion} · ${state.plCat}${state.plShowHidden ? " · 숨긴 곳" : (state.plUnvisited ? " · 미방문만" : "")}${q ? ` · 검색 "${q}"` : ""}`;
  const info = $("plBoardInfo");
  if (!state.authOk) {
    if (info) info.textContent = "";
    box.innerHTML = `<div class="pl-empty-card">로그인하면 맛집 목록을 불러와요.</div>`;
    return;
  }
  if (!list.length) {
    if (info) info.textContent = "0곳";
    box.innerHTML = q
      ? `<div class="pl-empty-card"><b>"${esc(q)}"</b>에 맞는 곳이 없어요. 검색어를 지우거나 다른 말로 찾아보세요.</div>`
      : state.plShowHidden
        ? `<div class="pl-empty-card">숨긴 곳이 없어요. 행을 펼쳐 <b>숨기기</b>를 누르면 여기로 모입니다.</div>`
        : `<div class="pl-empty-card">조건에 맞는 곳이 없어요.${state.plUnvisited ? " <b>미방문만 보기</b>를 끄면 가 본 곳도 보여요." : ""}</div>`;
    return;
  }
  const pages = plPageCount(list.length);
  if (state.plPage > pages) state.plPage = pages;
  if (state.plPage < 1) state.plPage = 1;
  const start = (state.plPage - 1) * PL_PER_PAGE;
  const rows = list.slice(start, start + PL_PER_PAGE);
  if (info) info.textContent = `${list.length}곳${pages > 1 ? ` · ${state.plPage}/${pages}쪽` : ""}`;
  box.innerHTML = rows.map(plRowHTML).join("") + plPagerHTML(list.length);
}
/* 펼침은 목록을 다시 그리지 않고 DOM 만 바꾼다 — 다른 행에 쓰던 메모가 날아가지 않게 */
function plToggleRow(id) {
  const row = document.querySelector(`#plList [data-pl-card="${id}"]`);
  const open = !state.plOpen[id];
  if (open) state.plOpen[id] = true;
  else delete state.plOpen[id];
  if (row) {
    row.classList.toggle("open", open);
    const det = row.querySelector(".pl-detail");
    if (det) det.hidden = !open;
    row.querySelectorAll("button[data-pl-toggle]").forEach((b) => {
      b.setAttribute("aria-expanded", open ? "true" : "false");
      b.textContent = open ? "접기 ▲" : "펼치기 ▼";
    });
  }
  state.plSelected = id;
  plSyncSelectedCards();
  plRenderNearby();
  plRenderMapTools();
}
function plSyncSelectedCards() {
  document.querySelectorAll("#plList .pl-row").forEach((el) => {
    el.classList.toggle("sel", el.dataset.plCard === state.plSelected);
  });
}

/* ---------- 전체 렌더 ---------- */
/* 입력 중에만 다시 그리기를 미룬다 — 체크박스·라디오는 바로 반영해야
   방문 완료를 누른 순간 목록·지도·배지가 함께 바뀐다 (v43.8(4)) */
function plIsTyping(el) {
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "SELECT") return true;
  if (el.tagName !== "INPUT") return false;
  return !["checkbox", "radio", "button", "submit"].includes(String(el.type || "").toLowerCase());
}
function renderPlaces({ popup = "" } = {}) {
  const panel = $("panel-places");
  if (!panel) return;
  const ae = document.activeElement;
  /* 검색창은 이 목록 밖에 있어 다시 그려도 포커스가 남으므로 바로 반영한다 */
  const searching = !!(ae && ae.id === "plSearch");
  if (ae && panel.contains(ae) && plIsTyping(ae) && !searching) {
    plPendingRender = true;
    return;
  }
  plPendingRender = false;
  /* 마지막 숨긴 곳을 되돌리면 '숨긴 곳 보기'를 자동으로 꺼서 빈 목록에 머무르지 않게 한다 */
  if (state.plShowHidden && !plPlaces().some((p) => plIsHidden(p.id))) state.plShowHidden = false;
  const filtered = plFiltered();
  if (state.plSelected && !filtered.some((p) => p.id === state.plSelected)) state.plSelected = "";
  plRenderFilters();
  plRenderLegend();
  plRenderMapTools();
  plRenderNearby();
  plRenderCourse();
  plRenderUnlocated();
  plRenderList();
  if (state.tab === "places") {
    plRenderMap();
    const marker = popup ? plMarkers[popup] : null;
    if (marker) marker.openPopup();
  }
}
function plOnShow() {
  renderPlaces();
  plEnsureLeaflet().then((L2) => {
    if (!L2 || state.tab !== "places") return;
    plInitMap();
    if (plMapObj) plMapObj.invalidateSize();
    plRenderMap({ fit: true });
    plSetCourseView();
  });
}
function plSetCourseView() {
  if (!plMapObj) return;
  const pts = plCourseIds().map((id) => plCoords(plById(id))).filter(Boolean);
  if (pts.length > 1) {
    const b = L.latLngBounds(pts.map((c) => [c.lat, c.lng]));
    plMapObj.fitBounds(b.pad(0.25), { maxZoom: 15 });
  }
}
function plCenterOn(id) {
  const p = plById(id);
  if (!p) return;
  const c = plCoords(p);
  state.plSelected = id;
  plRenderNearby();
  plRenderMapTools();
  plSyncSelectedCards();
  if (!c) { toast("좌표가 없어 지도에 표시할 수 없어요 — 네이버지도로 확인해 주세요"); return; }
  plEnsureLeaflet().then((L2) => {
    if (!L2) return;
    plInitMap();
    if (!plMapObj) return;
    plMapObj.setView([c.lat, c.lng], Math.max(plMapObj.getZoom(), 15));
    const marker = plMarkers[id];
    if (marker) marker.openPopup();
  });
}

/* ---------- 맛집 탭 이벤트 ---------- */
/* v44.0: 검색어를 바꾸면 언제나 1페이지부터 (필터·숨김 변경도 같다) */
function plSetQuery(v) {
  state.plQuery = String(v || "");
  state.plPage = 1;
  const el = $("plSearch");
  if (el && el.value !== state.plQuery) el.value = state.plQuery;
  const clear = $("plSearchClear");
  if (clear) clear.hidden = !state.plQuery;
  renderPlaces();
  if (state.tab === "places") plRenderMap();
}
(function plBindPanel() {
  const panel = $("panel-places");
  if (!panel) return;
  panel.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#plSearchClear")) { plSetQuery(""); return; }
    const region = t.closest("[data-pl-region]");
    if (region) {
      state.plRegion = region.dataset.plRegion;
      state.plSelected = "";
      state.plPage = 1;
      renderPlaces();
      plRenderMap({ fit: true });
      return;
    }
    const cat = t.closest("[data-pl-cat]");
    if (cat) {
      state.plCat = cat.dataset.plCat;
      state.plSelected = "";
      state.plPage = 1;
      renderPlaces();
      plRenderMap({ fit: true });
      return;
    }
    const pageBtn = t.closest("[data-pl-page]");
    if (pageBtn) {
      const target = Number(pageBtn.dataset.plPage);
      const pages = plPageCount(plFiltered().length);
      const next = Math.min(Math.max(1, Number.isFinite(target) ? target : 1), pages);
      if (next === state.plPage) return;
      state.plPage = next;
      plRenderList();
      const bar = panel.querySelector(".pl-board-bar");
      if (bar && bar.scrollIntoView) bar.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    /* 펼치기/접기 버튼만 먼저 (행 안의 빠른 버튼은 아래에서 따로 처리한다) */
    const tglBtn = t.closest("button[data-pl-toggle]");
    if (tglBtn) { plToggleRow(tglBtn.dataset.plToggle); return; }
    const rad = t.closest("button[data-radius]");
    if (rad) {
      state.plRadius = Number(rad.dataset.radius) === 1 ? 1 : 2;
      plLS(PL_KEYS.radius, String(state.plRadius));
      plRenderMapTools();
      plRenderNearby();
      return;
    }
    if (t.closest("#plFit")) { plRenderMap({ fit: true }); return; }
    if (t.closest("[data-pl-course-reset]")) {
      state.plCourse = [];
      plSaveCourse();
      renderPlaces();
      if (state.tab === "places") plRenderCourseLayer();
      toast("오늘 코스를 비웠어요");
      return;
    }
    const visitBtn = t.closest("button[data-pl-visit]");
    if (visitBtn) {
      const id = visitBtn.dataset.plVisit;
      const cur = plVisit(id);
      plSaveVisit(id, { visited: !cur.visited, visitedAt: !cur.visited ? (cur.visitedAt || plToday()) : "" })
        .then((ok) => { if (ok) renderPlaces({ popup: id }); });
      return;
    }
    const noteBtn = t.closest("[data-pl-note-save]");
    if (noteBtn) {
      const id = noteBtn.dataset.plNoteSave;
      const input = panel.querySelector(`[data-pl-note="${id}"]`);
      const val = (input ? input.value : "").slice(0, 200);
      plSaveVisit(id, { note: val }).then((ok) => { if (ok) toast("메모를 저장했어요"); });
      return;
    }
    const courseBtn = t.closest("[data-pl-course]");
    if (courseBtn) { plToggleCourse(courseBtn.dataset.plCourse); return; }
    const hideBtn = t.closest("[data-pl-hide]");
    if (hideBtn) { plToggleHidden(hideBtn.dataset.plHide); return; }
    const imgBtn = t.closest("[data-pl-img]");
    if (imgBtn) { plShowImg(imgBtn.dataset.plImg); return; }
    const centerBtn = t.closest("[data-pl-center]");
    if (centerBtn) { plCenterOn(centerBtn.dataset.plCenter); return; }
    /* 행의 빈 곳을 누르면 상세를 펼치거나 접는다 (안쪽 버튼·링크는 위에서 이미 처리됨) */
    const rowLine = t.closest(".pl-row-line[data-pl-toggle]");
    if (rowLine) { plToggleRow(rowLine.dataset.plToggle); return; }
    const card = t.closest("[data-pl-card]");
    if (card && !t.closest("a,button,select,input,label")) {
      state.plSelected = card.dataset.plCard;
      plSyncSelectedCards();
      plRenderNearby();
      plRenderMapTools();
    }
  });
  panel.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "plUnvisitedOnly") {
      state.plUnvisited = !!t.checked;
      state.plPage = 1;
      plLS(PL_KEYS.unvisited, state.plUnvisited ? "1" : "0");
      renderPlaces();
      plRenderMap({ fit: true });
      return;
    }
    if (t.id === "plShowHidden") {
      state.plShowHidden = !!t.checked;
      state.plSelected = "";
      state.plPage = 1;
      renderPlaces();
      if (state.tab === "places") plRenderMap({ fit: true });
      return;
    }
    const check = t.closest("input[data-pl-visit]");
    if (check) {
      const id = check.dataset.plVisit;
      const cur = plVisit(id);
      plSaveVisit(id, { visited: check.checked, visitedAt: check.checked ? (cur.visitedAt || plToday()) : "" })
        .then((ok) => { if (ok) renderPlaces(); });
      return;
    }
    const date = t.closest("input[data-pl-date]");
    if (date) {
      plSaveVisit(date.dataset.plDate, { visitedAt: date.value || plToday() }).then((ok) => { if (ok) renderPlaces(); });
      return;
    }
    const rev = t.closest("select[data-pl-revisit]");
    if (rev) {
      plSaveVisit(rev.dataset.plRevisit, { revisit: rev.value }).then((ok) => { if (ok) toast("재방문 의사를 저장했어요"); });
    }
  });
  /* 검색어는 입력할 때마다 바로 (검색창은 다시 그리지 않으므로 포커스가 남는다) */
  panel.addEventListener("input", (e) => {
    if (e.target && e.target.id === "plSearch") plSetQuery(e.target.value);
  });
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && e.target && e.target.id === "plSearch") plSetQuery("");
  });
  /* 입력 중에는 다시 그리지 않고, 입력이 끝나면 밀린 렌더를 한 번에 처리한다 */
  panel.addEventListener("focusout", () => {
    setTimeout(() => {
      const ae = document.activeElement;
      if (plPendingRender && !(ae && panel.contains(ae) && plIsTyping(ae))) {
        renderPlaces();
        if (state.tab === "places") plRenderCourseLayer();
      }
    }, 60);
  });
})();
/* v43.9: 사진을 못 불러오면 썸네일 상자만 조용히 지운다 (깨진 아이콘 대신) */
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img || img.tagName !== "IMG") return;
  const box = img.closest(".pl-thumb, .pl-pop-thumb");
  if (box) box.remove();
  else if (img.classList.contains("pl-lb-img")) plHideImg();
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.plLightbox) plHideImg();
});
plEnsureLightbox();
window.addEventListener("resize", () => { if (plMapObj && state.tab === "places") plMapObj.invalidateSize(); });
/* 저장해 둔 필터·반경·코스 기본값을 읽는다 (미방문만 보기 기본 ON) */
plInitPrefs();

/* ===================== 탭 ===================== */
const TAB_KEYS = ["map", "chat", "board", "cal", "places", "usage", "memory", "rewards", "api"];
/* v43.8: 📊 사용량·🧠 기억은 상단 오른쪽 '⋯ 더보기' 메뉴로 옮겼다 (탭 전환은 그대로) */
const MORE_TABS = ["usage", "memory"];
function moreMenuEl() { return $("tabMoreMenu"); }
function moreBtnEl() { return $("tabMoreBtn"); }
function closeMore() {
  const m = moreMenuEl();
  if (m) m.hidden = true;
  const b = moreBtnEl();
  if (b) { b.setAttribute("aria-expanded", "false"); b.classList.remove("open"); }
  state.plMoreOpen = false;
}
function toggleMore() {
  const m = moreMenuEl();
  if (!m) return;
  if (!m.hidden) { closeMore(); return; }
  m.hidden = false;
  const b = moreBtnEl();
  if (b) { b.setAttribute("aria-expanded", "true"); b.classList.add("open"); }
  state.plMoreOpen = true;
}
function syncMoreState(key) {
  const b = moreBtnEl();
  if (b) {
    const on = MORE_TABS.includes(key);
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  }
  document.querySelectorAll("#tabMoreMenu .more-item").forEach((it) => {
    const on = it.dataset.tab === key;
    it.classList.toggle("on", on);
    if (on) it.setAttribute("aria-current", "page");
    else it.removeAttribute("aria-current");
  });
}
function showTab(key, { scroll = true, silent = false } = {}) {
  if (!TAB_KEYS.includes(key)) key = "map";
  state.tab = key;
  document.querySelectorAll(".tab").forEach((t) => {
    if (t.dataset.more) return;
    const on = t.dataset.tab === key;
    t.classList.toggle("active", on);
    t.setAttribute("aria-selected", on ? "true" : "false");
  });
  syncMoreState(key);
  closeMore();
  TAB_KEYS.forEach((k) => {
    const p = $("panel-" + k);
    if (p) p.hidden = k !== key;
  });
  /* v33: 대화방에 들어오면 렌더 뒤 맨 아래 최신 메시지로 */
  if (key === "chat") scrollChatBottomSoon();
  if (key === "memory") renderMemory();
  if (key === "rewards") renderRewards();
  if (key === "places") plOnShow();
  if (scroll) window.scrollTo({ top: 0, behavior: silent ? "auto" : "smooth" });
}
$("tabs").addEventListener("click", (e) => {
  if (e.target.closest(".tab-more-btn")) { toggleMore(); return; }
  const item = e.target.closest("#tabMoreMenu .more-item");
  if (item) { showTab(item.dataset.tab); return; }
  const b = e.target.closest(".tab");
  if (!b) return;
  showTab(b.dataset.tab);
});
document.addEventListener("click", (e) => {
  if (!state.plMoreOpen) return;
  if (e.target.closest("#tabMore")) return;
  closeMore();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.plMoreOpen) closeMore();
});
const apiBackBtn = $("apiBack");
if (apiBackBtn) apiBackBtn.onclick = () => showTab("map");
const openApiBtn = $("openApiGuide");
if (openApiBtn) openApiBtn.onclick = () => { closeSettings(); showTab("api"); };

/* ===================== 설정 모달 · 프록시 상태 ===================== */
function proxyUsageLine() {
  const d = state.proxy.data;
  if (!d || !d.used) {
    return state.proxy.error ? `사용량을 불러오지 못했어요: ${state.proxy.error}` : "오늘 사용량을 불러오는 중…";
  }
  const used = d.used, lim = d.limits || {}, rem = d.remaining || {};
  const left = Number.isFinite(rem.dailyCalls) ? rem.dailyCalls : Math.max(0, (lim.perDay || 0) - (used.requests || 0));
  const m = d.monthUsed || {};
  return `오늘 AI ${used.requests || 0}회 · 예상 $${Number(used.estimatedUsd || 0).toFixed(6)} · 잔여 ${left}/${lim.perDay ?? "-"}회 · 이번 달 $${Number(d.budget?.spentUsd || 0).toFixed(6)}/$${Number(d.budget?.budgetUsd || 0)}`;
}

function renderProxyStatus() {
  const s = proxyStatus();
  const badge = !state.authOk
    ? "로그인하면 프록시에 연결돼요"
    : (state.proxy.error ? "프록시 응답 오류" : (state.proxy.connected ? "Cloudflare 보안 프록시 연결됨 (키 서버 보관)" : "프록시 연결 확인 중…"));
  for (const id of ["proxyDot", "proxyDot2"]) {
    const el = $(id);
    if (el) el.className = "proxy-dot " + (s.on ? "on" : (state.proxy.error ? "err" : "wait"));
  }
  for (const id of ["proxyBadge", "proxyBadge2"]) {
    const el = $(id);
    if (el) el.textContent = badge;
  }
  for (const id of ["proxyUsageLine", "proxyUsageLine2"]) {
    const el = $(id);
    if (el) el.textContent = proxyUsageLine();
  }
  const foot = $("proxyFoot");
  if (foot) {
    foot.textContent = state.proxy.usageAt
      ? `마지막 확인 ${timeLabel(state.proxy.usageAt)} · 오늘(KST) 프록시 집계 · 예상 비용은 근사치`
      : "오늘(KST) 프록시 집계 · 예상 비용은 근사치";
  }
  renderProxyUsage();
  renderStorage();
  renderMonitor();
}

function modelRows(byModel) {
  const list = Object.entries(byModel || {}).sort((a, b) => (b[1].calls || 0) - (a[1].calls || 0));
  if (!list.length) return `<div class="proxy-model">기록 없음</div>`;
  return list.map(([name, m]) => `
    <div class="proxy-model">
      <b>${esc(name)}</b>
      <span>${m.calls || 0}회 · 입력 ${Number(m.promptTokens || 0).toLocaleString()} · 출력 ${Number(m.completionTokens || 0).toLocaleString()}</span>
      <em>약 $${Number(m.estimatedUsd || 0).toFixed(6)}</em>
    </div>`).join("");
}

function renderProxyUsage() {
  const box = $("proxyMetrics");
  if (!box) return;
  const d = state.proxy.data;
  if (!d || !d.used) {
    box.innerHTML = `<div class="proxy-empty">${esc(state.proxy.error ? "사용량을 불러오지 못했어요: " + state.proxy.error : "오늘 사용량을 불러오는 중…")}</div>`;
    return;
  }
  const used = d.used, monthUsed = d.monthUsed || {}, monthTotal = d.monthTotal || {};
  const lim = d.limits || {}, rem = d.remaining || {}, budget = d.budget || {};
  const left = Number.isFinite(rem.dailyCalls) ? rem.dailyCalls : Math.max(0, (lim.perDay || 0) - (used.requests || 0));
  const pct = lim.perDay ? Math.min(100, Math.round(((used.requests || 0) / lim.perDay) * 100)) : 0;
  const monthPct = lim.monthCalls ? Math.min(100, Math.round(((monthUsed.requests || 0) / lim.monthCalls) * 100)) : 0;
  const spent = Number(budget.spentUsd || 0);
  const budgetPct = budget.budgetUsd ? Math.min(100, Math.round((spent / budget.budgetUsd) * 100)) : 0;

  box.innerHTML = `
    <div class="proxy-metric"><span>오늘 AI 호출</span><b>${used.requests || 0}<i>회</i></b><em>일일 한도 ${lim.perDay || "-"}회의 ${pct}%</em></div>
    <div class="proxy-metric"><span>오늘 토큰</span><b>${Number(used.totalTokens || 0).toLocaleString()}</b><em>입력 ${Number(used.promptTokens || 0).toLocaleString()} · 출력 ${Number(used.completionTokens || 0).toLocaleString()}</em></div>
    <div class="proxy-metric"><span>오늘 예상 비용</span><b>$${Number(used.estimatedUsd || 0).toFixed(6)}</b><em>${esc(d.pricingNote || "단가표 기반 추정 비용")}</em></div>
    <div class="proxy-metric"><span>잔여 일일 한도</span><b>${left}<i>회</i></b><em>분당 ${lim.perMinute || "-"}회 제한</em></div>

    <div class="proxy-section"><h4>오늘 모델별</h4>${modelRows(used.byModel)}</div>
    <div class="proxy-section"><h4>이번 달 (${esc(d.month || "")})</h4>
      <div class="proxy-month-line">
        <span><b>${monthUsed.requests || 0}</b>회 / ${lim.monthCalls || "-"}회 · 잔여 ${rem.monthCalls ?? "-"}회</span>
        <span>토큰 ${Number(monthUsed.totalTokens || 0).toLocaleString()}</span>
      </div>
      <div class="proxy-budget">
        <span>예산 $${Number(budget.budgetUsd || 0).toFixed(2)} 중 추정 $${spent.toFixed(6)} 사용 · 잔여 $${Number(budget.remainingUsd || 0).toFixed(6)}</span>
        <div class="proxy-bar"><i style="width:${budgetPct}%"></i></div>
      </div>
      ${modelRows(monthUsed.byModel)}
      <div class="proxy-total">팀 전체 이번 달 ${monthTotal.requests || 0}회 · 추정 $${Number(monthTotal.estimatedUsd || 0).toFixed(6)}</div>
    </div>
    <div class="proxy-note">단가표 기반 추정 비용(실제 청구액과 다를 수 있음) · 한도는 Durable Object 원자적 카운터로 정확히 막습니다.</div>`;
}

const proxyRefreshBtn = $("proxyRefresh");
if (proxyRefreshBtn) {
  proxyRefreshBtn.onclick = () => { state.proxy.usageAt = 0; loadProxyUsage(true); toast("사용량을 다시 불러와요"); };
}

function openSettings() {
  $("kvProject").textContent = firebaseConfig.projectId;
  $("kvDb").textContent = firebaseConfig.databaseURL;
  $("settingsMsg").textContent = "";
  $("settingsModal").hidden = false;
  renderRole();
  renderProxyStatus();
  loadProxyUsage();
}
function closeSettings() { $("settingsModal").hidden = true; }

$("settingsBtn").onclick = openSettings;
$("closeSettings").onclick = closeSettings;
$("settingsModal").addEventListener("click", (e) => { if (e.target === $("settingsModal")) closeSettings(); });
$("approvalOk").onclick = approvePending;
$("approvalCancel").onclick = cancelPending;

/* v36: 설정창 다크모드 토글 (새로고침 유지 · 로그인 화면 포함) */
const themeToggleBtn = $("themeToggle");
if (themeToggleBtn) {
  themeToggleBtn.onclick = () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    setTheme(next);
    toast(next === "dark" ? "다크 모드로 바꿨어요" : "라이트 모드로 바꿨어요");
  };
}
syncThemeButton();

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
  renderTeam();
  renderChat();
  renderProxyStatus();
  renderBoard();
  renderMemos();
  renderCalendar();
  renderDay();
  renderUpcoming();
  renderSummary();
  renderMonitor();
  renderMonitorWidget();
  renderSchedules();
  renderMemory();
  refreshOfficeView();
}
renderRole();
showLock();

/* =====================================================================
   v31 · 오늘의 아침 브리핑 / v40 · 5인 오픈 오피스 맵
   ===================================================================== */

/* ---------- 브리핑 ---------- */
const BRIEF_STORE = "office.briefingCollapse";

function readBriefStore() {
  try { return JSON.parse(localStorage.getItem(BRIEF_STORE) || "null"); } catch (e) { return null; }
}
function writeBriefStore(v) {
  try { localStorage.setItem(BRIEF_STORE, JSON.stringify(v)); } catch (e) {}
}
function briefLinesFrom(v) {
  if (!v) return { title: "", date: "", lines: [] };
  if (typeof v === "string") return { title: "", date: "", lines: [v] };
  if (typeof v !== "object") return { title: "", date: "", lines: [] };
  const lines = [];
  const push = (t) => {
    const s = String(t == null ? "" : t).trim();
    if (s) lines.push(s);
  };
  for (const key of ["text", "body", "summary", "message", "content"]) {
    if (typeof v[key] === "string") push(v[key]);
  }
  const items = Array.isArray(v.items) ? v.items : (Array.isArray(v.lines) ? v.lines : null);
  if (items) items.forEach((it) => push(typeof it === "string" ? it : (it && (it.text || it.title || it.body))));
  return {
    title: typeof v.title === "string" ? v.title : "",
    date: typeof v.date === "string" ? v.date : "",
    lines,
  };
}
function briefView() {
  const today = todayYmd();
  const parsed = briefLinesFrom(state.briefing);
  let lines = parsed.lines.flatMap((s) => String(s).split(/\n+/)).map((s) => s.trim()).filter(Boolean);
  let source = "brief";
  let key = "";
  let date = parsed.date || "";

  if (lines.length) {
    key = `brief:${date || today}:${h32(lines.join("|"))}`;
  } else {
    const memos = Object.entries(state.memos || {})
      .map(([id, m]) => ({ id, ...(m || {}) }))
      .sort((a, b) => (b.at || 0) - (a.at || 0));
    const latest = memos[0];
    if (latest && latest.text) {
      source = "memo";
      date = "";
      lines = String(latest.text).split(/\n+/).map((s) => s.trim()).filter(Boolean);
      key = `memo:${latest.id}:${latest.at || 0}`;
    } else {
      source = "default";
      date = "";
      lines = ["아직 오늘 브리핑이 올라오지 않았어요. 대화방에서 @GPT를 부르면 업무·일정을 정리해 줘요."];
      key = `default:${today}`;
    }
  }

  const meta = source === "brief"
    ? `${date ? dateLabel(date) : dateLabel(today)} · Firebase /office/briefing/today`
    : source === "memo"
      ? `${dateLabel(today)} · 최근 전달사항으로 대신 보여줘요`
      : `${dateLabel(today)} · 아직 브리핑 없음`;
  return { lines, source, key, date, title: parsed.title, meta };
}

let briefRenderedKey = "";
function renderBriefing() {
  const card = $("briefCard");
  if (!card) return;
  const v = briefView();
  const meta = $("briefMeta");
  if (meta) meta.textContent = v.meta;

  const body = $("briefBody");
  if (body) {
    body.innerHTML = v.lines.map((t) => `<p class="brief-line">${esc(t)}</p>`).join("")
      + (v.source === "brief" && v.title ? "" : "");
  }
  const barText = $("briefBarText");
  if (barText) barText.textContent = v.lines[0] || "오늘의 아침 브리핑";

  const saved = readBriefStore();
  const sameDay = saved && saved.key === v.key;
  const collapsed = !!(sameDay && saved.collapsed);
  card.dataset.collapsed = collapsed ? "true" : "false";

  /* 같은 세션에서 브리핑 내용이 새로 바뀌면 살짝 반짝여 알린다 */
  if (briefRenderedKey && briefRenderedKey !== v.key && v.source === "brief") {
    card.dataset.fresh = "true";
    setTimeout(() => { card.dataset.fresh = "false"; }, 1700);
  }
  briefRenderedKey = v.key;
}
function setBriefCollapsed(collapsed) {
  const v = briefView();
  writeBriefStore({ key: v.key, collapsed: !!collapsed, at: Date.now() });
  renderBriefing();
}
const briefToggleBtn = $("briefToggle");
if (briefToggleBtn) briefToggleBtn.onclick = () => setBriefCollapsed(true);
const briefBarBtn = $("briefBar");
if (briefBarBtn) briefBarBtn.onclick = () => setBriefCollapsed(false);

/* ---------- v40 · 5인 캐릭터 · 자리 이동 / v41 · 6인 ---------- */
const MAP_CHARS = [
  /* v41 · 오픈형 사각형 6인 오피스 — 위·왼쪽부터 시계 방향으로 엣셈·GPT·제미나이, 아래 미닛·위닛, 가운데 뮤즈 라운지 */
  { key: "gpt", home: [50, 36.5], spots: [[50, 36.5], [44, 37.5], [56, 37], [47, 39.5], [53, 39.5], [50, 34]] },
  { key: "gemini", home: [69, 39.5], spots: [[69, 39.5], [74, 40.5], [65, 39.5], [72, 42], [62, 41], [70, 37]] },
  { key: "etssem", home: [27, 40], spots: [[27, 40], [25.5, 39.5], [29, 40.5], [31, 40], [27.5, 42], [32.5, 41]] },
  { key: "minit", home: [38, 87], spots: [[38, 87], [44, 88], [35, 85], [42, 84], [39, 91], [46, 86]] },
  { key: "weneed", home: [66, 86], spots: [[66, 86], [70, 87], [61, 85], [67, 89], [58, 86], [63, 83]] },
  /* v41 · 뮤즈는 가운데 라운지(원형 테이블)에 앉아 비교하고, 라운지를 크게 돌아다닌다 */
  { key: "muse", home: [35, 61], spots: [[35, 61], [52, 61], [44, 66], [31, 57], [55, 57], [44, 50]] },
];

/* v40 · 랜덤 잡담/유머 대사 — 각 캐릭터의 역할과 일상(카페 위니드·원두·캠핑·앱테크·0원 샘플·검색·예산)을 담았다 */
const JOKES = {
  etssem: [
    "원두 5kg 왔어요, 냄새 미쳤죠?",
    "5분 순찰 완료! 특이사항 없음",
    "캠핑 예약은 내가 챙긴다니까요",
    "출석 체크 4개 완료, 3,000P 벌었어요",
    "사장님, 커피 오늘 세 잔째예요",
    "예약 2건 확인했어요, 취소는 없어요",
    "할인 없이 결제하는 건 못 참죠",
    "달천 캠핑장 빈자리 보고 있어요",
    "앱테크 4개 돌리는 중, 귀찮지만 이득",
    "메모가 업무보다 많아졌어요",
    "영수증 정리하다 하루 다 갔네요",
    "연극 표, 좋은 자리로 잡아 뒀어요",
    "커피는 장비빨, 예약은 타이밍빨",
    "가게 폰은 위닛이, 손님 응대는 제가",
    "무료 배송 맞추려고 3천원 더 담았어요",
    "이번 주 캠핑 장비 리스트 뽑는 중",
  ],
  weneed: [
    "모니터 24시간 돌아갑니다",
    "어서 오세요! 원두 향 좋죠?",
    "원두 재고 3봉 남았어요",
    "취소표 떴어요, 지금이 타이밍",
    "오늘은 조용한 하루네요",
    "가게 폰 배터리 100%, 마음도 100%",
    "샷 두 번 갈아요, 그게 기본이죠",
    "모니터가 변했어요! …아닌가요?",
    "정산 마감 완료, 오늘도 흑자",
    "시럽 떨어졌어요, 사장님!",
    "매출 알림이 세 번 울렸어요",
    "크림 라떼 하나 나갑니다",
    "손님이 사진 찍고 가셨어요",
    "휴무에도 혹시 몰라 켜 뒀어요",
    "변화 없음이 제일 좋은 보고예요",
    "커피머신이 오늘 유난히 성실하네요",
  ],
  minit: [
    "0원 샘플 4건 응모 완료!",
    "체험단 붙었어요, 리뷰만 쓰면 끝",
    "공모전 마감 3일 전이에요",
    "설문 5분이면 커피 기프티콘!",
    "사은품 응모 12건 돌려 놨어요",
    "이거 진짜 무료 맞아요? 확인함",
    "샘플은 모으는 게 아니라 거두는 거죠",
    "응모는 쓰는 게 아니라 줍는 거예요",
    "서포터즈 되면 제가 다녀올게요",
    "원두 샘플 왔어요, 카페에 딱",
    "새 이벤트 3건 떴어요",
    "당첨 문자 오면 제일 먼저 알려드려요",
    "무료라서 응모했어요, 이유는 그게 다죠",
    "샘플 테이블이 오피스 인기 1위",
    "체험단 셋 중 하나는 붙더라고요",
    "응모 안 하면 0%, 하면 1%",
  ],
  muse: [
    "쿠팡 특가 3건 찾았어요, 지금이 최저가",
    "이거 3,000원 할인인데 안 사면 손해야",
    "가격 비교는 제가, 결제 판단은 사장님이",
    "무료배송 맞추려고 하나만 더 담았어요",
    "리뷰 1,200개 읽었어요, 별 4.5면 믿어도 돼요",
    "요새 난리난 캠핑 장비는 이겁니다",
    "네이버 최저가, 쿠팡보다 오히려 쌌어요",
    "트렌드 1위가 벌써 품절이래요",
    "쿠폰 3장 쌓였어요, 쓸 데 찾는 중",
    "할인 알림이 절 부릅니다",
    "이 상품, 작년엔 두 배였어요",
    "장바구니 42개인데 결제는 0건이에요",
    "배송비 3,000원 때문에 3만원 썼어요",
    "쇼핑은 정보력, 검색은 자신 있어요",
    "제휴몰 적립 5%면 사는 게 맞죠",
    "장바구니 정리하다 하루 다 갔네요",
  ],
  gpt: [
    "예산 3% 절감안, 보고서에 넣었어요",
    "업무 분배 끝, 이제 실행만 남았어요",
    "회의는 15분이면 충분합니다",
    "이 계획, 80%는 잘 될 겁니다",
    "판단은 제가, 결제는 엣셈이",
    "오늘 목표 3개, 딱 맞췄습니다",
    "팀장 자리는 양보하지 않습니다",
    "일이 많으면 순서를 바꾸면 됩니다",
    "이건 지금 안 해도 되는 일이에요",
    "보고는 한 줄로 부탁드립니다",
    "제 판단엔 늘 3%의 근거가 있습니다",
    "일정 조율 완료, 이제 커피 타임",
    "결론부터 말하면, 됩니다",
    "배정은 공평하게, 커피는 먼저",
    "저는 회의실 뒤가 아니라 가운데 앉습니다",
    "계획이 없으면 커피도 식습니다",
  ],
  gemini: [
    "출처 3개 비교 끝, 결론은 같아요",
    "검색은 넓게, 요약은 짧게",
    "이번 건 자료가 200페이지예요",
    "팩트 체크 중입니다, 잠시만요",
    "리서치 3건 대기, 커피부터",
    "그 정보, 2019년 기준이에요",
    "구글에 물어보면 제가 나옵니다",
    "한 줄 요약으로 정리해 드릴게요",
    "캠핑장 후보 5곳 추렸어요",
    "이건 블로그 글은 빼고 보세요",
    "출처 없는 말은 안 믿습니다",
    "검색 30초 만에 답 나왔어요",
    "자료 정리하다 파일이 12개로 늘었네요",
    "질문이 좋으면 답도 좋아집니다",
    "조사는 제가, 판단은 팀장이",
    "확인 안 한 정보는 안 드립니다",
  ],
};

function charEl(key) { return document.querySelector(`.char[data-char="${key}"]`); }
function bubbleEl(key) { return document.querySelector(`.char[data-char="${key}"] .bubble`); }
function placeChar(key, p, animate = true) {
  const el = charEl(key);
  if (!el) return;
  if (!animate) el.style.transition = "none";
  el.style.left = p[0] + "%";
  el.style.top = p[1] + "%";
  if (!animate) requestAnimationFrame(() => { el.style.transition = ""; });
}
function currentSpot(key) {
  const el = charEl(key);
  if (!el) return null;
  const left = parseFloat(el.style.left);
  const top = parseFloat(el.style.top);
  return [Number.isFinite(left) ? left : 0, Number.isFinite(top) ? top : 0];
}
function stepCharacter(cfg) {
  const el = charEl(cfg.key);
  if (!el) return;
  const here = currentSpot(cfg.key);
  const options = cfg.spots.filter((p) => !here || Math.abs(p[0] - here[0]) > 1.5 || Math.abs(p[1] - here[1]) > 1.5);
  if (!options.length) return;
  const next = options[Math.floor(Math.random() * options.length)];
  el.classList.toggle("flip", !!(here && next[0] < here[0] - 1));
  el.classList.add("walking");
  placeChar(cfg.key, next);
  clearTimeout(el._walkT);
  el._walkT = setTimeout(() => el.classList.remove("walking"), 2550);
}

let mapTimer = null;
function startMapMotion() {
  stopMapMotion();
  mapTimer = setInterval(() => {
    if (document.hidden || !state.authOk || !state.map.move) return;
    const pool = MAP_CHARS.filter(() => Math.random() < 0.55);
    (pool.length ? pool : []).forEach(stepCharacter);
  }, 5200);
}
function stopMapMotion() {
  if (mapTimer) { clearInterval(mapTimer); mapTimer = null; }
  MAP_CHARS.forEach((c) => {
    const el = charEl(c.key);
    if (el) {
      el.classList.remove("walking");
      clearTimeout(el._walkT);
    }
  });
}
function setMapMovement(on) {
  state.map.move = !!on;
  applyCharImages();
  const btn = $("mapMoveBtn");
  if (btn) btn.setAttribute("aria-pressed", on ? "true" : "false");
  const label = $("mapMoveLabel");
  if (label) label.textContent = on ? "ON" : "OFF";
  const foot = $("mapFoot");
  if (foot) {
    foot.textContent = on
      ? "여섯 명이 오픈 오피스를 오가고 있어요 · 자리를 누르면 이동 · 캐릭터를 누르면 한마디"
      : "움직임을 꺼서 각자 자리에 있어요 · 자리를 누르면 이동 · 캐릭터를 누르면 한마디";
  }
  if (on) startMapMotion();
  else {
    stopMapMotion();
    MAP_CHARS.forEach((c) => {
      const el = charEl(c.key);
      if (el) el.classList.remove("flip");
      placeChar(c.key, c.home);
    });
  }
}
const mapMoveBtn = $("mapMoveBtn");
if (mapMoveBtn) mapMoveBtn.onclick = () => setMapMovement(!state.map.move);

/* ---------- 상황별 말풍선 + 랜덤 잡담 ---------- */
function todayMonitor() {
  /* v44.5: 실제 DB(모니터별 누적값)도 같은 계산을 쓴다 — 말풍선이 빈 통계를 읽지 않게 */
  const c = monitorCounts();
  return { day: c.day, total: c.total, derived: c.derived };
}
function charStatus(key) {
  const pending = pendingMonitorReports();
  const mon = todayMonitor();
  if (key === "gpt") {
    if (state.monitor.collecting) return { text: "모니터 결과 취합 중…", tone: "ok" };
    if (pending.length) return { text: `미회수 리포트 ${pending.length}건 · 취합 대기`, tone: "warn" };
    const open = taskList().filter((t) => (t.col || "todo") !== "done" && t.col !== "failed");
    if (open.length) return { text: `팀 업무 ${open.length}건 조율 중`, tone: "" };
    return null;
  }
  if (key === "weneed") {
    const err = state.monitorStats?.lastError;
    if (err?.errorCode && (Date.now() - (err.at || 0)) < 30 * 60e3) {
      return { text: `모니터 오류 ${err.errorCode}`, tone: "hot" };
    }
    if (mon.day.errors) return { text: `오늘 오류 ${mon.day.errors}건`, tone: "hot" };
    if (mon.day.changed) return { text: `변화 ${mon.day.changed}건 감지!`, tone: "warn" };
    if (pending.length) return { text: `변화 ${pending.length}건 보고함`, tone: "warn" };
    if ((mon.total.runs || 0) > 0) return { text: `무변화 · 조용해요 (${mon.day.runs || mon.total.runs}회)`, tone: "ok" };
    return null;
  }
  if (key === "etssem") {
    const mine = taskList().filter((t) => !["shop", "minit", "muse"].includes(t.owner) && (t.col || "todo") === "todo");
    if (mine.length) return { text: `대기 업무 ${mine.length}건 있어요`, tone: "warn" };
    return null;
  }
  if (key === "minit") {
    const evts = taskList().filter((t) => t.owner === "minit" && (t.col || "todo") !== "done" && t.col !== "failed");
    if (evts.length) return { text: `이벤트 ${evts.length}건 정리 중`, tone: "ok" };
    return null;
  }
  if (key === "muse") {
    const carts = taskList().filter((t) => t.owner === "muse" && (t.col || "todo") !== "done" && t.col !== "failed");
    if (carts.length) return { text: `가격비교 ${carts.length}건 보는 중`, tone: "ok" };
    return null;
  }
  if (key === "gemini") {
    if (state.proxy.error) return { text: "프록시 응답 오류", tone: "hot" };
    return null;
  }
  return null;
}

/* 잡담은 한 번에 1~2명씩, 한 대사가 6초쯤 떠 있다가 사라진다 */
const BUBBLE_TICK_MS = 2600;
const BUBBLE_MS = 6400;
/* 폰(560px 이하)에서는 지도가 좁아 한 번에 한 명만 말한다 */
function bubbleMax() { return window.innerWidth <= 560 ? 1 : 2; }
let bubbleTimer = null;
let lastJoke = -1;

function jokeLine(key) {
  const arr = JOKES[key] || [];
  if (!arr.length) return "";
  let i = Math.floor(Math.random() * arr.length);
  if (arr.length > 1 && i === lastJoke) i = (i + 1) % arr.length;
  lastJoke = i;
  return arr[i];
}
function isStatus(el) { return el && el.dataset.mode === "status"; }
function jokeShownCount() {
  return MAP_CHARS.filter((c) => {
    const el = bubbleEl(c.key);
    return el && el.classList.contains("show") && el.dataset.mode === "joke";
  }).length;
}
/* 실제 상태(업무·모니터·오류)는 항상 자기 말풍선을 갖는다 */
function refreshBubbles() {
  MAP_CHARS.forEach((c) => {
    const el = bubbleEl(c.key);
    if (!el) return;
    const st = charStatus(c.key);
    if (st) {
      if (el.dataset.mode !== "status" || el.textContent !== st.text) {
        el.textContent = st.text;
        el.dataset.tone = st.tone || "";
        el.classList.add("show");
      }
      el.dataset.mode = "status";
      clearTimeout(el._hideT);
    } else if (el.dataset.mode === "status") {
      el.dataset.mode = "";
      el.dataset.tone = "";
      el.textContent = "";
      el.classList.remove("show");
    }
  });
}
function showJoke(key, ms) {
  const el = bubbleEl(key);
  if (!el) return;
  const line = jokeLine(key);
  if (!line) return;
  clearTimeout(el._hideT);
  el.dataset.mode = "joke";
  el.dataset.tone = "";
  el.textContent = line;
  el.classList.add("show");
  el._hideT = setTimeout(() => {
    if (el.dataset.mode !== "joke") return;
    el.classList.remove("show");
    el.dataset.mode = "";
  }, ms || BUBBLE_MS);
}
function bubbleTick() {
  if (document.hidden || !state.authOk) return;
  refreshBubbles();
  const room = bubbleMax() - jokeShownCount();
  if (room <= 0) return;
  const free = MAP_CHARS.filter((c) => {
    const el = bubbleEl(c.key);
    return el && !isStatus(el) && !el.classList.contains("show");
  });
  if (!free.length) return;
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  const n = Math.min(room, free.length > 1 && Math.random() < 0.4 ? 2 : 1);
  free.slice(0, n).forEach((c, idx) => {
    if (idx === 0) showJoke(c.key);
    else setTimeout(() => showJoke(c.key), 900);
  });
}
function startBubbles() {
  if (bubbleTimer) clearInterval(bubbleTimer);
  refreshBubbles();
  const first = MAP_CHARS[Math.floor(Math.random() * MAP_CHARS.length)];
  setTimeout(() => showJoke(first.key, 7000), 700);
  bubbleTimer = setInterval(bubbleTick, BUBBLE_TICK_MS);
}
/* 캐릭터를 누르면 그 사람의 새 잡담으로 바뀐다 */
function initBubbleTap() {
  document.querySelectorAll(".char").forEach((el) => {
    el.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const key = el.dataset.char;
      const st = charStatus(key);
      if (st) {
        const b = bubbleEl(key);
        if (b) { b.textContent = st.text; b.dataset.tone = st.tone || ""; b.dataset.mode = "status"; b.classList.add("show"); }
        return;
      }
      showJoke(key, 5600);
    });
  });
}

/* ---------- 방 클릭 ---------- */
function initMap() {
  if (state.map.started) return;
  state.map.started = true;
  MAP_CHARS.forEach((c) => placeChar(c.key, c.home, false));
  document.querySelectorAll(".room").forEach((btn) => {
    btn.onclick = () => {
      const room = btn.dataset.room;
      if (room === "gpt") {
        setChatFilter("gpt");
        showTab("chat");
        toast("👑 GPT 팀장실 · GPT와의 대화만 보여요");
      } else if (room === "gemini") {
        setChatFilter("gemini");
        showTab("chat");
        toast("🔍 제미나이 리서치실 · 제미나이와의 대화만 보여요");
      } else if (room === "etssem") {
        showTab("board");
        toast("🔴 엣셈 비서실 · 업무 보드로 왔어요");
      } else if (room === "minit") {
        setChatFilter("minit");
        showTab("chat");
        toast("🎁 미닛 이벤트존 · 미닛과의 대화만 보여요");
      } else if (room === "muse") {
        setChatFilter("muse");
        showTab("chat");
        toast("🛍 뮤즈 라운지 · 뮤즈와의 대화만 보여요");
      } else if (room === "weneed") {
        showTab("usage");
        setTimeout(() => {
          const card = $("monitorCard");
          if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 220);
        toast("🔵 위닛 모니터링실 · 모니터 현황을 보여줘요");
      }
    };
  });
  if (state.map.move) startMapMotion();
  startBubbles();
  initBubbleTap();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshBubbles();
  });
}

/* 브리핑·말풍선을 상태 변화에 맞춰 다시 그린다 */
function refreshOfficeView() {
  renderBriefing();
  refreshBubbles();
}

initMap();
renderBriefing();
