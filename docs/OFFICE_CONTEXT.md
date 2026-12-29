# 모두의 오피스 — 통합 구조 요약 (OFFICE_CONTEXT.md)

> 이 문서는 **오피스의 구조 · DB 스키마 · API 명세만** 담습니다.
> API 키 · 토큰 · 비밀번호 · 시크릿 · 터널 주소 · 주소/연락처 같은 개인정보는 **한 줄도 넣지 않습니다.**
> 비밀값이 필요한 자리는 `<SECRET>`, `<ENV:이름>` 처럼 이름만 적습니다.
>
> - 대상 저장소: `atssem/pickle-office` (GitHub Pages, 정적)
> - 프론트 버전: **app.js v97 · chat.html v48.7** (기준 코드 `2533e61`) · Worker 버전: **v59** · office-mini 브릿지: **v12**
> - 문서 갱신 시각: **2026-12-28 11:50 KST** (기준 코드 커밋 `2533e61` · Worker v59 · 브릿지 `v12-youtube-subtitle-first`)
> - 동기화: 저장소의 이 파일이 원본입니다. 미니PC 브릿지(office-bridge)가 1시간마다 내려받아 `/home/atssem/gemi_docs/OFFICE_CONTEXT.md` 에 둡니다.
> - 읽는 법(절대경로로만): `read_file("/home/atssem/gemi_docs/OFFICE_CONTEXT.md")` — 파일 이름만 적으면 agy 가 거부합니다.

---

## 1. 전체 아키텍처

```
┌──────────────────────────── 브라우저(사용자·피클들) ────────────────────────────┐
│  index.html + assets/app.js            chat.html (모바일 전용, 인라인 모듈)      │
│  · 탭 화면(맵·대화방·업무보드·캘린더·사용량·기억·맛집·적립금)                    │
│  · Firebase Auth(이메일/비밀번호) 로그인 → 역할 자동 지정                         │
└───────┬───────────────────────────────┬───────────────────────────────┬─────────┘
        │ Firebase SDK (RTDB 실시간)     │ fetch Bearer <ID 토큰>         │ fetch + 피클 키
        ▼                               ▼                               ▼
┌──────────────────────┐   ┌──────────────────────────────┐   ┌────────────────────────┐
│ Firebase RTDB        │   │ Cloudflare Worker            │   │ office-mini 브릿지      │
│ office/* (실시간 DB) │◀──│ pickle-office-proxy v59      │──▶│ agy_bridge.py v12       │
│ Auth: 허용 계정 6개   │   │ · AI 프록시(/api/openai …)    │   │ · 127.0.0.1:8787        │
│ 규칙으로 경로별 쓰기  │   │ · 피클 중계(weneed/minit/muse)│   │ · Ubuntu 24.04.5 + agy  │
└──────────────────────┘   │ · R2 파일 · 사용량 원장(DO)   │   │ · 고정 터널(Cloudflare) │
                           └──────────────┬───────────────┘   └────────────────────────┘
                                          │ R2 / Durable Object
                                          ▼
                           ┌──────────────────────────────┐
                           │ R2 버킷(첨부파일) · USAGE_DO  │
                           └──────────────────────────────┘
```

### 계층별 역할

| 계층 | 위치 | 하는 일 |
| --- | --- | --- |
| 프론트(정적) | GitHub Pages `https://atssem.github.io/pickle-office/` | 로그인, 화면, RTDB 직접 읽기/쓰기, AI 프록시 호출 |
| 실시간 DB | Firebase RTDB (프로젝트 `pickle-shared-office-2d0f0`, 리전 `asia-southeast1`) | `office/*` 전체 상태. 보안 규칙으로 경로별 쓰기 제한 |
| 프록시 | Cloudflare Worker `pickle-office-proxy` (`https://pickle-office-proxy.<계정>.workers.dev`) | AI API 키 보관·호출, 피클 스크립트 중계, R2 파일, 사용량 원장 |
| 파일 | Cloudflare R2 버킷 `pickle-office-files` | 채팅 첨부(사진·PDF·문서) 저장, Worker만 읽고 씀 |
| 원장 | Durable Object `UsageLedger` (`USAGE_DO`, SQLite) | 분당·일·월 호출 수와 예산을 원자적으로 카운트 |
| AI 브릿지 | 집 미니PC `office-mini`(Ubuntu 24.04.5)의 systemd `office-bridge.service` · `/home/atssem/agy_bridge.py` | `agy` CLI를 실행해 `@제미`/`@제미-클로드` 답을 만든다 |
| 터널 | Cloudflare 고정 터널(Zero Trust · `go.py`가 시작) | 브릿지 `127.0.0.1:8787` 을 https 주소로 노출. 주소는 RTDB `/office/config/gemiBridgeUrl` 에 저장 |

### 요청 흐름 예시

1. **사람이 대화방에 글을 쓴다** → 브라우저가 `POST` 없이 RTDB `/office/chat/{pushId}` 에 직접 `set`.
2. **`@제미나이`** → 브라우저 → Worker `POST /api/gemini`(Bearer Firebase ID 토큰) → Google Gemini API → 답을 `/office/chat` 에 저장.
3. **`@GPT`** → Worker `POST /api/openai` → OpenAI API.
4. **`@제미` / `@제미-클로드`** → Worker `POST /api/gemi` → (브릿지 주소 조회) → 브릿지 `POST {bridgeUrl}/ask` (`X-Bridge-Secret`) → `agy` 실행 → 답.
5. **`@위닛`·`@미닛`·`@뮤즈`(피클 스크립트)** → Worker `POST /api/weneed-sync | /api/minit-sync | /api/muse-sync` (`X-Weneed-Key` 등) → Worker가 대신 Firebase 토큰을 발급해 RTDB에 기록.
6. **인스타·스레드 링크(v47.4 → v47.9)** → 다른 팀원 `@` 없이 URL만 보내거나 하단 도크 `링크요약` 버튼으로 팝업을 쓰면 브라우저가 Worker `POST /api/social-summary` → 브릿지 `POST {bridgeUrl}/social-extract`(글·사진·소리·영상) → 영상/사진은 R2 저장 → `gemini-3.8-flash` 한국어 요약 → `/office/chat` 에 `sender:"link"` 로 저장. v47.6부터 영상이 없으면 카드뉴스 사진을 `attachments`(최대 8장)로 저장하고, 요약 모드는 대표 사진 1장을 썸네일로 붙인다. **v47.7**부터 팝업에서 고른 멘션·후속 질문(`followupText`, ≤500자)을 같이 보내면 Worker 가 **정상 요약일 때만** 같은 요청 안에서 카드 → 후속 멘션(`sender:"main"`, `pingpongHop:0`)을 `/office/chat` 에 각 1회 쓰고(응답 `cardPosted`·`followupPosted`), 브라우저는 `cardPosted:true` 면 자기 카드 쓰기를 건너뛴다. 같은 링크의 **정상** 요약 카드가 이미 있으면 브라우저가 Worker 를 부르지 않고 후속 질문만 올린다(정규화 URL 대조, 폴백 카드 제외). **v47.9**부터 링크요약 팝업의 원탭 멘션 칩은 `멘션 없음/@전체/@미닛/@위닛/@뮤즈/@제미/@제미-클로드` 7개다(`chat.html`·`index.html`·`app.js` `LINK_CHIP_MENTIONS`). **v48.6**부터 이 칩들은 복수 선택 토글이다 — 개별 멘션을 누르면 토글(복수 선택·해제), `@전체`는 단독 선택(누르면 나머지 해제, `@전체` 상태에서 개별을 누르면 `@전체`가 풀린다), `멘션 없음`은 전체 해제, 개별을 모두 해제하면 `멘션 없음`이 자동으로 켜진다. 고른 멘션은 칩 표시 순서대로 공백 구분(`@미닛 @위닛`)으로 질문칸 맨 앞과 `followupText` 에 들어가고, Worker `chatMentions`·`/office/chat` 규칙·비서실 `check.sh` 가 다중 멘션을 그대로 처리한다(Worker 변경 없음).
7. **공유 수신(v48.1 · Android 앱 `android-app/`)** → 다른 앱에서 링크를 [공유]해 `모두의 오피스` 앱으로 보내면, 앱이 `ACTION_SEND text/plain` 의 `EXTRA_TEXT` 에서 `https?://\S+` URL 을 뽑아 처음 열 때는 `chat.html?shareUrl=<인코딩>` 로드, 이미 열려 있으면 `window.onOfficeShare(url, text)` 를 `evaluateJavascript` 로 호출한다. `chat.html` 은 받은 링크가 인스타·스레드면 🔗 링크요약 팝업을 열어 URL 을 채우고, 유튜브면 메인 입력창에 `@제미 <URL> 이 영상 핵심 요약해 줘` + 포커스, 기타면 입력창에 URL 만 채운다. 처리 뒤 `history.replaceState` 로 주소창의 `shareUrl` 을 지운다.
8. **첨부 보내기 팝업(v48.4)** → `chat.html` 에서 사진(📷)·파일(📎)·드래그&드롭·클립보드 붙여넣기로 첨부를 고르면 바로 `#attachModal`(`📎 사진 · 파일 보내기`)이 열린다. 미리보기(이미지 썸네일 또는 파일명·용량) + 링크요약과 같은 7개 멘션 칩(`멘션 없음/@전체/@미닛/@위닛/@뮤즈/@제미/@제미-클로드`, `#attachMentionChips`, v48.6부터 링크요약과 같은 복수 선택 토글) + 한 줄 질문칸(`#attachPromptInput`, 메인 입력창에 이미 적은 말이 있으면 초기값으로 가져옴)을 고른 뒤 **[📤 보내기]** 를 누르면 질문칸 글을 `#msgInput` 에 넣고 기존 `sendMessage()` 를 그대로 호출한다 — 이미지 업로드(/api/upload)·`/office/chat` 저장·`dispatchMentionReplies(text, id, attachments)` 가 한 메시지로 처리되고, `[취소]`·바깥 탭·Esc 는 첨부를 지운다.
9. **말풍선 전체 폭 + 아바타 상단 한 줄 배치(v48.5)** → `chat.html` 타임라인 `.msg-row` 를 세로 배치로 바꿔, 아바타(스프라이트·링크요약 30px)를 왼쪽 열에서 빼내 `.msg-meta` 한 줄(아바타·이름·역할 배지·시각·핑퐁 배지)로 말풍선 바로 위에 올렸다. `.timeline` 좌우 여백 10px·`.msg-content`/`.bubble` 폭 100%로 접은 화면(≤390px)·펼친 화면(600~899px) 모두 양쪽에 10px만 남기고 꽉 찬다. 내 메시지(`.msg-row.self`)는 오른쪽 정렬 유지(최대 90%·내용 폭만큼), 승인 카드 `.decision-card` 는 `max-width: 100%` 로 말풍선과 폭을 맞춘다.

