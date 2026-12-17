/* ==========================================================================
   v47.8 가독성 회귀 테스트 — node tools/test-readability.mjs
   --------------------------------------------------------------------------
   실제 배포 파일에서 함수를 그대로 뽑아 검사한다(사본이 아니라 원본).
     1) chat.html `formatReadableText` + `highlightMentions`
     2) assets/app.js `formatReadableText` + `chatTextHtml`
     3) 두 파일의 포맷터 결과가 같은지
     4) globals.css 의 말풍선·채팅 줄간격
     5) AI 팀원 5개 프롬프트(GEMINI/GEMI/GEMI_CLAUDE/GPT_PLAN/GPT_REPORT)에 가독성 규칙이 들어 있는지
   ========================================================================== */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

const chat = read("chat.html");
const app = read("assets/app.js");
const style = read("assets/style.css");
const indexHtml = read("index.html");

let failures = 0;
const check = (name, ok, detail = "") => {
  if (ok) return console.log(`ok   ${name}`);
  failures += 1;
  console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
};

/* 파일에서 함수 하나를 이름으로 잘라 낸다(중괄호 짝 맞추기). */
function grabFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found`);
  let depth = 0;
  for (let i = src.indexOf("{", start); i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`function ${name} not closed`);
}
function grabEsc(src) {
  const start = src.indexOf('const esc = (s = "")');
  if (start < 0) throw new Error("esc not found");
  return src.slice(start, src.indexOf("));", start) + 4);
}

const sandbox = [
  grabEsc(chat),
  grabFunction(chat, "formatReadableText"),
  grabFunction(chat, "highlightMentions"),
  grabEsc(app).replace("const esc", "const esc2"),
  grabFunction(app, "formatReadableText").replace("function formatReadableText", "function formatReadableText2"),
  grabFunction(app, "chatTextHtml").replace("function chatTextHtml", "function chatTextHtml2")
    .replace("formatReadableText(", "formatReadableText2(").replace("esc(", "esc2("),
  "return { formatReadableText, formatReadableText2, highlightMentions, chatTextHtml2 };",
].join("\n");

const { formatReadableText, formatReadableText2, highlightMentions, chatTextHtml2 } = new Function(sandbox)();

/* 1. URL 보존 */
const urls = "참고 링크 https://example.com/a?b=1&c=2&d=%ED%95%9C글 그리고 http://t.co/x!y";
const urlOut = formatReadableText(urls);
check("URL 2개 그대로 복원(쿼리·한글 인코딩·느낌표)", urlOut.includes("https://example.com/a?b=1&c=2&d=%ED%95%9C글") && urlOut.includes("http://t.co/x!y"));
check("짧은 글은 줄바꿈 없음", !urlOut.includes("\n"));

/* 2. 항목 기호 줄 분리 — 120자 이상 줄에서만 */
const items = "오늘 정리한 결과는 이렇습니다. ① 대화방 줄간격을 1.45에서 1.65로 넓혔고 말풍선 여백도 10px 13px 로 조금 늘렸습니다. ② 항목 기호가 문장 중간에 붙어 나오면 자동으로 줄을 바꾸게 했습니다. ③ 굵은 글씨와 링크 보존까지 확인했습니다. 내일은 실제 대화로 확인합니다.";
check("120자 이상 줄의 ②③ 앞에 줄바꿈", /\n[②③]/.test(formatReadableText(items)), String(items.length));
check("줄 맨 앞의 • 는 그대로", formatReadableText("• 첫 줄 항목").startsWith("• 첫 줄 항목"));
const bullet = "가격은 만원이고 배송은 이틀이고 재고는 넉넉합니다. 필요하시면 오늘 바로 보내 드릴 수 있습니다. • 색상은 세 가지이고 사이즈도 세 가지입니다. • 문의는 카톡으로 주시면 바로 답합니다. • 교환은 일주일 안에 가능하고 반품 배송비는 저희가 부담합니다.";
check("120자 이상 줄의 • 앞에 줄바꿈", formatReadableText(bullet).includes("\n• "), String(bullet.length));
check("120자 미만 줄은 항목 분리하지 않음", formatReadableText("짧은 줄 ① 하나 ② 둘") === "짧은 줄 ① 하나 ② 둘");

/* 3. 150자 이상 한 줄 → 2문장 단위 빈 줄 */
const long = "오늘 오피스 대화방 가독성 작업을 마쳤습니다. 줄간격을 1.65로 넓혔고 말풍선 여백도 조금 늘렸습니다. 항목 기호가 문장 중간에 붙어 나오면 자동으로 줄을 나눕니다. 그래도 150자 넘게 이어지면 두 문장마다 빈 줄을 넣습니다. 링크는 하나도 깨지지 않게 먼저 보호합니다. 내일 아침에 폰으로 직접 확인하시면 됩니다.";
const longOut = formatReadableText(long);
check("긴 한 줄에 빈 줄 단락", longOut.includes("\n\n"));
check("단락은 2문장 단위(3단락)", longOut.split("\n\n").length === 3, String(longOut.split("\n\n").length));
check("버전·소수점(v47.8, 4.5)은 문장 끝으로 안 봄", formatReadableText("버전 v47.8 로 올렸고 배율은 4.5 로 맞췄습니다. 그리고 나머지 설명이 아주 길게 이어집니다. 확인해 주세요. 마지막 문장입니다. 그리고 끝.").includes("v47.8"));
check("짧은 글은 손대지 않음", formatReadableText("짧은 한 줄 답변입니다.") === "짧은 한 줄 답변입니다.");

/* 4.굵게 + 멘션 + 이스케이프 (chat.html 경로) */
const chatHtml = highlightMentions("**핵심** @미닛 확인 부탁 https://a.b/c?x=1&y=2 <script>");
check("**텍스트** → <strong>", chatHtml.includes("<strong>핵심</strong>"));
check("@멘션 하이라이트", chatHtml.includes('mention-hl">@미닛'));
check("HTML 이스케이프", chatHtml.includes("&lt;script&gt;"));
check("URL 의 & 도 이스케이프되어 안전", chatHtml.includes("https://a.b/c?x=1&amp;y=2"));
check("별표가 화면에 남지 않음", !chatHtml.includes("**"));

/* 5. index.html 경로도 같은 결과 */
const idxHtml = chatTextHtml2("**핵심** @위닛 https://a.b/c?x=1&y=2");
check("app.js: <strong>", idxHtml.includes("<strong>핵심</strong>"));
check("app.js: 멘션", idxHtml.includes('mention">@위닛'));
check("app.js: URL", idxHtml.includes("https://a.b/c?x=1&amp;y=2"));

/* 6. 두 파일 포맷터 동일 */
[urls, items, long, bullet, "결론: OK\n\n다음: 확인"].forEach((s, i) => {
  check(`chat.html · app.js 포맷터 결과 동일 #${i}`, formatReadableText(s) === formatReadableText2(s));
});