---

## 2. 프론트엔드

### 파일

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 뼈대. 로그인 화면 + 탭(🗺️ 맵 · 💬 대화방 · 📋 업무보드 · 📅 캘린더 · 📊 사용량 · 🧠 기억 · 🍽️ 맛집 · 🎁 적립금) + 모달. `assets/app.js?v=NN` 로 모듈 로드 |
| `assets/app.js` | Firebase 연동·화면 로직 전체(ES 모듈, `firebase-*` 10.12.2 CDN import). 프롬프트 상수 포함 |
| `chat.html` | 폴드7 특화 **전용 모바일 챗방**(별도 전체 화면, 인라인 `<script type="module">` 하나). 같은 RTDB를 읽고 같은 Worker를 부른다. 자체 프롬프트 사본을 가진다 |
| `assets/firebase-config.js` | Firebase **웹 설정**(공개되어도 되는 값) + `OFFICE_ROOT = "office"` + `ROLE_BY_UID`(UID→역할 6개) |
| `assets/style.css` | 화이트·민트 16비트 톤(다크 모드 포함) |
| `assets/char-*.png` · `face-*.png` · `chat-idle-*.webp` · `team-7x8-sprites.png` | 7인 캐릭터(정지·대기 애니메이션·8표정 스프라이트 7행×8열) |
| `assets/office-map-*.webp|png` | 오피스 맵(계절판) |
| `assets/office-camp-splash.webp` | 챗방 로그인/연결 확인 카드 일러스트(800×800 WebP, ~115KB) — 원본은 사용자가 보낸 캠핑 픽셀아트(JPG 1600×1600). `chat.html` `.lock-card` 폭(최대 380px)에 꽉 차게 깔린다 |
| `manifest.webmanifest` | PWA(홈 화면 바로가기) |
| `android-app/` | 가벼운 Android WebView 앱(`모두의 오피스`, `com.atssem.pickleoffice.chat`, minSdk 26 · target/compileSdk 35). `chat.html` 을 띄우고 `ACTION_SEND text/plain` 공유 수신(인스타·유튜브 등 링크)을 처리한다. 고정 `android-app/keystore/debug.keystore` 로 서명, `.github/workflows/build-apk.yml`(Gradle 8.9 · JDK 17 · AGP 8.7.3)이 `assembleDebug` 후 `pickle-office-chat-apk` 아티팩트 업로드 |
| `docs/OFFICE_CONTEXT.md` | 이 문서 |

### 캐시 무효화 규칙

GitHub Pages가 파일을 캐시하므로, JS·CSS를 고치면 `index.html`의 `?v=` 숫자를 올린다.
`index.html` → `assets/app.js?v=97`, `assets/style.css?v=69`, `firebase-config.js?v=41`(app.js가 import할 때 붙이는 값).
`chat.html`은 내부 자산에 `?v=47.6`(스프라이트·대기 WebP)·`firebase-config.js?v=41` 을 쓴다. `chat.html` 자체는 쿼리 없이 열리므로 버전은 파일 상단 `<!-- vNN.N ... -->` 주석으로 남긴다.

### 로그인·역할

- Firebase Auth 이메일/비밀번호 로그인만 허용(익명 로그인 꺼짐). 계정 발급은 Firebase 콘솔에서만.
- 로그인한 UID를 `ROLE_BY_UID` 로 역할에 매핑 — **역할은 화면에서 바꾸지 않는다.**
- 역할 6개: `main`(메인 피클 2계정) · `shop`(가게 피클 2계정) · `minit`(이벤트 피클) · `muse`(쇼핑 피클). 실제 UID 값은 `assets/firebase-config.js` 참고.

---

## 3. Firebase RTDB 스키마 (`office/` 아래)

> 모든 시각은 **epoch milliseconds(숫자)**. `push()` 로 만든 키는 Firebase push id.
> `sender`/`author`/`owner` 는 **경로가 정한 값으로 서버(Worker)가 고정**해 사칭을 막는다.

```
office
├─ config
│   ├─ createdAt, note            # 처음 만들 때의 메모
│   └─ gemiBridgeUrl              # (string) @제미 브릿지 주소. Worker가 이 값을 먼저 읽고,
│                                 #   없으면 env.GEMI_BRIDGE_URL → 내장 기본 주소 순으로 쓴다
├─ briefing
│   └─ today                      # { date:"YYYY-MM-DD", title, text | items[], updatedAt, updatedBy }
├─ cashnote                       # 캐시노트 매출 입금 예정
│                                 # { date, label, amount(숫자), formatted, source, updatedAt }
├─ status
│   └─ {pickle}                   # pickle = main | shop | minit | muse …
│                                 # { state:"대기중"|"작업중"|"자리비움", message, at }
├─ tasks
│   └─ {pushId}                   # 업무보드 카드
│                                 # { title(≤200), owner:"main"|"shop"|"minit"|"muse"|"both"|"gemini"|"gpt",
│                                 #   col:"todo"|"doing"|"done"|"failed", note(≤900), at, updatedAt, updatedBy,
│                                 #   doneAt, archived, assignedBy, parentReqId, dedupeKey, idempotencyKey,
│                                 #   resultSummary(≤4000), errorCode, errorReason, retryCount, hopCount,
│                                 #   externalAttempted, retryable }
├─ memos
│   └─ {pushId}                   # 전달사항 { text, author, at, done, doneAt, doneBy }
├─ events
│   └─ {pushId}                   # 캘린더 { date:"YYYY-MM-DD", time:"HH:MM"|"", title,
│                                 #   category:"personal"|"shop"|"reminder", note, at, author }
├─ chat
│   └─ {pushId}                   # 대화방 글 (아래 3-1 참조)
├─ schedules
│   └─ {owner}                    # owner = shop | minit | muse (자기 구역만 쓴다)
│       └─ {id}                   # { title(≤160), owner, target(≤200), cadence(≤60),
│                                 #   nextRunAt, lastRunAt, notifyTo(string|string[]), status:"active"|"paused"|"pending"|"done",
│                                 #   pausedAt, updatedAt, note(≤200) }
├─ entries                       # 공용 이력(응모·퀴즈·샘플·설문·링크) — 아래 3-2
│   └─ {entryId}
├─ places                        # 🍽️ 맛집·카페·술집 지도 (초기 문서의 'restaurants' 자리 — 실제 키는 places)
│   ├─ items/{id}                # { id, name, region, district, category:"맛집"|"카페"|"술집"|"신규업소",
│   │                            #   baseCategory, address, lat, lng, coordApprox, hours, closedDays, parking,
│   │                            #   menu, reelsUrl, naverUrl, imageUrl, postedAt, checkedAt, status, openedAt, order, updatedAt }
│   └─ visits/{id}               # { visited(bool), visitedAt:"YYYY-MM-DD", revisit, note, hidden, updatedAt }
├─ rewards                       # 🎁 적립금 대시보드 (비밀번호·인증정보 없음)
│   ├─ phones/p1|p2              # { label }
│   ├─ sites/{siteId}            # { id, name, url, cashoutMin, referralNote, note,
│   │                            #   p1|p2: { joined, balance, myCode, usedCode, lastChecked:"YYYY-MM-DD" } }
│   ├─ links/{pushId}            # { title, url, addedBy:"main"|"shop"|"minit"|"muse", at, done, note }
│   ├─ reminder                  # { intervalDays(기본 5), lastCheckedAt, nextCheckAt }
│   └─ updatedAt, updatedBy
├─ heartbeat
│   └─ muse                      # { at, boot_id, uptime, pid, cursor }  (뮤즈가 살아 있음을 남기는 노드)
├─ heartbeatLog                  # v43: 뮤즈 끊김·재부팅 이력 (append-only — 덮어쓰기·삭제 불가)
│   └─ muse/{pushId}             # { type:"boot_change"|"gap", gapMs, at, boot_id, previousBootId, previousAt, pid, uptime }
│                                #   · heartbeat 가 boot_id 변경 또는 10분 이상 공백일 때만 1건 추가 (정상 1분 루프는 미기록)
│                                #   · 읽기 허용 6계정 / 쓰기 뮤즈·메인2, `!data.exists()` 라 삭제는 콘솔에서만
├─ cursors
│   └─ muse                      # (읽기 전용 보조) 마지막으로 본 chat id
├─ queues                       # v56: 뮤즈 멘션 큐 (Worker cron 매분 적재 · 규칙 v45)
│   └─ muse/{eventId}            # { eventId, type:"chat"|"task", sourceId, sender, senderName,
│                                #   text(공백 정리·앞 200자), createdAt, status:"pending"|"claimed"|"done"|"failed", attempts }
│                                #   · eventId = 원본 채팅 id 또는 업무 id (멱등 키 — 이미 있으면 안 덮어씀)
│                                #   · Worker cron 이 @뮤즈/@전체 멘션 · owner:"muse" col:"todo" !archived 업무를 적재
├─ monitorStats                  # 위닛 모니터 실행 통계 { total, byDay, byMonitor, lastRun, lastError, aiCalls }
├─ monitorReports
│   └─ {pushId}                  # { monitorId, target, title, summary, stateHash, dedupeKey,
│                                 #   reportedToGpt(bool), reportedBy, reportedAt, errorCode, errorMessage, source, at }
├─ usage                         # (legacy) 수동 사용량 { percent 0~100, note, at, by } — v42.3부터 화면 미사용
└─ gptMemory                     # GPT 장기기억
    ├─ profile                   # { callStyle, approvalPolicy, roles{…} }
    ├─ rules/{ruleId}            # { grade:"S"|"A"|"B", approved, archived, text, source, topic, count, createdAt, updatedAt }
    ├─ lessons/{id}              # { grade:"B", approved:false, text, topic, count, source:"gpt_candidate", archived }
    ├─ examples/{id} · feedback/{id} · summaries/{id}
    └─ meta                      # { schemaVersion, grades{S,A,B}, createdAt, updatedAt }
```

### 3-1. `/office/chat` 메시지 필드

| 필드 | 값 | 설명 |
| --- | --- | --- |
| `sender` | `main` `shop` `minit` `muse` `gemini` `gpt` `gemi` `link` `main_pickle` | 누가 썼는지(역할 키). 화면 이름과 별개. `link` 는 인스타·스레드 자동 요약(v47.4) |
| `senderName` | 문자열 | 화면 표시 이름. 사람 글은 표시 이름, `gemi` 는 `제미` / `제미 (클로드)` |
| `text` | 문자열 ≤2400 | 본문 |
| `source` | `user` \| `pickle` \| `ai` | 사람 / 피클 스크립트 답글 / AI 답변. **AI·피클 글은 삭제 금지**(규칙) |
| `mentions` | 문자열 배열 | 본문에서 뽑은 `@이름` 목록(아는 팀 이름만, 중복 제거, 최대 5) |
| `pingpongHop` | 정수 0~5 | 1차 답글 `1`, 2차 답글 `2`. `@엣셈`·`@제미`·`@제미-클로드` 5회 핑퐁이면 `5` 까지. 없으면 필드 자체를 쓰지 않음 |
| `at` | epoch ms | 작성 시각 |
| `model` | 문자열(선택) | `@제미-클로드` 답변이면 `claude-opus-5-5-high` |
| `roleBadge` | 문자열(선택) | 화면 배지. 클로드 답변이면 `Claude Opus 5.5` |
| `attachments` | 배열(선택) | `[{ id, url, name, mime, size }]` — R2 파일. `mime:"video/mp4"` 면 대화방에 재생기 + `🎬 영상 저장` 버튼 |
| `linkUrl` `linkMode` | 문자열(선택) | `link` 요약 글의 원본 주소·모드(`summary`\|`video`) |
| `attachments` | 배열(선택) | R2 파일 `[{ id, key, url, name, mime, size }]` — Worker `/api/upload` 응답 그대로 |

`sender` 값은 로그인 역할에서 정해지고, `source` 는 한 번 정해지면 바꿀 수 없다(규칙 `.validate`).
AI·피클 글(`source: ai|pickle`, `sender: gpt|gemini|muse`)은 삭제할 수 없다.

### 3-2. `/office/entries` 공용 이력

| 필드 | 값 |
| --- | --- |
| `id` | `^[A-Za-z0-9_:-]{1,80}$` (키와 같은 값) |
| `kind` | `event` \| `quiz` \| `sample` \| `survey` \| `link` |
| `status` | `new` \| `applied` \| `won` \| `lost` \| `expired` \| `skip` |
| `title` | ≤200 |
| `url` / `host` | ≤500 / ≤100 |
| `author` | `shop` \| `minit` \| `muse` (경로가 고정) |
| `note` | ≤300 |
| `tags` | ≤8개, 각 ≤20자 |
| `at` / `updatedAt` | 최초 생성 시각 / 서버가 매번 갱신 |
| `dueAt` / `resultAt` | epoch ms 또는 null |

`.indexOn: ["updatedAt"]` 이 걸려 있어 `since` 이후만 받아 갈 수 있다.

### 보안 규칙 요약 (값 없이)

- 최상위 `.read`: 로그인했고 UID가 허용 계정 6개 중 하나일 때만. 최상위 `.write`: `false`.
- 쓰기는 **경로별**로만 허용(루트 쓰기 없음). `config`·`status`·`tasks`·`chat`·`events`·`memos`·
  `places`·`rewards`·`entries`·`gptMemory`·`heartbeat`·`heartbeatLog`·`queues` 등 노드마다 `.write` 조건이 따로 있다.
- append-only: `/office/heartbeatLog/muse/{logId}` 는 `!data.exists()` 라 **덮어쓰기·삭제 불가**(콘솔에서만 정리).
- 삭제 보호: `assignedBy: "gpt"` 업무는 삭제 불가(보관만), `source`/`assignedBy` 값은 변경 불가.
- 필드 검증: `title` <200, `note` <900, `chat.text` <2400, `state` <20 등 규칙에 상한이 박혀 있다.
- 최신 규칙 원본: `cloudflare-worker/pickle-office-proxy/rules/pickle-office-rules-v45.json`(min 판본 동일, 콘솔 게시 완료 2026-12-23). v45 = v44 + `office/queues` 추가만(읽기 6계정 · `queues/muse/$eventId` 쓰기 muse+메인2 · 필드별 `.validate`).

---

## 4. Cloudflare Worker API 명세 (`pickle-office-proxy` v59)

베이스: `https://pickle-office-proxy.<계정>.workers.dev`
CORS 허용 오리진: `https://atssem.github.io`, `http://localhost:8000`, `http://127.0.0.1:8000` (그 밖은 403 `origin_not_allowed`).
모든 응답 JSON · `Cache-Control: no-store` · 비밀값은 응답에 절대 싣지 않는다.

### 4-1. 엔드포인트