/* 7. CSS 줄간격 */
check("chat.html .bubble line-height 1.65", /\.bubble\s*\{[^}]*line-height:\s*1\.65/.test(chat));
check("chat.html .bubble padding 10px 13px", /\.bubble\s*\{[^}]*padding:\s*10px 13px/.test(chat));
check("style.css .chat-text line-height 1.65", /\.chat-text\s*\{[^}]*line-height:\s*1\.65/.test(style));

/* 8. AI 프롬프트 가독성 규칙 (두 파일 5개씩) */
const PROMPTS = ["GEMINI_SYSTEM_PROMPT", "GEMI_SYSTEM_PROMPT", "GEMI_CLAUDE_SYSTEM_PROMPT", "GPT_PLAN_SYSTEM", "GPT_REPORT_SYSTEM"];
for (const [file, src] of [["chat.html", chat], ["assets/app.js", app]]) {
  for (const name of PROMPTS) {
    const at = src.indexOf(`const ${name} = \``);
    check(`${file} ${name} 가독성 규칙`, at >= 0 && src.slice(at, src.indexOf("`;", at)).includes("가독성 규칙"));
  }
}

/* 9. 캐시 버스터 */
check("index.html app.js?v=92 이상", /assets\/app\.js\?v=(9[2-9]|\d{3,})/.test(indexHtml));
check("index.html style.css?v=68 이상", /assets\/style\.css\?v=(6[8-9]|[7-9]\d|\d{3,})/.test(indexHtml));

console.log(failures ? `\n${failures}건 실패` : "\n모두 통과");
process.exit(failures ? 1 : 0);