| 메서드 · 경로 | 인증 | 설명 |
| --- | --- | --- |
| `GET /api/health` | 없음 | 배포·설정 확인. `worker`, `version`, `ledger`, `secrets{firebase,gemini,openai}`(true/false만), `weneed`·`minit`·`muse`·`files`·`entries`·`entriesWrite`·`gemi`·`museQueue` 상태, `limits` |
| `GET /api/usage` | Bearer ID 토큰 | 오늘/이번 달 호출 수·토큰·예상 비용·남은 한도·예산 + `storage`(R2 사용량) |
| `POST /api/openai` | Bearer ID 토큰 | `{ model?, messages, … }` 그대로 OpenAI로 전달(장기기억 주입) |
| `POST /api/gemini` | Bearer ID 토큰 | `{ model?, contents|prompt, … }`. Google Search 그라운딩, 429 시 툴 없이 재시도 |
| `POST /api/gemi` | Bearer ID 토큰 | `{ prompt, system?, messages?, attachments?, model? }` → office-mini 브릿지 `/ask` |
| `POST /api/social-summary` | Bearer ID 토큰 | `{ url, mode? }` → 브릿지 `/social-extract` + `gemini-2.5-flash` 요약, 영상·사진은 R2 저장(아래 4-4) |
| `POST /api/upload` | Bearer ID 토큰 또는 피클 키 | multipart 파일 1개 → R2. 15MB·메시지당 5개 상한 |
| `GET /api/files/{key}` | 없음(추측 불가 키) | R2 파일 스트리밍(`<img>` 용) |
| `POST /api/weneed-sync` | `X-Weneed-Key` | 위닛(가게) 전용 액션 7종 |
| `POST /api/minit-sync` | `X-Minit-Key` | 미닛(이벤트) 전용 액션 8종 |
| `POST · GET /api/muse-sync` | `X-Muse-Key` 또는 `?key=` | 뮤즈(쇼핑) 전용 액션 7종 |
| `GET /api/muse-guide` | `X-Muse-Key` 또는 `?key=` | 뮤즈용 한국어 안내서(평문) |
| `GET /api/entries` | Bearer ID 토큰 또는 피클 키 | 공용 이력 읽기 전용. `since`·`limit`(기본 200·최대 500)·`kind`·`status` |

### 4-2. 피클 중계 액션

| 경로 | 액션 |
| --- | --- |
| `/api/weneed-sync` | `health` · `get_state` · `report_monitor` · `update_task` · `post_chat` · `sync_schedules` · `sync_entries` |
| `/api/minit-sync` | 위 7종 + `sync_rewards` |
| `/api/muse-sync` | `health` · `get_state` · `report_monitor` · `update_task` · `post_chat` · `sync_entries` · `heartbeat` |

- 본문은 `{ action, payload }`, 또는 `{ payload|data|body: {…} }` 한 겹 포장도 인정.
- `get_state` 는 최근 채팅 30건(+`since` 주면 그 이후), 업무·상태·메모 요약을 돌려준다.
- `post_chat` 은 `sender`·`senderName`·`source` 를 **경로가 고정**하고, `pingpongHop`(0~5 정수)·`mentions`(아는 이름 최대 5)를 함께 적는다.
- `update_task` 는 자기 `owner` 업무의 정해진 필드만 고친다. `report_monitor` 는 `reportedBy` 고정·`reportedToGpt:false`.
- `sync_schedules` 는 `{schedules: 배열|맵, removeIds?: 배열}` — 한 번에 40건, 삭제 20건.
- `sync_entries` 는 `{entries:[…]}` — 한 번에 100건, **하나라도 검증 실패면 쓰기 0건 + 400**.
- `sync_rewards` 는 허용 사이트·계정·필드(`balance`, `lastChecked`)만 반영.
- `heartbeat` 는 `{boot_id, uptime?, pid?, cursor?}` → `/office/heartbeat/muse`. 응답에 `logWritten`·`logType`·`gapMs` 가 붙고, 재부팅·10분 공백이면 서버가 `/office/heartbeatLog/muse` 에 이력 1건을 남긴다.
- `get_state` 응답에는 최근 끊김·재부팅 이력 20줄을 `museHeartbeatLog`(오래된 것 → 최신, 읽기 막힘 시 `[]`)로 함께 싣는다.

### 4-3. `POST /api/gemi` 상세

요청:

```json
{
  "prompt": "질문 텍스트",
  "system": "시스템 지시문(선택)",
  "messages": [{ "role": "user", "text": "…" }],
  "attachments": [{ "id": "…", "url": "https://…/api/files/…", "name": "a.png", "mime": "image/png", "size": 1234 }],
  "model": "claude-opus-5-5-high"
}
```

- 브릿지 주소: RTDB `/office/config/gemiBridgeUrl` → `env.GEMI_BRIDGE_URL` → 내장 기본값.
- `system` + 최근 대화 + `prompt` 를 **하나의 문자열**로 합쳐 브릿지 `POST {bridgeUrl}/ask` 로 보낸다(`X-Bridge-Secret` 헤더, 값은 Worker Secret).
- `attachments` 는 **이 Worker 가 만든 `/api/files/…` URL만** R2에서 읽는다(다른 호스트 차단). 이미지 4형식(JPEG·PNG·WEBP·GIF)·최대 3장·장당 3MB → base64 `images:[{name,mime,data}]`. 그 밖의 첨부는 프롬프트에 `[첨부 제외: 이름 — 이유]` 한 줄만 남긴다.
- 본문 한도 1MB, 프롬프트 24,000자, 타임아웃 90초.

`model` 허용 목록 **11종**(밖의 문자열은 400 `invalid_model`). Worker v55부터 `model`이 없거나 비었거나 `default`면 Worker가 `gemini-4-neon-high`로 해석해 브릿지 `/ask` JSON에 **명시적으로** `model: "gemini-4-neon-high"`를 싣는다. 다른 허용 모델(`claude-opus-5-5-high` 등)을 넘기면 그대로 전달한다:

```
gemini-4-neon-high      gemini-4-neon-xhigh     gemini-4-neon-medium   gemini-4-neon-low
gemini-4-hydrogen-high
claude-opus-5-5-high    claude-opus-5-5-medium   claude-opus-5-5-low
claude-sonnet-5-5-high  claude-sonnet-5-5-medium claude-sonnet-5-5-low
```

응답: `{ ok, reply, meta: { model, bridge:"fold3-agy-bridge", urlSource, durationMs, chars, attachments? } }`
(`urlSource` 는 주소를 어디서 얻었는지 — `db` | `env` | `default`).

오류: `502 gemi_unreachable`(연결 실패) · `504 gemi_timeout` · `502 gemi_bridge_error`(브릿지가 오류 응답 · `details.bridgeStatus`·`upstream`) · `502 gemi_empty_reply` · `400 invalid_model`(`details.allowed`) · `400 empty_prompt` · `413 payload_too_large` · `401 unauthorized` · `403 forbidden_uid`.

### 4-4. `POST /api/social-summary` 상세 (v47 · v47.7)

요청: `{ "url": "https://www.instagram.com/reel/…", "mode": "summary" | "video", "followupText"?: "…", "senderName"?: "상미니" }` (mode 생략 시 `summary`)

- **v47 후속 멘션**: `followupText` 는 trim 후 **최대 500자**(초과분은 잘림). `mode:"summary"` 이고 **정상 요약**(`meta.fallback !== true`)일 때만, 응답 전에 `/office/chat` 에 ① 요약 카드(`sender:"link"`, `linkMode`, `linkUrl`, `linkFallback:false`) → ② 후속 멘션(`sender:"main"`, `senderName`=보낸 이름 또는 `상미니`, `source:"web"`, `pingpongHop:0`, `mentions`=`chat-meta.js` 규칙)을 **각 1회** POST 한다(호출자 ID 토큰 권한 사용, 타임아웃 12초).
- 응답 추가 필드: `cardPosted`·`cardId`·`followupPosted`·`followupId`, 안 보냈으면 `followupSkippedReason`(`empty` · `fallback` · `mode` · `card_failed` · `rtdb_error`). 카드 쓰기가 실패하면 후속도 보내지 않는다.
- `meta.fallback`: 정상 요약 `false`, 캐시 폴백 `true` — 브라우저가 카드 재사용 여부를 이 값(과 카드의 `linkFallback`)으로 가린다.

- 허용 호스트 **7개**: `instagram.com` `www.instagram.com` `instagr.am` `threads.com` `www.threads.com` `threads.net` `www.threads.net` — **https 전용**, 그 밖은 `400 invalid_url`.
- 브릿지 주소는 `/api/gemi` 와 같은 규칙(DB → env → 기본). 브릿지 호출 타임아웃 **85초**.
- `mode: "video"`(UI 라벨 **미디어 저장**) → Gemini 없이 즉시 답한다.
  - 영상이 있으면 `{ ok, summary: "🎬 영상 추출 완료!", attachments:[영상], attachment:첫 항목 }`.
  - **영상이 없고 사진이 있으면** 사진(최대 8장)을 모두 R2 에 저장해 `attachments` 배열로 주고 `summary: "🖼️ 이미지 N장 추출 완료!"`.
- `mode: "summary"` → 글(캡션) + 사진(최대 8장 `inlineData`) + 소리(mp3, 최대 4MB `inlineData`)를 `gemini-3.8-flash` 에 넣어 **제목 1줄 + 핵심 3~5줄 + 실전 포인트**(마크다운 없이) 생성. 1차 모델이 400·404·타임아웃 등으로 실패하면 `gemini-3.5-flash-lite` 로 **1회만** 재시도하고, 둘 다 실패했을 때만 캡션 폴백을 준다.
  - 영상이 있으면 `attachments:[영상 1개]`, 영상이 없고 사진이 있으면 대표 사진 1장(`…-thumb.jpg`)을 `attachments:[썸네일]` 로 함께 준다.
- 저장 경로: 영상 R2 `{YYYY-MM}/{uuid}-{platform}-{shortcode}.mp4`, 사진 R2 `{YYYY-MM}/{uuid}-{platform}-{shortcode}-{n|thumb}.jpg|png|webp`. 공통 URL은 `files.js` 규칙 `/api/files/…`(base64 는 응답에 싣지 않음).
- 응답 공통 필드: `{ ok, platform, url, mode, caption, images:{received,used,stored}, video:{stored,sizeBytes,tooLarge,sizeMb,reason?}, attachments:[{id,url,name,mime,size}], attachment, extractor:{…} }`.
- 원장: 요약 모드만 **실제로 답한 모델의 단가**(`gemini-3.8-flash` in 0.30/out 2.50 · `gemini-3.5-flash-lite` in 0.075/out 0.30, USD/100만 토큰)로 예약→정산, 실패 시 refund. 원장·Gemini 실패가 응답을 막지 않는다(캡션이 있으면 글만 옮긴 폴백 — `meta.geminiError`·`geminiStatus`·`geminiDetail`·`geminiModel`).
- 오류: `400 invalid_url`·`invalid_mode` · `502 social_unreachable` · `504 social_timeout` · `422 no_video`(영상·사진 모두 없거나 사진 저장 실패) · `502 summary_failed` · `429 rate_limited`/`budget_exceeded`.

### 4-5. 사용량 원장 · 한도

| 항목 | 값 |
| --- | --- |
| 분당 | 20회 |
| 일 | 200회 |
| 월 | 3,000회 |
| 월 예산 | $3.00 (모델별 단가로 추정, 마이크로달러 단위 누적) |
| 기준 시각 | KST(Asia/Seoul) |

한도를 넘으면 외부 AI를 부르기 전에 `429 rate_limited` / `budget_exceeded` 로 막는다.
`/api/gemi` 는 유료 AI 호출이 아니라 원장에 넣지 않는다. `/api/social-summary` 는 요약 모드의 Gemini 호출만 원장에 넣는다.

### 4-6. 오류 형식

```json
{ "ok": false, "error": { "code": "invalid_model", "message": "…", "details": { "allowed": ["…"] } } }
```

대표 코드: `origin_not_allowed` `unauthorized` `forbidden_uid` `token_expired` `rate_limited` `budget_exceeded`
`not_found` `method_not_allowed` `file_too_large` `unsupported_type` `invalid_model` `invalid_entries`

### 4-7. Worker 환경변수(이름만)

`FIREBASE_WEB_API_KEY` `<SECRET>` · `GEMINI_API_KEY` `<SECRET>` · `OPENAI_API_KEY` `<SECRET>`
`WENEED_SYNC_TOKEN` `<SECRET>` · `MINIT_SYNC_TOKEN` `<SECRET>` · `MUSE_SYNC_TOKEN` `<SECRET>`
`WENEED_FIREBASE_PASSWORD` / `MINIT_FIREBASE_PASSWORD` / `MUSE_FIREBASE_PASSWORD` `<SECRET>`
`GEMI_BRIDGE_URL`(터널 주소, DB 값이 우선) · `GEMI_BRIDGE_SECRET` `<SECRET>`
`GEMINI_DEFAULT_MODEL` · `OPENAI_DEFAULT_MODEL` · `RATE_LIMIT_PER_MINUTE` · `RATE_LIMIT_PER_DAY` · `MONTH_CALL_LIMIT` · `MONTH_BUDGET_USD`
바인딩: `OFFICE_FILES`(R2) · `USAGE_DO`(Durable Object)

---

## 5. office-mini 브릿지 (집 미니PC `office-mini` · `/home/atssem/agy_bridge.py` · systemd `office-bridge.service`)

> 최신 패치: **v12-youtube-subtitle-first**(2026-12-28, `/health`의 `social.patch`). `/health`의 `service`·Worker `meta.bridge` 값 `fold3-agy-bridge` 는 내부 식별자라 호환을 위해 그대로 둔다.

| 항목 | 값 |
| --- | --- |
| 실행 | systemd `office-bridge.service`(`ExecStart=/usr/bin/python3 /home/atssem/go.py`, `Restart=always`, `enable-linger`)가 cloudflared + 브릿지를 24시간 돌린다 |
| 수신 | `127.0.0.1:8787` (ThreadingHTTPServer) |
| 인증 | `POST /ask`·`POST /sync-docs`·`POST /social-extract` 에 `X-Bridge-Secret` 헤더 필수(`<SECRET>` — 환경변수 `BRIDGE_SECRET` → `~/.bridge_secret` → 옛 기본값) |
| 실행기 | Ubuntu 24.04.5의 `agy -p <prompt> --output-format json [--model <model>]` |
| 타임아웃 | agy 115초 (Worker는 90초에서 먼저 끊는다) |
| 본문 한도 | 24MB (이미지 3장×3MB base64 여유) |

### 엔드포인트

| 메서드 · 경로 | 응답 |
| --- | --- |
| `GET /health` | `{ ok, service:"fold3-agy-bridge", version:"v4-social", models, modelCount, images, maxImages, maxImageBytes, tmpDir, agy, agyTimeout, docs:{ path, present, bytes, updatedAt }, social:{ endpoint, hosts, modes, maxImages, maxVideoBytes, maxAudioBytes, cookies, tools }, secretConfigured }` |
| `POST /ask` | `{ ok, reply, raw, images, model }` · `{ prompt, images?:[{name,mime,data}], model? }` |
| `POST /sync-docs` | `{ ok, path, bytes, updatedAt, fetched }` — 문서를 지금 새로 받는다 |
| `POST /social-extract` | `{ ok, platform, url, caption, images[], audio?, video?, videoTooLarge, videoSizeMb, notes, errors }` · `{ url, mode:"summary"\|"video" }` |
| `GET /social-health` | `{ ok, social, tools }` — 쿠키·Ubuntu 도구(instaloader·pillow·yt-dlp·ffmpeg) 상태 |

- `model` 이 `ALLOWED_MODELS`(위 11종, Worker와 동일) 밖이면 400 `invalid_model`. Worker v55가 기본값 `gemini-4-neon-high`를 포함해 항상 `model`을 명시 전송하면 브릿지는 `agy --model <model>`로 실행한다(그 전에는 `model` 생략 시 CLI 기본 모델).
- `images` 는 `/home/atssem/gemi_tmp/` 에 잠깐 풀어 프롬프트 끝에 `[첨부 이미지 파일: … — read_file 도구로 직접 열어서 확인하세요]` 를 붙이고, 응답 후 `finally` 에서 지운다(30분 지난 파일도 매 요청 정리).
- **문서 동기화(v3.1)** — 시작할 때와 1시간마다 `OFFICE_CONTEXT.md` 를 내려받아 `/home/atssem/gemi_docs/OFFICE_CONTEXT.md` 에 원자적으로 쓴다. 실패하면 이전 파일을 그대로 둔다. 시작할 때 `settings.json` 의 `permissions.allow` 에 `read_file(/home/atssem/gemi_docs)` 를 없으면 더한다(백업 `.bak`, `deny` 는 건드리지 않음).
- `agy` 가 쓸 수 있는 도구: `read_file` · `search_web` — **`read_url` 은 없다.** 그래서 문서는 로컬 파일로 읽는다.
- **인스타·스레드 추출(v4)** — 요청마다 `/tmp/social_<uuid>` 를 만들고 `finally` 에서 지운다. 스레드는 `facebookexternalhit/1.1` UA 로 og 태그를 읽고(비면 쿠키로 재시도), 인스타는 Ubuntu 도우미가 `instaloader`(쿠키 `/home/atssem/cookies.txt`) → `yt-dlp` → `ffmpeg` · Pillow 로 처리한다. 사진은 긴 변 1280px JPEG, 영상은 18MB 이하면 base64, 넘으면 `videoTooLarge`.
- **막내 조수(로컬 LLM)** — `qwen3.5:2b-q4_K_M`(Ollama `127.0.0.1:11434`, 평시 호출 0)이 매일 04:30 `nightly_digest.sh`로 최근 24시간 로그를 `log_digest.py`(0크레딧 추출식·마스킹)로 압축하고 실제 매칭 에러가 있을 때만 요약한다. 최신 리포트: `/home/atssem/gemi_docs/nightly_digest_latest.txt` (매칭 0건이면 "이상 없음" 한 줄).
- **0크레딧 자동 검증** — `verify.sh`가 `pickle-office-ro` 클론에서 `git pull`·문법·테스트를 돌려 결과를 남긴다. 최신 결과: `/home/atssem/gemi_docs/verify_latest.txt`.

---

## 6. 7인 팀과 대화방 규칙

### 6-1. 팀원

| 이름 | sender | 엔진 | 맡은 일 |
| --- | --- | --- | --- |
| 엣셈 | `main` | 사용자 본인의 메인 피클(오피스 제작·배포·수렴) | 코드·배포·최종 정리, 승인용 요약 |
| 위닛 | `shop` | 가게 서브폰 피클 | 매장·재고·리스크, 정기 감시·루틴(택배 추적 등) |
| 미닛 | `minit` | 이벤트 피클 | 일정·요약·보완, 공모전·체험단·설문·샘플 수집 |
| 뮤즈 | `muse` | 쇼핑 피클 | 아이디어·감각, 쿠팡·제휴몰·웹탐색·트렌드, 지역 맛집 수집 |
| GPT | `gpt` | OpenAI (`gpt-6-luna`) | 총괄 팀장 — 계획·배정·분석, 브라우저 자동화 |
| 제미나이 | `gemini` | Google Gemini (`gemini-4-hydrogen` 1순위 → 3.8-flash → 3.5-flash-lite) | 실시간 검색 그라운딩, 빠른 단답, 상시 백업 |
| 제미 | `gemi` | office-mini Antigravity `agy` (Gemini 4 Neon High) | 깊은 추론·아키텍처·교차 검수, `search_web`/`read_file` |
| 제미 (클로드) | `gemi` + `model:"claude-opus-5-5-high"` | 같은 office-mini 브릿지, Claude Opus 5.5 High | 시니어 검수자 — 약점·빠진 전제·더 나은 대안 |

`@제미-클로드` 는 별도 팀원이 아니라 **같은 `gemi` 경로에 모델만 바꿔 부르는 것**이라, 저장되는 `sender` 는 `gemi` 이고 `senderName`·`roleBadge`·`model` 로 구분한다.

### 6-2. 멘션

- 파서 정규식 순서: `@(전체|엣셈|위닛|미닛|뮤즈|제미나이|제미-클로드|제미|gpt)` — `제미나이`·`제미-클로드` 를 `제미` **보다 앞**에 두어 중복 매칭을 막는다.
- `@gpt` 처럼 소문자로 써도 `GPT` 로 맞춘다. `@전체` 는 모두 호출.
- 아는 이름 목록은 프론트 `parseMentions` 와 Worker `src/chat-meta.js` 가 **같은 순서**로 유지한다.

### 6-3. 핑퐁(`pingpongHop`) 규칙 — 무한 루프 차단

1. 사람 글은 `hop = 0` 에서 시작.
2. AI 답글은 저장할 때 `pingpongHop: hop + 1` (1차 답글 `1`, 2차 답글 `2`).
3. **다른 팀원**(`@GPT`·`@제미나이`·`@위닛`·`@미닛`·`@뮤즈`·`@엣셈`)은 **1차 답글(`hop 0`)에서만** 1명을 `@` 부르고, 그 1명을 `hop: 1` 로 **1회만** 호출한다. `hop >= 1` 답글은 다른 팀원을 다시 부르지 않고, 그런 멘션은 저장하지도 않는다.
4. **예외 — `@제미` · `@제미-클로드` · `@엣셈` 사이 최대 5회 핑퐁(v47.2 → v47.3)**: 두 제미와 엣셈 사이의 검수·설계·보완·수정 토론은 `hop 0~3` 답글에서 짝꿍(`@제미` ↔ `@제미-클로드`)이나 `@엣셈`을 한 번 더 부를 수 있어 `pingpongHop` 이 `1 → 2 → 3 → 4 → 5` 로 최대 5턴까지 왕복한다. v47.3 부터는 `hop >= 1` 답글에서도 `@엣셈` 멘션을 저장해 엣셈이 이어받는다(`@GPT`·`@제미나이`·`@위닛`·`@미닛`·`@뮤즈` 는 그대로 `hop 0` 에서만). `hop 4` 답글은 `pingpongHop: 5`(5번째 턴)이므로 `mentions: []` 로 끝낸다 — DB 검증 상한이 `0~5` 정수라 6 이상은 저장되지 않는다.
5. **세 줄 마무리**: 5회를 다 채우기 전이라도 의견이 같아지거나 더 짚을 게 없으면, 마지막에 답하는 쪽이 `결론 / 이견 / 상민이 정할 것` 세 줄만 남기고 `@` 없이 즉시 끝낸다(프롬프트 `[핑퐁 규칙]` 절).
6. **동시 호출 중복 방지(v47.2)**: 사람이 한 메시지에서 `@제미`와 `@제미-클로드`(또는 `@전체`)를 함께 부르면, 두 제미의 **1차 답글(`hop 0`)에서는 서로를 다시 `@`로 부르지 않는다**(한쪽이 연달아 두 번 답하는 것 방지). 한 명만 불렀을 때는 지금처럼 1차에서 이어 부른다.
7. 자기 자신과 `@전체` 는 멘션 목록에서 뺀다.
8. 판정은 두 벌 모두 같은 함수 `gemiPingpongPlan()` 이 한다(`assets/app.js`·`chat.html`) — 한쪽만 고치면 규칙이 갈라진다.
9. Worker 의 `post_chat`(피클 스크립트 경로)은 별개 규칙이다 — `pingpongHop >= 2` 면 `mentions: []` 로 강제한다. 위 4~6번은 브라우저가 RTDB 에 직접 쓰는 `@제미` 답글에만 적용된다.

### 6-4. 건설적 토론 규칙

- 새 아이디어·보완·수정·검토 안건에는 **맞장구 금지** — 자기 관점에서 핵심 리스크·보완점·대안 중 **1가지**만 짧게.
- 의견 교환은 **최대 1~2회 왕복**. 최종 정리와 승인용 요약은 엣셈(`main`)이 맡는다.
- 출력은 한국어 반말 2~5문장, 마크다운 기호 금지(채팅창에 그대로 보임).
- 단순 잡담·안내는 이 규칙에서 제외.

### 6-4-1. 가독성 규칙 (v47.8)

- AI 답변은 **한 문단 2줄 이내**, 항목(`-` · `•` · `1.`)이나 포인트가 바뀔 때마다 **빈 줄(줄바꿈 2번)**.
- 프롬프트 5곳(`GEMINI_SYSTEM_PROMPT` · `GEMI_SYSTEM_PROMPT` · `GEMI_CLAUDE_SYSTEM_PROMPT` · `GPT_PLAN_SYSTEM` · `GPT_REPORT_SYSTEM`)이 `chat.html` · `assets/app.js` 양쪽에 같은 문구로 들어 있다.
- 화면 쪽 안전망 `formatReadableText()`(두 파일 동일 로직): ① URL 을 플레이스홀더로 보호 → ② 120자 이상 긴 줄의 문장 중간 항목 기호(`①`~`⑤` `•` `■` `▪`) 앞에 `\n` → ③ 그래도 150자 이상 한 줄은 `. ? !` + 공백 기준 **2문장마다 `\n\n`**(`v47.8`·`4.5` 같은 소수점은 제외) → ④ 이스케이프 뒤 `**텍스트**` → `<strong>`.
- 줄간격: `chat.html .bubble` `line-height 1.65` · `padding 11px 14px`, `assets/style.css .chat-text` `line-height 1.65`.
- 회귀 테스트: `node tools/test-readability.mjs` (배포 파일에서 함수를 직접 떠서 39건 검사).

### 6-5. 오피스 현황 문맥

AI에게 보낼 때 `[지금 오피스 현황]`(업무 보드·다가오는 일정·팀 상태·전달사항·이력 요약)과 `[최근 대화]`(최근 20줄)를 함께 싣는다. 현황에 없는 내용은 지어내지 않는다.

---

## 7. 라이브 URL

| 대상 | URL |
| --- | --- |
| 오피스 메인 | `https://atssem.github.io/pickle-office/` |
| 모바일 챗방 | `https://atssem.github.io/pickle-office/chat.html` |
| 프론트 스크립트 | `https://atssem.github.io/pickle-office/assets/app.js` |
| **이 문서** | `https://atssem.github.io/pickle-office/docs/OFFICE_CONTEXT.md` |
| Worker 상태 | `https://pickle-office-proxy.<계정>.workers.dev/api/health` |
| 저장소 | `https://github.com/atssem/pickle-office` |
| Worker 소스 | `cloudflare-worker/pickle-office-proxy/src/` (index · gemi · social · weneed · minit · muse · entries · entries-write · chat-meta · files · ledger · memory) |

이 문서보다 코드가 우선한다. 구조가 바뀌면 이 파일과 `README.md` 를 같이 고친다.

---

## 8. 고칠 때 주의

1. **비밀값 금지** — 이 저장소는 공개된다. API 키·비밀번호·시크릿·터널 주소·개인정보를 커밋하지 않는다. Worker 비밀은 `wrangler secret put` 으로만.
2. **캐시 번호** — `app.js`·`style.css` 를 고치면 `index.html` 의 `?v=` 를 올린다. 안 올리면 GitHub Pages가 10분쯤 이전 파일을 준다.
3. **두 벌의 채팅 로직** — `assets/app.js` 와 `chat.html` 은 같은 규칙(멘션 순서·핑퐁·프롬프트)을 각자 갖고 있다. 한쪽만 고치면 규칙이 갈라진다.
4. **경로 고정값** — `sender`·`author`·`owner` 는 Worker가 경로별로 고정한다. 클라이언트가 보낸 값을 믿지 않는다.
5. **검증 후 쓰기** — `sync_entries` 처럼 여러 건을 쓰는 경로는 전부 검증을 통과한 뒤에만 쓴다(부분 저장 금지).
6. **문서 갱신** — 이 파일을 고치면 폰은 다음 정시(최대 1시간 뒤)에 새 판을 받는다. 바로 반영하려면 브릿지 `POST /sync-docs`(`X-Bridge-Secret`)를 부르거나 브릿지를 재시작한다.

---

## 9. 최근 변경 요약

| 버전 | 내용 |
| --- | --- |
| 문구 정정 · 2026-12-28 | 🏷️ **폴드3 → office-mini 문구·경로 정정 + 최신 버전 메모** — `assets/app.js`·`chat.html` 의 `@제미`·`@제미-클로드` 시스템 프롬프트와 안내·오류 문구에서 옛 `폴드3`·`Termux`·`/root/gemi_tmp`·`/root/gemi_docs` 표기를 집 미니PC(`office-mini`) 기준(`/home/atssem/gemi_docs/OFFICE_CONTEXT.md` · `/home/atssem/gemi_tmp`)으로 정정했다. `index.html` `assets/app.js?v=96` → **`v=97`**. 내부 식별자 `fold3-agy-bridge`(서비스명·`meta.bridge`)와 과거 이력 주석은 유지. 문서 버전 메모를 `app.js` v97 · `chat.html` v48.7(코드 `2533e61`) · Worker v59 · 브릿지 `v12-youtube-subtitle-first` 로 보정 |
| v48.6 | 🔘 **챗방 멘션 칩 복수 선택** — `chat.html` 의 🔗 링크요약 팝업(`#linkMentionChips`)과 📎 사진·파일 보내기 팝업(`#attachMentionChips`), `index.html`+`assets/app.js` 링크요약 팝업의 멘션 칩을 단일 선택 → **복수 선택 토글**로 바꿨다. 공용 `createMentionChipGroup(containerId, inputId)` 하나를 양쪽이 쓰며, 개별 멘션 클릭 = 토글(복수 선택·해제), `@전체` = 단독 선택(누르면 나머지 해제·`@전체` 상태에서 개별 클릭 시 `@전체` 해제), `멘션 없음` = 전체 해제, 개별을 모두 해제해 빈 집합이 되면 `멘션 없음` 자동 활성. 선택 멘션은 칩 표시 순서대로 공백 구분(`@미닛 @위닛`)으로 질문칸 맨 앞에 들어가며, 링크요약 `followupText` 와 첨부 메시지 본문·`mentions` 배열(`['미닛','위닛']`)에 그대로 실린다. 입력칸을 직접 고쳐도 맨 앞 멘션 묶음을 읽어 칩이 따라간다. Worker·Firebase 규칙·미니PC 서버는 변경 없음 — Worker `chatMentions` 가 `@미닛 @위닛` 을 `["미닛","위닛"]` 로 파싱하고 비서실 `check.sh` 도 부분 문자열(`@미닛`/`@위닛`)로 각각 깨운다. `app.js?v=94` → **`v=95`**, `chat.html`·`index.html`·`assets/app.js`·`docs/OFFICE_CONTEXT.md` 변경 |
| Worker v56 · 규칙 v45 | 📥 **뮤즈 멘션 큐 적재 1단계 + 중복 제거(MuseKnock 2단계 전 실측)** — Worker `scheduled` cron(`* * * * *`)이 최근 채팅(`orderBy="$key"&limitToLast=30`)에서 `@뮤즈`/`@전체`, 5분에 한 번 최근 업무(`limitToLast=50`)에서 `owner:"muse"`·`col:"todo"`·`!archived` 를 찾아 `/office/queues/muse/{eventId}` 에 멱등 적재한다(이미 있으면 안 덮어씀 · `status:"pending"` · `attempts:0` · `text` 앞 200자 · 토큰/개인정보 없음). 실패는 전부 로그로 격리. `MUSE_QUEUE_SINCE_AT` 이전 이력은 제외. `/api/health.museQueue` 추가. 규칙 v45 = v44 + `office/queues` 노드만 추가. 웨이크(MuseKnock)는 2단계 |
| Worker v55 | ⚡ **`@제미` 기본 모델 `gemini-4-neon-high` 명시 고정** — Worker `POST /api/gemi` 가 `model` 미지정·빈 값·`"default"` 일 때 `gemini-4-neon-high` 로 해석해 브릿지 `/ask` JSON 에 `model` 을 명시 전송한다(그 전에는 키를 빼서 `agy` CLI 자체 기본 모델로 돌았다). `@제미-클로드`(`claude-opus-5-5-high`)·`@제미나이`(`gemini-4-hydrogen`)·프론트 변경 없음 |
| v48.5 | 💬 **챗방 말풍선 전체 폭 확장 + 아바타·이름 상단 한 줄 배치** — `chat.html` `.timeline` 좌우 여백 12px → **10px**, `.msg-row`·`.msg-content`·`.bubble` 폭 **100%**(기존 `.msg-row` `max-width: 90%`·아바타 왼쪽 열 제거)로 말풍선이 양쪽에 10px만 남기고 꽉 찬다. 캐릭터 아바타(36px → **30px**)는 이름·역할 배지·시각과 같은 `.msg-meta` 한 줄(`.msg-avatar`)로 올려 말풍선 바로 위에 붙는다. 내 메시지(`.msg-row.self`)는 오른쪽 정렬 유지(최대 90%·내용 폭만큼), 승인 카드 `.decision-card` `max-width` 96% → 100%. `chat.html`·`docs/OFFICE_CONTEXT.md` 만 변경(Worker·app.js·index.html 무변경) |
| v48.4 | 📎 **챗방 사진·파일 보내기 팝업 + 링크요약 `[object PointerEvent]` 수정** — `chat.html` 에서 사진·파일을 고르면(선택·드래그&드롭·클립보드 붙여넣기) `📎 사진 · 파일 보내기` 팝업(`#attachModal`, 링크요약 팝업과 같은 `.link-modal`/`.link-chip` 스타일)이 바로 열린다. 이미지 썸네일 또는 파일명·용량 미리보기, 멘션 칩 7개(`멘션 없음/@전체/@미닛/@위닛/@뮤즈/@제미/@제미-클로드`), 한 줄 질문칸(`같이 물어볼 말 (선택)`, 메인 입력창에 적어 둔 말을 초기값으로), `취소`/`📤 보내기`. 보내면 기존 `sendMessage()` 경로로 첨부+멘션+질문이 한 메시지로 올라가고 `dispatchMentionReplies(…, attachments)` 로 `@제미`·`@제미-클로드`·`@제미나이` 등에 첨부가 함께 간다. 🔗 링크요약 버튼 `addEventListener("click", openLinkModal)` 이 `PointerEvent` 를 URL 칸에 넣어 `[object PointerEvent]` 가 찍히던 버그를 `() => openLinkModal("")` + `typeof prefill === "string"` 가드로 고쳤다. `chat.html`·`docs/OFFICE_CONTEXT.md` 만 변경(Worker·app.js·index.html 무변경) |
| v48.3 | 🖼️ **챗방 로그인 카드에 캠핑 일러스트** — 사용자 제공 픽셀아트(1600×1600 JPG)를 `assets/office-camp-splash.webp`(800×800 · 115KB)로 변환해 `chat.html` `.lock-card`(최대 380px, 전체화면 아님)에 배치. `#lockCard[data-mode]` 두 모드: **checking**(자동 로그인 확인 중)엔 정사각 일러스트 + 점멸 점 `연결 확인 중…` 한 줄만(파란 말풍선 아이콘 `.lock-logo`·긴 안내 `.lock-hint` 제거), **login**(로그아웃)엔 높이 148px 캐릭터 배너 + 기존 로그인 폼·힌트. `showLock()` 이 `setLockMode("login")` 호출. `chat.html`·`docs/OFFICE_CONTEXT.md` 만 변경(Worker·app.js·index.html 무변경) |
| v48.2 | 🔠 **챗방 대화 글씨 확대 + 필터 칩줄 제거** — `chat.html` 말풍선 `.bubble` font-size 13.5px → **15.5px**·여백 10px 13px → 11px 14px(줄간격 1.65 유지), 입력창 `.msg-textarea` 13.5px → **15px**, 이름·시각 `.msg-meta` 11px → **12px**. 상단 카테고리 필터 칩줄(`.filter-strip`·`.filter-chip`·`setFilter()`·`msgCategory()`·`state.filter`) 삭제로 세로 공간 확보 — 대화방은 항상 전체 대화 표시. `chat.html` 만 변경(Worker·app.js·index.html 무변경) |
| v48.1 | 📱 **공유 수신 + Android WebView APK** — `chat.html` 에 `shareUrl` 쿼리·`window.onOfficeShare(url, text)` 추가(인스타·스레드 → 🔗 링크요약 팝업 채움, 유튜브 → `@제미 <URL> 이 영상 핵심 요약해 줘` + 포커스, 기타 → 입력창 URL, 처리 후 `replaceState`). `android-app/` 신규(앱 이름 `모두의 오피스`, 패키지 `com.atssem.pickleoffice.chat`, minSdk 26 · target/compileSdk 35, singleTask, `; wv` 제거 UA·쿠키·파일 선택·외부 링크 브라우저 열기). `.github/workflows/build-apk.yml`(JDK 17 · Gradle 8.9 · AGP 8.7.3)로 APK 빌드. `chat.html` 만 변경(Worker·app.js·index.html 무변경) |
| v48.0 | ↔️ 챗방 왼쪽 캐릭터창 접기/펼치기 — 넓은 화면(≥600px)에서 `◀ 접기` 로 폭 **64px 세로 레일**(▶ 펼치기 + 7인 아바타 1열, 아이콘 클릭 = `@멘션`)로 접히고 채팅창이 가로 전체로 넓어진다. 상태는 `localStorage.pickleChatSidebarCollapsed` 로 유지, 모바일(≤599px)은 기존 가로 스트립 그대로. `chat.html` 만 변경(Worker·app.js 무변경) |
| v47.9 | 🔗 링크요약 원탭 멘션 칩에 `@뮤즈` 추가(`멘션 없음/@전체/@미닛/@위닛/@뮤즈/@제미/@제미-클로드`), 칩을 두 줄 고정 배치(`.link-chip-row` 5+2), `chat.html`·`index.html`·`app.js` `LINK_CHIP_MENTIONS`, `app.js?v=94`·`style.css?v=69` |
| v47.8 · Worker v48 | 메시지 가독성 — 말풍선 줄간격 1.65·여백 10px 13px, `chat-text` 1.65, `formatReadableText()`(URL 보호 → 항목 기호 줄 분리 → 150자 이상 2문장 빈 줄), `**굵게**` → `<strong>`, AI 5개 프롬프트에 가독성 규칙, `app.js?v=93`·`style.css?v=68`, `tools/test-readability.mjs` |
| Worker v46 | 링크요약 요약 모델 `gemini-2.5-flash`(미지원) → **`gemini-3.8-flash`** + 2차 폴백 `gemini-3.5-flash-lite` 1회 재시도, 모델별 단가, 폴백 `meta` 에 `geminiStatus`·`geminiDetail` 추가 |
| Worker v45 · 브릿지 v4 · v47.6 | 미디어(영상·사진) 저장 — 영상이 없으면 카드뉴스 사진 최대 8장을 R2 에 저장(`🖼️ 이미지 N장 추출 완료!`), 요약 모드는 대표 사진 1장 썸네일 첨부. 웹앱은 `링크요약` 버튼을 chat.html 하단 도크 5칸으로 옮기고 커스텀 SVG 아이콘(버튼·팝업·link 아바타)·`[📥 미디어 저장]` 라벨, `attachments` 배열 저장 |
| v47.6 | 링크요약 버튼을 chat.html 하단 도크 5칸(음성·사진·파일·todo·링크요약)으로 이동, 커스텀 SVG 아이콘(민트→보라 칩 + 체인)을 버튼·팝업 제목·`link` 말풍선 아바타에 적용, `[📥 미디어 저장]` 라벨, 응답 `attachments` 배열(사진 최대 8장) 저장 — Worker v45 |
| v47.5 | 🔗 링크요약 전용 버튼 + 입력 팝업 — @요약·@저장 칩 통합, `[🎬 영상 저장]`·`[📝 요약하기]` 선택 |
| Worker v44 · 브릿지 v4 · v47.4 | 인스타·스레드 링크 자동 요약·영상 저장 — `/api/social-summary`(허용 7호스트·`mode` summary/video·영상 R2·`gemini-2.5-flash`), 브릿지 `/social-extract`(og·instaloader·yt-dlp·ffmpeg·Pillow), 대화방 `sender:"link"` + 🎬 영상 저장 버튼 |
| Worker v43 | 뮤즈 끊김·재부팅 이력 `/office/heartbeatLog/muse` 누적(append-only, 정상 1분 루프 미기록) · `get_state.museHeartbeatLog` 최근 20줄 · RTDB 규칙 v44 |
| v47.3 | `hop >= 1` 답글에서도 `@엣셈` 멘션 유지(`gemiPingpongPlan`) — `@엣셈` ↔ `@제미`·`@제미-클로드` 최대 5회 핑퐁, 두 프롬프트 `[핑퐁 규칙]` 보강, `app.js?v=85` |
| v47.2 | `@제미` ↔ `@제미-클로드` 전용 최대 5회 핑퐁(`gemiPingpongPlan`)·세 줄 마무리·동시 호출 중복 방지, `app.js?v=84` |
| v47.1 | 이 문서(`docs/OFFICE_CONTEXT.md`) 추가, `@제미`·`@제미-클로드` 프롬프트에 구조 문서 안내(`read_file /root/gemi_docs/OFFICE_CONTEXT.md`) |
| v47.0 | 7인 캐릭터 테두리 제거·정사각 재크롭, 대기 WebP·스프라이트 재배포 |
| v46.1 | `@제미-클로드`(Claude Opus 5.5) 이원화 — 같은 브릿지에 `model` 만 바꿔 호출, Worker v42 `model` 화이트리스트 11종 |
| v46.0 | 7인 대기 WebP 애니메이션 + 3배 젤리 모션 |
| v45.7 | `@제미` 가 채팅 사진을 직접 봄(`/api/gemi` 이미지 첨부, Worker v41) |
| v45.2 | 모바일 전용 `chat.html` + PWA |
| v45.0 | `@제미` 합류(폴드3 Antigravity 브릿지, Worker v39) |
| v44.9 | 1회 자동 @멘션 핑퐁 — 1차에서 1명만, 2차는 멘션 없이 종료 |
| v44.8 | 건설적 토론 규칙 — 맞장구 금지·1~2회 왕복 |
| v44.6 | 공용 이력 카드(`/office/entries`) |
