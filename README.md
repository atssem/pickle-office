# 모두의 오피스 (Shared Office)

메인 피클과 가게 피클이 함께 쓰는 실시간 작업실입니다.
정적 페이지(GitHub Pages) + **Firebase Realtime Database**로 서버 없이 동작하며, 두 기기에서 바꾼 내용이 즉시 서로에게 반영됩니다.

- 페이지: <https://atssem.github.io/pickle-office/>
- 로그인: **이메일/비밀번호 계정만** 들어올 수 있습니다. 계정은 Firebase 콘솔 → Authentication → 사용자에서 발급·관리합니다(저장소에 비밀번호를 적지 않습니다).
  - `main@pickle.office` → 메인 피클
  - 메인 피클 개인 계정 1개 더(2026-12-09 추가, UID `WmlllhQz4JfsSNvpYMkK4nHZgz23`) → 메인 피클
  - `shop@pickle.office` → 가게 피클(위닛)
  - `weneed@pickle.office` → 가게 피클(위닛) (2026-12-09 추가, UID `djf8sRKVALPd06jH42USrcRknoo2`)
  - `minit@pickle.office` → 이벤트 피클(미닛) (2026-12-10 추가, UID `LbRdyhQeYsTtuL1CDGvWdKhgTWk1`)
  - `muse@pickle.office` → 쇼핑 피클(뮤즈) (2026-12-10 추가, UID `EBPClefJTSZJ56E8PTDssOLz13U2`)
- 역할은 로그인한 계정으로 자동 지정됩니다. 화면 설정에서 바꾸지 않습니다.

## 기능

| 탭 | 내용 |
| --- | --- |
| 🗺️ 맵 | **오늘의 아침 브리핑(접기/펼치기)**, **6인 오픈 오피스 맵**(🎄 크리스마스 에디션 · 움직이는 캐릭터·랜덤 잡담 말풍선·자리 클릭 이동·캐릭터 탭), **팀 현황판(GPT · 제미나이 · 엣셈 · 미닛 · 뮤즈 · 위닛 6인 1줄 · 얼굴 아바타)** |
| 💬 대화방 | 실시간 `활동·대화` 채팅. 들어가면 항상 맨 아래(최신) 메시지로 스크롤. 멤버 필터(책상·방 클릭으로 진입), 빠른 멘션 칩, Enter 전송 / Shift+Enter 줄바꿈. **📎 파일 첨부(사진·PDF·문서)** |
| 📋 업무보드 | 대기 · 진행 중 · 완료 · 실패 4단 칸반 + 보관함. 담당(엣셈 / 위닛 / 미닛 / 뮤즈 / 공동) 지정, 단계 이동, 보관, 삭제(GPT 배정 업무는 보관만). 아래에 **전달사항**(서로에게 남기는 메모 피드) |
| 📅 캘린더 | 두 피클이 함께 보는 **월간 일정**, 날짜별 일정 추가·삭제, **다가오는 일정** |
| 📊 사용량 | **매일 새벽 4시 초기화 카운트다운**, **📦 첨부파일 저장공간(Cloudflare R2 · 사용 용량/무료 10GB·파일 수·이미지/문서 분류)**, **AI 사용량(프록시)**, **위닛 독립 모니터링**, **📅 정기 감시·루틴 현황(읽기 전용, v43.7)** |
| 🧠 기억 | GPT 장기기억(`/office/gptMemory`) — S 확정 지침 · A 승인 개선 · B 학습 후보, 충돌 경고와 승격·보관 버튼, **충돌 시 답변·업무 배정 차단 게이트(v38)** |
| 🎁 적립금 | 설문 패널 적립금(`/office/rewards`) — **1번 폰(본인) / 2번 폰(가족) 분리**, 사이트별 가입 체크·적립금 입력·**내 추천인 코드 원클릭 복사**·환급 기준 달성률, **새 설문·혜택 링크**(미닛과 양방향), 5일 확인 리마인더 |
| 연동 안내 | 설정(⚙) → `🔗 연동 안내`에서 엽니다. 데이터베이스 주소, 데이터 구조, JS/REST 예시 (복사 버튼 포함) |

### v43.7 · 📅 정기 감시·루틴 현황 (읽기 전용 상태판) (2026-12-12)

각 피클이 자기 구역에 적어 둔 정기 감시·루틴을 한 화면에서 보는 1단계(읽기 전용)입니다. 화면은 `📊 사용량` 탭의 위닛 모니터 카드 아래에 있습니다.

- **데이터**: `/office/schedules/{owner}/{id}` — `owner` 는 `main`(엣셈) · `shop`(위닛) · `minit`(미닛) · `muse`(뮤즈). 필드는 `title` · `owner` · `target` · `cadence` · `nextRunAt` · `notifyTo`(문자열 또는 배열) · `status`(`active` 실행 중 / `paused` 일시중지 / `pending` 보류 / `done` 완료) · `lastRunAt` · `pausedAt` · `updatedAt` · `note`.
- **실시간 구독**: `/office/schedules` 전체 + `/office/heartbeat/muse`. 뮤즈는 하트비트를 **`2분` 주기 한 줄(자동)**로 세로 붙이고 `boot_id` · 가동 시간 · `pid` 를 함께 보여 줍니다. 하트비트가 **10분 넘게 끊기면 일시중지(공백)**로 표시합니다.
- **요약 칩 · 담당 필터**: `전체 · 실행 중 · 일시중지 · 보류 · 완료` 개수 칩 + `전체 / 엣셈 / 위닛 / 미닛 / 뮤즈` 필터(선택 상태는 화면 안에서만 기억).
- **경고·신선도 배지**: `status === "paused"` 이고 `pausedAt` 이후에 `lastRunAt` 이 더 새로우면 **⚠️ 미중지**, `status === "active"` 인데 `updatedAt` 이 24시간 넘게 지났으면 **⏳ 정보 오래됨**.
- **`officeContextText()`**: `[정기 감시·루틴 · 읽기 전용]` 요약을 10줄 이내로 넣어, 보드 카드가 없는 위닛·미닛·뮤즈의 루틴까지 GPT·제미나이가 빠짐없이 보게 했습니다.
- **쓰기 규칙(규칙 v40)**: 읽기는 오피스 6계정, 쓰기는 **자기 구역만**(main 두 계정 / shop 두 계정 / minit / muse). 값 검증(제목 1~160자·상태 4종·`owner` 일치·`updatedAt` 숫자 등)을 필드별로 걸었습니다.
- **초기 탑재**: 엣셈 5건(평일 06:05 아침 브리핑 · 10:30/19:30 설문 본 응답 · 평일 05:00 캐시노트 갱신 · 5분 오피스 감시 · 일시중지된 달천 2시간 감시) + 미닛 6건(알리 코인 07:00 · 설문 3곳 출석 09:15 · 공공기관 퀴즈 월·목 10:00 · 경품 13:00 · 화장품 샘플 14:00 · 당첨 확인 20:00).
- 버전 표기 `v43.7`, 캐시 무효화 `app.js?v=60` · `style.css?v=52` / `XMAS_VER = "43.7"`.

### v43.6 · 💬 GPT·제미나이 정상 진행 중 주황 점선 알림 제거 (2026-12-12)

- **`askGemini`의 `showChatNotice(\`제미나이에게 묻는 중이에요… (모델 …)\`)`, `askGpt`의 `showChatNotice("GPT 팀장이 요청을 분석해 업무를 나누는 중이에요…")`를 뺐습니다.** 두 AI가 정상적으로 답을 만드는 동안에는 채팅창 위 주황 점선 박스가 뜨지 않고, 답이 도착하면 그대로 조용히 올라갑니다.
- **오류·경고 알림은 그대로입니다**: `showGeminiFailure`·`showGptFailure`, 로그인 필요 안내(`!state.authOk`), 첨부 업로드 실패, 중복 배정 차단 알림, `showConflictGateNotice`(기억 충돌 게이트).
- 버전 표기 `v43.6`, 캐시 무효화 `app.js?v=58` → **`app.js?v=59`**(style.css 변경 없음).

### v43.5 · 🔍 제미나이 1순위 `gemini-4-hydrogen` 업그레이드 (2026-12-12)

- **`GEMINI_MODELS = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"]`.** 1순위를 hydrogen으로 올리고, 예비는 3.8-flash → 3.5-flash-lite 순서로 남겼습니다. `geminiModelOrder()`는 예전처럼 1순위를 고정하고, 지난번 성공 모델(`localStorage`)은 앞에서 이미 시도한 모델일 때만 뒤에 예비로 붙입니다.
- **`maxOutputTokens` 1000 → 4000 (조사는 900 → 4000).** hydrogen은 내부 추론(thinking) 토큰이 `maxOutputTokens`에 포함돼서 1000으로 두면 응답이 빈 채로 돌아옵니다. 실측에서 `totalTokenCount` 3,973 중 실제 답은 388토큰이었습니다.
- **타임아웃 25초/30초 → 45초.** `callProxyGemini` 기본값, `askGemini` 호출, `runGeminiResearch` 호출 전부 45,000ms로 맞췄습니다(응답이 15~25초대).
- **프록시(`pickle-office-proxy` v34)**: `PRICING`에 `gemini-4-hydrogen`(입력 $1.50 · 출력 $7.50 / 100만 토큰) 추가, `GEMINI_FALLBACK_MODELS`를 `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite`로 갱신. 프록시 기본 모델(`GEMINI_DEFAULT_MODEL`)은 다른 피클 스크립트의 조용한 과금을 막으려고 3.8-flash로 두었습니다.
- 라이브 확인: `/api/health` `version: "v34"`, `/api/gemini`에 `gemini-4-hydrogen` + `maxOutputTokens: 4000` + 실시간 검색으로 **HTTP 200 · 24.1초 · 한국어 답 245자**(날씨·뉴스, `search.used: true`, `priceAssumed: false`). 운영 대화방에는 테스트 메시지를 올리지 않았습니다.
- 버전 표기 `v43.5`, 캐시 무효화 `app.js?v=58`(style.css 변경 없음) / `XMAS_VER = "43.5"`.

### v43.4 · 🤖 GPT 팀장 gpt-6-luna + 팀장 말투 업그레이드 (2026-12-12)

- **`GPT_MODEL` `gpt-4o-mini` → `gpt-6-luna`.** 프록시(`pickle-office-proxy` **v33**)도 `PRICING`에 `gpt-6-luna`(입력 $0.10 · 출력 $0.50 / 100만 토큰)를 넣고 기본 모델을 luna로 바꿔, 모델을 지정하지 않는 호출도 luna로 나갑니다.
- **파라미터 호환**: `gpt-6-luna`는 `max_tokens`·`temperature`(기본값 1 이외)를 보내면 400이 나서, `callProxyOpenAI` 3곳(계획·취합 보고·모니터 취합)의 `max_tokens`를 **`max_completion_tokens`**(2000 · 600 · 500)로 바꾸고 `temperature`(0.5 · 0.3 · 0.2)를 뺐습니다. 프록시 예산 예약 계산도 `max_completion_tokens`를 읽도록 맞췄습니다. 계획 호출은 luna가 내부 추론 토큰을 쓰는 탓에 1000에서 잘려 빈 응답(`finish_reason: length`)이 나오는 경우가 있어 **2000**으로 올렸습니다.
- **팀장 말투·판단 프롬프트(`GPT_PLAN_SYSTEM`)** — 2026-12-12에 승인받은 테스트 문구를 그대로 기반으로 교체했습니다. 보고서 낭독체·AI 상투어("결론부터 말할게"·"업무를 이렇게 나눠 두었어요"·"~해 주세요"·"고민해 볼 만해") 금지, 오래 손발 맞춘 실무 팀장처럼 핵심·근거를 짚고 "내 생각엔 이쪽이 나아" 식으로 판단을 분명히 말하는 **2~4문장 반말**, **제품명·용량처럼 결과를 좌우하는 값이 없으면 카드부터 만들지 말고 먼저 묻기(tasks: [] )**를 넣었습니다. 역할 배분은 2026-12-11 기준으로 갱신 — 엣셈(오피스 개발·직접 조회·설문 본 응답·승인된 실행) / 위닛(정기 감시·택배 2시간 추적·매장 운영) / 미닛(경품·공공기관 퀴즈·무료 샘플·설문 출석/간단 퀴즈) / 뮤즈(쿠팡·제휴몰 가격비교·특가·트렌드) / 제미나이(일반 검색·뉴스·날씨·위치·시세).
- **기존 안전 규칙은 전부 유지**했습니다: `approvalRequired`·`external`은 이번 메시지의 직접 실행 지시일 때만, 질문·불만·이전 예매 건 재소환 금지, `@전체` 논의는 `tasks: []`, `[직전 대화 맥락]` 이어받기, 보드의 기존·보류 카드 재실행 금지, 없는 사실 금지.
- **`GPT_REPORT_SYSTEM`** 도 체크리스트 낭독 대신 팀장이 보고하듯 자연스러운 반말로 다듬었습니다(결론 2~3문장 먼저, 6~12줄, 마크다운 금지). 실패 0건이면 "실패한 업무:" 줄, 외부 실행이 없으면 "외부 업무:" 줄을 쓰지 않는 규칙은 그대로입니다.
- 프롬프트를 거치지 않는 고정 대체 문구 3개(외부 실행만 있을 때·취합 실패 시·중복 차단)도 같은 팀장 반말로 맞췄습니다.
- 라이브 확인: Worker `/api/health` `version: "v33"`, `/api/openai`에 `gpt-6-luna` + `max_completion_tokens`(temperature 없음) 3회 호출 모두 **HTTP 200**(모델 지정·기본값·`json_object` 형태). 운영 대화방에는 테스트 메시지를 올리지 않았습니다.
- 버전 표기 `v43.4`, 캐시 무효화 `app.js?v=57`(style.css 변경 없음) / `XMAS_VER = "43.4"`.

### v43.3 · 🔍 제미나이가 오피스 현황을 읽고 답한다 (2026-12-11)

- **`askGemini`가 `officeContextText()`를 함께 받습니다.** 프롬프트(`contents[0].parts[0].text`)를 `[지금 오피스 현황]`(오늘 날짜 · 팀 상태 · 업무 보드 · 다가오는 일정 8건 · 전달사항 3건) + `[최근 대화 10건]` 순서로 구성해, "오늘 뭐 해야 해?", "일정 뭐 있어?"처럼 물으면 보드를 실제로 읽고 답합니다.
- **중복은 걷어냈습니다.** `officeContextText()` 안에 이미 `[활동·대화 최근 10건]`이 들어 있어(2244행 부근), `officeContextText({ withChat: false })`로 현황만 받고 최근 대화는 첨부 이름까지 살린 기존 `context`를 `[최근 대화 10건]`으로 한 번만 넣습니다. 기존 호출부(GPT 요청·조사 업무)는 인자 없이 불러도 예전 그대로 대화까지 포함합니다.
- `systemInstruction`에 "아래 `[지금 오피스 현황]`(업무 보드·다가오는 일정·팀 상태·전달사항)을 참고해서 지금 오피스가 돌아가는 맥락에 맞게 답한다. 현황에 없는 내용은 지어내지 않는다"를 넣었습니다. Google Search 활용·첨부 우선 읽기·한국어 반말·다른 @피클/@AI 호출 금지는 그대로입니다.
- `generationConfig.maxOutputTokens` 700 → **1000**(현황까지 읽어 답이 길어지는 만큼 여유). 모델 순서는 당시 `GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"]`(v43.5에서 `gemini-4-hydrogen` 1순위로 교체), `temperature` 0.7은 유지합니다.
- 버전 표기 `v43.3`, 캐시 무효화 `app.js?v=56`(style.css 변경 없음) / `XMAS_VER = "43.3"`.

### v43.2 · 🤖 GPT 팀장 협업·말투 개선 (2026-12-11)

- **`@전체`에도 GPT 팀장이 참여합니다.** 예전에는 `@GPT`로 콕 집었을 때만 호출돼 협업 논의에서 빠져 있었습니다. 이제 `@제미나이`·`@전체`처럼 부르면 함께 답합니다(제미나이와 GPT가 각자 답하고 서로를 다시 부르지는 않습니다 — 멘션·무한루프 방지 규칙 그대로).
- **단답형 제한을 풀었습니다.** 계획 프롬프트의 `reply` 규격을 "한두 문장"에서 **"2~5문장으로 구체적인 의견·근거·다음 행동"**(단순 인사·확인만 짧게)으로 바꾸고, `temperature` 0.2 → **0.5**, `max_tokens` 700 → **1000**, `parsePlan` 의 reply 보관 한도 300자 → **800자**로 늘렸습니다. JSON 안정성을 위해 `response_format: json_object` 는 유지합니다.
- **@전체 논의는 업무 카드를 남발하지 않습니다.** 프롬프트에 "@전체로 부른 논의·공지·의견 질문은 무리하게 업무 카드를 만들지 말고(tasks: []), 팀장으로서의 구체적인 의견·판단·다음 확인점을 reply로 답한다"를 명시했습니다.
- **앞줄 대화 맥락을 이어받습니다.** `askGpt` 가 요청 바로 앞 대화 5건을 `[직전 대화 맥락]`으로 `[요청]` 위에 붙입니다. "검진 전 얼마나 굶어야 하나?" 다음에 "@제미나이 @GPT 알아봐"처럼 지시어만 보내도 "무슨 요청인지 말해줘"라고 되묻지 않고 앞 주제로 답하거나 조사 업무를 배정합니다.
- 역할 분담·승인선(`external`은 직접 실행 지시 시에만)·기억 충돌 게이트·무한루프 방지(`mentions: []`, `source: "ai"`)는 **그대로** 두었습니다. `GPT_MODEL`(`gpt-4o-mini`)도 유지합니다.
- 답변에 "결론부터 말할게"·"결론:" 같은 상투적 도입부를 달지 않고, 같은 말을 되풀이하지 않도록 프롬프트에 명시했습니다(2026-12-09 "그런 말 쓰지마" 지시 반영).
- 버전 표기 `v43.2`, 캐시 무효화 `app.js?v=55`(style.css 변경 없음) / `XMAS_VER = "43.2"`. 백업: `backups/pickle-office-v43.1-2026-12-11/`.

### v43.1 · 🎁 적립금 탭 + 공유 DB `/office/rewards` (2026-12-11)

- 탭 바에 **`🎁 적립금`** 탭을 추가했습니다(7번째 탭, 모바일에서는 마지막 줄 전체 폭). 상단에 **1번 폰 합계 · 2번 폰 합계 · 두 폰 합계 · 연결된 사이트 수** 4칸 요약과 **다음 5일 확인일(D-day)** 이 있고, `오늘 확인 완료`를 누르면 마지막 확인일과 다음 확인일이 갱신됩니다.
- **1번 폰(본인 명의) / 2번 폰(가족 명의) / 둘 다 보기**로 전환합니다. 사이트 카드마다 **가입 체크 · 적립금 입력 · 내 추천인 코드(원클릭 복사) · 쓴 추천인 코드 · 환급 기준 달성률 바 · 마지막 확인일**이 있고, 입력한 값은 `change` 시점에 Firebase에 바로 저장됩니다(타이핑 중에는 다시 그리지 않아 커서가 튀지 않습니다).
- 기본 카드 5곳: 나우앤서베이(10,000캐시) · 라임(5,000P, 추천 코드는 프로필 최초 1회) · 세시간전(5만 원, 제휴 플랫폼) · 키위서베이(1,200원 상품) · 인바이트(5,000원, 초대 전용). 각 카드에 **추천 주의점과 출금 조건 메모**를 함께 넣었습니다.
- 하단 **새 설문·혜택 링크**는 `/office/rewards/links`를 실시간 구독해 미닛이 올린 링크가 바로 뜨고, 오피스에서도 추가·완료 체크·삭제가 됩니다.
- **저장하는 것과 저장하지 않는 것**: 폰은 `p1`/`p2` 라벨만, 사이트별 잔액·추천인 코드·확인일만 저장합니다. **비밀번호·주민번호·상세 주소·휴대폰 번호는 DB에도 코드에도 넣지 않았고**, 자동 로그인·대리 응답 기능도 없습니다.
- 데이터베이스 규칙(v38): `office/rewards`는 로그인한 허용 계정 6개(main 2 · shop 2 · minit · muse)가 읽고 씁니다. 게시 전 기존 규칙과 정규화 해시를 대조해 다른 경로는 손대지 않았습니다.
- 버전 표기 `v43.1`, 캐시 무효화 `style.css?v=51` / `app.js?v=53` / `XMAS_VER = "43.1"`. 백업: `backups/pickle-office-v43.0-2026-12-11/`, 규칙 변경 기록: `backups/pickle-office-v43.1-rules-2026-12-11.md`.
- 같은 배포에 **상단 캐시노트 배지의 초록 코인 아이콘(16×16 SVG)을 빼고** `12/11(금) · ￦87,084`처럼 날짜·금액만 보이게 했습니다(배지 앞뒤 여백도 대칭으로 정리, 모바일 포함).

### v43.0 · 상단 캐시노트 '매출 입금 예정' 16bit 배지 (2026-12-11)

- 헤더 제목(`모두의 오피스 16BIT`) **바로 옆에 16bit 픽셀 코인 아이콘 + 날짜·금액**만 있는 작은 배지를 달았습니다. 예: `12/11(금) · ￦87,084`. 모바일(≤560px)에서는 제목 아래 줄로 내려가 오른쪽 원형 아이콘 4종·모니터링 위젯과 겹치지 않습니다.
- **매출 금액은 공개 코드에 넣지 않았습니다.** Firebase Realtime Database `/office/cashnote` 를 `onValue`로 실시간 구독해, **로그인한 뒤에만** 읽어 표시합니다. 값이 없거나 로그아웃 상태면 배지는 조용히 숨습니다(깨진 모양·0원 표시 없음).
- 데이터 스키마: `{ date: "2026-12-11", label: "12/11(금)", amount: 87084, formatted: "￦87,084", source: "cashnote", updatedAt: <epoch_ms> }`. `label`이 없으면 `date`에서 `12/11(금)` 형태로 만듭니다.
- 데이터베이스 규칙(v38): `office/cashnote` 는 **메인 계정 2개만 쓰기**, 읽기는 기존처럼 허용 계정 6개(로그인 필요). 경로별 쓰기 원칙은 그대로입니다.
- 라이트(화이트·민트)·다크 모드 모두 각진 픽셀 테두리와 `0 2px 0` 도트 그림자로 16bit 감성을 유지합니다. 아이콘은 `shape-rendering="crispEdges"` SVG라 확대해도 도트가 살아 있습니다.
- 버전 표기 `v43.0`, 캐시 무효화 `style.css?v=48` / `app.js?v=51` / `XMAS_VER = "43.0"`. 백업: `backups/pickle-office-v42.9-2026-12-11/`.

### v42.9 · 상단 프로필이 움직인다 — 애니메이션 WebP (2026-12-11)

- 헤더 왼쪽 **대표 프로필 아바타를 움직이는 애니메이션 WebP**(`assets/brand-avatar-anim.webp`)로 바꿨습니다. 원본은 뮤즈가 만든 `profile-anim-preview.webp`(480×480 · 120프레임 · 10초 루프 · **4.4MB**)입니다.
- 헤더 표시 크기가 88px(모바일 64px)이라 **160×160 · 2프레임 간격 60프레임(168ms) · 10초 루프 · 품질 72**로 줄여 **390KB**(원본의 약 1/12)로 만들었습니다. 알파는 원본과 같이 불투명(흰 바탕)이라 투명 배경 깨짐 문제는 없고, 1·중간·마지막 프레임을 뽑아 잔상이 없는 것을 확인했습니다.
- 기존 `assets/brand-avatar-16bit.png`(원본 512px)와 `brand-avatar-16bit.webp`는 **그대로 남겨** 두었습니다. 외부에서 쓰는 링크(<https://atssem.github.io/pickle-office/assets/brand-avatar-16bit.png>)도 그대로 동작합니다. 애니메이션 WebP를 못 읽는 브라우저는 `onerror`로 정적 PNG에 조용히 떨어집니다.
- 버전 표기 `v42.9`, 캐시 무효화 `?v=42.9` / `style.css?v=47`(변경 없음) / `app.js?v=50`. 백업: `backups/pickle-office-v42.8-2026-12-11/`.

### v42.8 · 헤더 원형 아이콘 4종 + 모니터링 위젯 10초 플립시계 (2026-12-10)

- 상단 헤더 **맨 위 오른쪽 끝**에 **원형(50%) 아이콘 4개**를 정해진 순서로 모았습니다: **🎄 크리스마스 토글 → 🟢 실시간 연결 → ⚙ 설정 → ⎋ 로그아웃(SVG)**. 데스크톱·모바일 모두 헤더 상단 우측 끝 고정입니다.
- 헤더에서 **이메일 배지(`main@pickle.office`), 텍스트형 `실시간 연결됨`, 텍스트형 `로그아웃` 버튼을 없앴습니다.** 연결 상태는 원형 버튼 안의 점으로 보여 줍니다 — **연결됨 초록 펄스 / 연결 중 노랑 / 오프라인 빨강**. 그 버튼을 누르면 지금 연결 상태와 로그인 계정을 토스트로 알려 줍니다.
- 모바일(≤720px)에서는 아바타·제목 옆 맨 위 오른쪽 끝에 4개가 한 줄로 들어가고 **모니터링 위젯만 그 아래 풀폭**으로 내려갑니다(헤더 세로 높이도 줄임). 다크 모드(`html.dark`) 스타일도 함께 맞췄습니다.
- **모니터링 위젯이 10초(`10000ms`)마다 다음 감시 항목으로 플립 전환**됩니다 — 카드가 위아래로 접히는 `perspective` + `rotateX` 3D 애니메이션. 제목 옆에 `1/2`처럼 현재 순서를 작게 표시하고, 항목이 1개 이하면 깜빡임 없이 정적으로 둡니다. 클릭하면 예전과 같이 사용량 탭의 모니터 카드로 이동합니다. `prefers-reduced-motion`에서는 플립·펄스를 끕니다.
- 버전 표기 `v42.8`, 캐시 무효화 `?v=42.8` / `style.css?v=47` / `app.js?v=49`. 백업: `backups/pickle-office-v42.7-2026-12-10/`.

### v42.7 · 서비스명 '모두의 오피스' (2026-12-10)

- 화면에 보이던 이름 **'합동 비서실' → '모두의 오피스'** 로 바꿨습니다: `<title>`(모두의 오피스 · 6인 작업실), meta description, 로그인 화면 제목·안내, 상단 헤더 제목, 대표 프로필 사진 alt, 사용량 탭 안내 문구, README 제목.
- AI 팀원에게 주는 시스템 지시문(제미나이 · GPT 팀장)과 시드 데이터의 이름도 '모두의 오피스'로 맞춰, 답변에서 새 이름이 나옵니다.
- **기술 식별자는 그대로**: 저장소·URL `pickle-office`, Worker `pickle-office-proxy.atssem.workers.dev`, Firebase 경로 `/office/...`, `localStorage` 키 `pickle_office_*`, CSS 클래스·JS 함수명은 손대지 않았습니다(연동·데이터 유지). 맵의 방 이름 '엣셈 비서실'처럼 사람 이름이 붙은 방 이름도 그대로입니다.
- 버전 표기 `v42.7`, 캐시 무효화 `?v=42.7` / `app.js?v=48`(style.css는 변경 없음, `?v=46` 그대로).

### v42.6 · 평상시 뮤즈는 원래 캐릭터 — 다리 사이 투명화 (2026-12-10)

- 🎄 OFF(평상시)에서 뮤즈가 v42.5 애니메이션(`char-muse-anim.webp` — 얼굴·자세가 다른 캐릭터) 대신 **원래 뮤즈 캐릭터 `assets/char-muse.png`** 로 돌아왔습니다. 움직임 ON/OFF와 상관없이 정적 PNG를 씁니다(뮤즈만). 🎄 ON의 `char-muse-xmas-anim.webp`는 원래 캐릭터라 애니메이션을 그대로 씁니다. `char-muse-anim.webp`는 저장소에 남겨 두되 화면에서는 더 이상 쓰지 않습니다.
- 원래 캐릭터 PNG의 **닫힌 배경 흰색**을 투명 처리했습니다: 뮤즈 **다리 사이** 사각형 흰 영역, **쇼핑백 손잡이 안쪽** 흰 영역. 흰 티셔츠·흰 운동화·별 핀·눈·속눈썹·지퍼·가방 본체와 머리카락의 흰 하이라이트는 그대로 두었습니다(경계 1px 안티앨리어스까지 정리하고, 지운 자리의 RGB는 이웃 색으로 바꿔 흰 테가 남지 않게 함).
- 같은 증상이 있던 **위닛(`char-weneed.png`) 다리 사이** 흰 영역도 함께 투명화했습니다. 나머지 4인(엣셈·GPT·제미나이·미닛)과 크리스마스 6인 PNG는 닫힌 흰 배경이 없어 손대지 않았습니다.
- 버전 표기 `v42.6`, 캐시 무효화 `?v=42.6` / `app.js?v=47`(style.css는 변경 없음, `?v=46` 그대로).

### v42.5 · 6인 캐릭터가 움직인다 — 투명 WebP 애니메이션 (2026-12-10)

- 맵 위 6인 캐릭터에 **움직이는 투명 WebP 애니메이션**을 붙였습니다(뮤즈가 R2에 올린 6인 × 평상시/크리스마스 = 12종, 각 4~8프레임·720~960ms 루프).
  - `assets/char-*-anim.webp` (평상시) · `assets/char-*-xmas-anim.webp` (🎄 크리스마스)
  - 배경은 알파(투명)로 남아 있어 맵 위에 그대로 겹칩니다. 캐릭터 높이는 기존과 같게(400px 기준 → 애니 411~416px) CSS `height`로 맞춰 자리·크기가 어긋나지 않습니다.
- 표시 규칙: **움직임 ON + 🎄 ON → `-xmas-anim.webp`**, **움직임 ON + 🎄 OFF → `-anim.webp`**, **움직임 OFF → 기존 정적 `char-*-xmas.png` / `char-*.png`**(각자 자리에 서 있음). 헤더 🎄 토글과 맵의 '움직임 ON/OFF' 버튼을 누르면 즉시 바뀝니다.
- 애니메이션 WebP를 못 읽는 브라우저는 자동으로 정적 PNG로 떨어집니다(`img.onerror` 폴백). 로그인 배너의 작은 6인은 기존 바운스 애니메이션 때문에 정적 PNG로 둡니다.
- 버전 표기 `v42.5`, 캐시 무효화 `?v=42.5` / `style.css·app.js?v=46`. 백업: `backups/pickle-office-v42.4-2026-12-10/`.

### v42.4 · 🎄 크리스마스 에디션 + 16비트 프로필 (2026-12-10)

- 헤더 왼쪽 프로필 아바타를 **16비트 초상화**(`assets/brand-avatar-16bit.png` · 헤더는 512px webp)로 바꿨습니다. 원본은 <https://atssem.github.io/pickle-office/assets/brand-avatar-16bit.png> 에서 받을 수 있습니다(기존 `brand-avatar.jpg`는 백업용으로 남겨 둠).
- 오피스 맵을 **크리스마스 에디션**(`assets/office-map-christmas.png` / `.webp`)으로 바꿨습니다. 방 배치·좌표는 기존 민트 맵과 같아서 자리 클릭·이동이 그대로 동작합니다.
- 6인 캐릭터를 **산타(GPT·제미나이·미닛) · 루돌프(엣셈·위닛·뮤즈)** 버전(`assets/char-*-xmas.png`)으로 교체했습니다. 흰 배경은 바깥 테두리부터 플러드필로 투명화해 모자 털·눈·옷의 흰색은 그대로 살렸고, 높이 400px로 맞춰 기존 크기·위치와 어긋나지 않습니다.
- 헤더 ⚙ 옆에 **🎄 시즌 토글**을 넣었습니다. 기본은 **켜짐**이고, 누르면 크리스마스 ↔ 평상시(민트 맵 + 기본 캐릭터)가 전환되며 선택은 `localStorage`(`pickle_office_xmas`)에 저장돼 새로고침해도 유지됩니다. 로그인 화면 배너·팀 현황판·대화방 얼굴(`assets/face-*-xmas.png`, 192×192)도 같이 바뀝니다.
- 버전 표기 `v42.4`, 캐시 무효화 `?v=42.4` / `style.css·app.js?v=45`. 백업: `backups/pickle-office-v42.3-2026-12-10/`.

### v42.3 · 사용량 탭 — 피클별 수동 기록 대신 📦 첨부파일 저장공간(R2) (2026-12-10)

- 사용량 탭에서 **'피클별 사용량'(남은 % 수동 기록 카드)** 을 뺐습니다. 피클 앱의 남은 사용량은 자동으로 읽을 수 없어 직접 적어야 했고, 실제로 잘 쓰이지 않았습니다.
- 그 자리에 **📦 첨부파일 저장공간 (Cloudflare R2)** 카드를 넣었습니다. 프록시 `/api/usage` 의 새 `storage` 블록을 그대로 그립니다.
  - **사용 용량 / 무료 한도**(B/KB/MB/GB 자동 포맷, 예: `1.23MB / 10GB`)와 **사용률 게이지 바(%)**
  - **전체 파일 수**와 **이미지·문서 분류별 개수·용량** (`이미지 3개 (2.4MB) · 문서 1개 (180KB)`)
  - **↻ 새로고침** 버튼(프록시 사용량을 즉시 다시 읽음), 버킷명과 무료 한도 안내 한 줄
- R2 를 읽지 못한 배포·일시 오류는 **카드 안에서만** 알리고(`storage.available: false`), AI 사용량·위닛 모니터링 숫자는 그대로 보입니다.
- 함께 정리: 남은 % 기록용 `USAGE_KEYS`·`usageGrid`·`paintUsage()`·`saveUsage()` 와 `/office/usage` 구독을 지웠습니다. **새벽 4시 초기화 카운트다운**과 **AI 사용량(프록시)**·**위닛 모니터링** 카드는 그대로입니다.
- Worker 는 **v31.2** 로 배포해야 이 카드에 값이 들어옵니다(아래 `cloudflare-worker/pickle-office-proxy` README 참고).

### v42.2 · 오피스 문서 첨부 — DOCX·HWPX·HWP·XLSX·PPTX (2026-12-10)

- **붙일 수 있는 형식 확장**: 기존 사진·PDF·TXT/MD/CSV/JSON 에 **DOCX(Word)·XLSX(엑셀)·PPTX(파워포인트)·HWPX·HWP(한글)** 를 더했습니다. 파일 선택창(`accept`)·끌어다 놓기·클립보드 붙여넣기 모두 같은 목록을 씁니다. 파일당 15MB · 한 번에 5개는 그대로입니다.
- **브라우저에서 글 추출**: JSZip 3.10.1(CDN, 문서를 처음 붙일 때만 로드)으로 압축을 열어 최대 6,000자까지 뽑습니다.
  - DOCX: `word/document.xml` (+ 머리글·바닥글·각주)
  - HWPX: `Contents/section*.xml`
  - XLSX: `xl/sharedStrings.xml` + `xl/worksheets/sheet*.xml` (`[시트1]` 줄바꿈, 행은 ` | ` 로 구분)
  - PPTX: `ppt/slides/slide*.xml` (`[슬라이드 1]` 단위)
- **HWP는 다운로드용**: 바이너리 형식이라 글 추출 없이 R2 에만 올리고 다운로드 칩으로 남깁니다(미리보기 칩에 `다운로드용` 표시).
- **추출이 실패해도 파일은 살아남습니다**: 깨진 압축·암호 걸린 문서는 `글 추출 실패` 로 표시하고 R2 업로드·다운로드 칩은 정상 동작합니다.
- **Worker v31.1**: 허용 MIME 에 위 다섯 형식을 더하고, 브라우저가 `application/zip`·`application/octet-stream` 으로 올려도 확장자로 형식을 맞춥니다. 한글 프로그램이 주는 `application/vnd.hancom.hwpx` 같은 다른 이름도 하나로 모읍니다. `/api/health` 의 `files.allowedMime`·`allowedExt` 에 반영되고, 오피스 문서는 `?dl=1` 없이도 `Content-Disposition: attachment` 로 내려갑니다. HTML·SVG·실행 파일·일반 ZIP 차단은 그대로입니다.

### v42 · 채팅 파일 첨부 — 사진·PDF·문서 (2026-12-10)

- **📎 첨부 버튼**: 채팅 입력창 왼쪽. 사진(PNG/JPEG/WEBP/GIF)·PDF·TXT/MD/CSV/JSON, 파일당 15MB · 한 번에 5개. 파일 선택창·끌어다 놓기·클립보드 붙여넣기 모두 됩니다.
- **사진 자동 최적화(v42.1)**: 400KB를 넘는 사진은 올리기 전에 긴 변 1,600px·JPEG 82%로 한 번 줄입니다(R2 용량·전송량·vision 토큰 절약). GIF와 작은 사진은 그대로 둡니다.
- **전송 전 미리보기 칩**: 사진은 썸네일, 문서는 아이콘·이름·크기. `✕`로 전송 전 취소. PDF·텍스트는 고르는 즉시 브라우저에서 글을 뽑아 `글 추출됨`으로 표시합니다(pdf.js 4.10.38 CDN, 최대 6,000자).
- **업로드**: 전송할 때 `POST /api/upload`(Worker)로 R2(`pickle-office-files`)에 올리고 돌아온 `url`·`name`·`mime`·`size`·`extractedText`를 `/office/chat/{id}/attachments`에 저장합니다. 업로드가 실패해도 글 추출분은 함께 보내고, 메시지에는 “업로드되지 않아 링크가 없어요” 칩이 붙습니다.
- **보이는 방식**: 사진은 78px 썸네일(누르면 라이트박스로 크게 보기, ESC/바깥 클릭으로 닫기), PDF·문서는 이름·형식·크기·내려받기 링크 칩(`?dl=1`). 라이트·다크 모드 모두 스타일을 맞췄고, 모바일에서도 한 줄에 들어갑니다.
- **AI가 첨부를 읽음**: `@제미나이`·`@GPT`에게 보내면 Worker가 사진은 vision 입력(image_url/inlineData)으로, PDF·문서는 추출한 글을 텍스트로 모델에 넣습니다. 응답 `meta.attachments`에 처리 결과가 남습니다.

### v41 · 6인 체제 — 뮤즈(쇼핑 피클) 합류 (2026-12-10)

- **6번째 팀원 뮤즈**: `muse@pickle.office`(UID `EBPClefJTSZJ56E8PTDssOLz13U2`)를 `ROLE_BY_UID`·`TEAM`·`OWNERS`·`APPROVAL_OWNER`·채팅 멘션에 연결했습니다. 역할은 **쿠팡·네이버쇼핑·11번가·알리·제휴몰 가격/할인/쿠폰 비교, 특가 찾기, 웹 탐색 트렌드 조사**. 구매·주문·결제는 하지 않고 찾아서 보고만 합니다(주문은 엣셈이 승인 후).
- **뮤즈 캐릭터·얼굴**: 확정 시안 `downloads/pickle-office/muse-character-v2-preview.png`(보라 후드·쇼핑백)에서 흰 배경을 지우고 크롭해 `assets/char-muse.png`(233×400)와 `assets/face-muse.png`(192×192)를 만들었습니다. 기존 5인과 같은 규격이라 지도·현황판·대화방 말풍선·로그인 배너에서 같은 톤으로 보입니다.
- **6인 오피스 맵**: v40 맵을 그대로 두고 **가운데 원형 테이블 자리**를 `🛍 뮤즈 라운지`(쿠팡·제휴몰·트렌드)로 잡았습니다. 캐릭터 기준 자리 `44,63`에서 라운지를 크게 돌며, 라운지를 누르면 뮤즈 대화만 보이는 대화방으로 이동합니다. 맵 제목·로그인 배너·안내 문구는 `6인 오피스`·`여섯 명`으로 맞췄습니다.
- **6칸 팀 현황판**: `grid-template-columns: repeat(6, minmax(0, 1fr))` — **GPT · 제미나이 · 엣셈 · 미닛 · 뮤즈 · 위닛**. 카드 폭에 맞춰 얼굴(36px)·이름(11px)·패딩을 한 단계 줄였고, 561~719px와 390px 폰은 더 줄여 6칸이 깨지지 않습니다.
- **뮤즈 잡담·상태**: 잡담 16개(특가·쿠폰·장바구니·리뷰·트렌드 유머) 추가, 말풍선 상태는 `가격비교 n건 보는 중`. 엣셈의 대기 업무 집계에서 뮤즈 업무를 제외합니다.
- **GPT 팀장 프롬프트**: 역할 분담에 `쿠팡·제휴몰 가격비교·특가·트렌드 = 뮤즈(muse)`를 넣고, 계획 JSON의 owner 허용값에 `muse`를 추가했습니다. `@뮤즈` 멘션·`owner: "muse"` 업무 카드·담당 선택지도 지원합니다.
- **백엔드**: Firebase 보안 규칙 v37(뮤즈 UID·owner muse·chat sender muse), Worker v30(`/api/muse-sync`·`/api/muse-guide`).

### v40 · 5인 오픈 오피스 맵 · 미닛 캐릭터 · 랜덤 잡담 말풍선 (2026-12-10)

- **오픈형 사각 5인 오피스**: `assets/office-map-mint.png`(WebP 우선, 1100×1100)를 확정 시안 `office-map-square-open-preview.png`로 교체했습니다. 위 왼쪽부터 엣셈(듀얼 모니터)·GPT(가운데 큰 책상)·제미나이(3모니터), 아래 미닛(달력·선물·샘플 테이블 이벤트존)·위닛(모니터링·커피머신 카페존)이 한 평면에 있습니다. 로그인 화면 `office-hero.png`(900×900)도 같은 이미지로 맞췄습니다.
- **미닛 캐릭터·얼굴**: 5인 캐릭터 시안의 맨 오른쪽(민트 베레모·코랄 재킷·선물 상자)을 흰 배경 제거 후 크롭해 `assets/char-minit.png`(217×400)와 `assets/face-minit.png`(192×192)를 만들었습니다. 지도·팀 현황판·대화방 말풍선 모두 `face-mono` 글자 배지 대신 얼굴 이미지를 씁니다.
- **5칸 팀 현황판**: `grid-template-columns: repeat(5, minmax(0, 1fr))` — **GPT · 제미나이 · 엣셈 · 미닛 · 위닛**. 561~719px와 390px 폰에서는 얼굴(30~32px)·이름(9.5~10px)·뱃지(7.5~8px)를 한 단계 줄여 5칸이 맵 카드 폭 안에서 깨지지 않습니다.
- **캐릭터 좌표**: 엣셈 `27,40` · GPT `50,36.5` · 제미나이 `69,39.5` · 미닛 `38,87` · 위닛 `66,86`을 기준으로 각자 6개 자리 사이를 5.2초마다 오갑니다. 자리 클릭 영역도 5곳(엣셈 비서석→업무보드, GPT·제미나이·미닛→대화방 필터, 위닛 카페존→사용량)으로 다시 잡았습니다.
- **랜덤 잡담 대폭 확대**: 캐릭터별 16개씩 **총 80개**(카페 위니드·원두·캠핑·앱테크·0원 샘플·검색·예산 절약). 2.6초마다 1~2명씩 골라 6.4초 동안 말풍선을 띄우고, 동시에 최대 2개까지만 보여 서로 겹치지 않습니다. 실제 상태(모니터 오류·변화, 대기 업무, 프록시 오류, 이벤트 정리) 말풍선이 있으면 그쪽이 우선입니다. **캐릭터를 누르면 새 잡담**으로 바뀝니다.

### v38 · 기억 충돌 게이트 (GPT 임의 선택 차단) (2026-12-09)

- **게이트**: `askGpt()`가 계획 응답의 `meta.memory.conflicts`를 배열 그대로 읽어(`memConflictList`), **한 건이라도 있으면 그 요청의 답변·업무 배정을 실행하지 않습니다.** GPT가 충돌 경고줄을 무시하고 한쪽 기억을 골라 답하더라도(`reply`) 업무 카드(`task`)를 만들지 않고, 제미나이 자동 조사·최종 보고·승인 팝업도 모두 건너뜁니다(계획 호출은 그대로 1회).
- **확인 안내**: 대신 채팅에 `⚠️ 기억이 서로 충돌해서 먼저 확인이 필요해! (주제: 일일 보고 시간)` + 충돌한 기억 내용 요약(`· [A 승인] 일일 보고는 오전 9시에 보낸다` …) + "기억 탭에서 남길 쪽을 골라 주세요" 안내를 남기고, 입력창 위 배너에 **`🧠 기억 탭에서 선택` 버튼**을 띄웁니다. 누르면 바로 `🧠 기억` 탭으로 이동하고, 그 탭 상단의 충돌 배너에서 `S 확정`·`보관(거절)`로 남길 쪽을 고를 수 있습니다. 메시지에는 `conflictBlocked: true`가 남습니다.
- **배지 유지**: 가려진 답변에도 `기억 S/A/B`·`⚠ 충돌 n` 칩은 그대로 붙고, 기억 탭 `최근 응답 적용`에도 기록됩니다.
- **검증(5번 재검증)**: 실서비스 DB에 임시 A 기억 2건(`topic: "일일 보고 시간"`: 오전 9시 / 오후 6시)을 넣고 라이브 앱에서 `@GPT 일일 보고는 몇 시에 보내면 돼?`를 보내 — GPT 원응답이 "오후 6시"로 한쪽을 골랐음에도 **그 답변이 노출되지 않고 업무 카드도 0건**임을 확인했고, 임시 2건을 삭제해 `/office/gptMemory`가 사전 상태(S 5건·`_init`)와 **완전 동일**함을 확인했습니다.

### v36 · GPT 장기기억 UI · 다크모드 · 헤더 모니터링 위젯 · `tools/weneed-monitor` (2026-12-09)

- **🧠 기억 탭(신규)**: `/office/gptMemory`의 7개 버킷(`profile`·`rules`·`lessons`·`examples`·`feedback`·`summaries`·`meta`)을 각각 `onValue`로 구독합니다. `kind === "placeholder"`(`_init`)와 `archived === true`는 화면에서 거르고, 등급 배지(`S 확정`·`A 승인`·`B 후보`)·버킷(지침/교훈/사례/피드백/요약)·출처·누적 횟수(`count`)·마지막 갱신을 보여 줍니다. 상단에 `S/A/B/전체` 숫자, 필터, 그리고 GPT가 늘 참고하는 `profile`(운영 원칙)을 함께 표시합니다.
- **승격·보관(1단계 보안 규칙 준수)**: `B` 후보의 `A 승인`·`S 확정`, `A`의 `S 확정`은 **`/office/gptMemory/rules/{ruleId}` 한 건만 PATCH/PUT** 합니다(`rules` 통짜 쓰기·루트 쓰기 없음). 승격된 후보는 `archived: true`로 보관만 하고, `S`는 삭제 버튼 없이 `보관(거절)`만 제공합니다(물리 삭제 없음). 보관은 `archived`만 바꾸므로 언제든 데이터가 남습니다.
- **충돌 경고**: 같은 `topic`이 2건 이상이거나 `conflictsWith`로 서로를 가리키면 목록 위에 ⚠️ 배너를 띄우고, 각 기억에 `A 승인`·`S 확정`·`보관` 버튼을 붙여 대표가 직접 고르게 합니다(임의로 하나를 고르지 않음).
- **채팅 연결(추가 GPT 호출 0회)**: `askGpt()`가 요청을 수정·지시성 피드백(`아니`, `말고`, `고쳐`, `바꿔`, `하지 마`, `앞으로`, `기억해` 등)으로 판단했을 때만 프록시 `/api/openai`의 `body.memoryMeta`에 실어 보냅니다. 프록시는 **기존 요청 안에서** 기억을 시스템 프롬프트에 주입하고 B등급 후보를 `lessons`/`feedback`에만 기록합니다. 응답 `meta.memory`는 `기억 S5 · A0 · B0` 배지, `⚠ 충돌 n`, `학습 후보 저장` 칩으로 GPT 답변 아래에 작게 붙고, 기억 탭 상단 `최근 응답 적용`에도 남습니다.
- **다크모드**: 설정(⚙) → `화면 테마` 토글. 차콜 팔레트(배경 `#161618`, 카드 `#232428`, 테두리 `#34353C`, 본문 `#E5E7EB`, 보조 `#9CA3AF`, 포인트 민트·골드·스카이)를 `html.dark`로 전체 CSS에 적용했습니다. 로그인 화면·설정 모달·캘린더·대화방·업무 보드·사용량·기억 탭·지도·캐릭터까지 다크 전용 배경/테두리/그림자를 주고, 지도·아바타는 야간 톤에 맞게 명암만 살짝 낮췄습니다.
- **깜빡임 없는 새로고침**: `index.html` `<head>` 최상단 인라인 스크립트가 CSS 로드 전에 `localStorage["pickle_office_theme"]`(없으면 OS `prefers-color-scheme`)를 읽어 `html.dark`를 즉시 붙입니다. 저장된 선택은 새로고침·재로그인 후에도 유지되고, 흰 화면이 번쩍이지 않습니다.
- **헤더 모니터링 위젯**: 상단 타이틀 오른편에 `/office/monitorStats`와 `/office/tasks`(`owner === "shop"` + 모니터링 관련)를 읽어 **진행 상태 · 주기 · 대상 · 마지막 확인 시각**을 3줄로 보여 줍니다. 0건이면 `모니터링 대기 · 0건`으로 표시하고, 누르면 사용량 탭의 모니터 카드로 이동합니다. 720px 이하에서는 헤더 아래 한 줄로 내려가고 420px 이하에서는 상세 한 줄을 숨겨 레이아웃이 깨지지 않습니다.
- **`tools/weneed-monitor/` 동봉**: 위닛 독립 모니터 표준 스크립트(`README.md`, `check.sh`, `monitor.config.example.json`, `weneed-monitor.mjs`, `test/`)를 저장소에 함께 올렸습니다. 실제 계정 비밀번호·발급된 토큰·`.state/auth.json` 같은 로컬 상태 파일은 포함하지 않았습니다(예시 설정의 Firebase 웹 API 키는 공개되어도 되는 프로젝트 설정값).

### v35 · GPT 역할 분담 고정 · 제미나이 검색 안정화 (2026-12-09)

- **정기 자동 모니터링은 위닛(shop) 전담**: `GPT_SYSTEM`·`GPT_PLAN_SYSTEM`의 `owner` 규칙에 "정기 자동 모니터링·취소표 감시·중고매물 체크·할인/가격 알림은 전적으로 `shop`(위닛) 담당이고, 반복·정기 감시는 절대 `main`에 배정하지 않는다"를 명시했습니다. `main`(엣셈)은 **단발성 실시간 직접 조회(`lookup`)·개인 일정·기록·승인된 중요 외부 실행**, `gemini`는 일반 검색·조사로 한정합니다. "모니터링 누가 맡아?" 같은 역할 질문에는 업무를 만들지 않고 답변 첫 줄에 "정기 자동 모니터링은 위닛 담당"이라고 쓰도록 했습니다. (`GPT_SYSTEM`의 `위넛` 표기도 `위닛`으로 바로잡음.)
- **`GPT_REPORT_SYSTEM`에도 같은 역할 분담**: 최종 보고에서 담당을 말할 때 모니터링을 엣셈 담당으로 쓰지 않도록 했습니다. `MONITOR_COLLECT_SYSTEM`(위닛 모니터 결과 취합)에도 "정기 자동 모니터링 담당은 위닛"을 넣었습니다. "실패 0건이면 `실패한 업무:` 줄 생략, external 없으면 `외부 업무:` 줄 생략" 규칙은 `GPT_SYSTEM`·`GPT_REPORT_SYSTEM` 두 곳에 모두 들어 있습니다(`GPT_SUMMARY_SYSTEM`은 코드에 없음).
- **제미나이 모델 순서**: v43.5부터 `GEMINI_MODELS = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"]`입니다(그 전에는 가볍고 안정한 lite가 1순위였습니다). 지난번 성공 모델(`localStorage`)은 앞에 끼워 넣지 않고 **예비로만** 붙여(`geminiModelOrder()`), 한 번 성공했다는 이유로 순서가 뒤집히는 일을 막습니다.
- **제미나이 검색 지침**: `askGemini()`·`runGeminiResearch()`의 `systemInstruction`에 "실시간 Google Search 검색 도구가 연결되어 있다. 최신 뉴스·날씨·위치·시세·일반 정보는 반드시 검색 결과로 구체적으로 답하고 '검색 기능이 없다/부족하다'고 둘러대지 않는다"를 넣었습니다. (프록시는 기본으로 `google_search` 툴을 붙이고, 그라운딩이 막힌 10분 동안은 툴 없이 답합니다 — 그때는 결과를 지어내지 말고 "이번엔 실시간 검색 없이 답한다"를 밝히도록 함께 적었습니다.)
- **역할·담당 질문은 카드를 만들지 않음**: `parsePlan()`이 `tasks: []` + `reply`를 받으면 보드 카드를 만들지 않고 `reply`를 그대로 답변으로 보냅니다(`askGpt`). 예전에는 "요청 정리" 카드가 담당 엣셈으로 생겨, "모니터링 누가 맡아?" 같은 질문에 보드가 엣셈으로 보이는 오해가 있었습니다. 업무 배정이 없으면 계획 답을 바로 보내므로 GPT 호출도 한 번 줄어듭니다.

### v34 · 현황판 폭 정렬 · 얼굴 아바타 · 한눈에 보기 제거 (2026-12-09)

- **팀 현황판 폭**: `max-width: 440px` 제한을 없애고 오피스 맵 카드(`.map-shell`, `max-width: 760px` · 패딩 `11px 12px 10px` · 라운드 24px)와 **같은 카드 폭·같은 패딩**을 씁니다. 안쪽 `4칸 줄(.desk-row)`은 맵 이미지(`.map-canvas`, `max-width: 720px`)와 같은 폭이라 **GPT · 제미나이 · 엣셈 · 위닛 네 칸의 좌우 끝선이 맵과 딱 맞습니다.** 데스크톱에서는 칸마다 174px 안팎의 **낮은 직사각형**(정사각형 `aspect-ratio` 제거)이라 카드가 높아지지 않습니다.
- **얼굴 아바타**: 이모지 대신 **16비트 캐릭터 얼굴 크롭** `assets/face-gpt.png` · `face-gemini.png` · `face-etssem.png` · `face-weneed.png`(각 192×192, 투명 PNG)를 **48px 라운딩 사각 아바타**(폰 38px)에 `object-fit: cover; object-position: center 24%`로 꽉 채웠습니다. GPT는 금빛 테두리로 팀장 구분을 유지합니다. 얼굴 크롭은 원본 `char-*.png`의 머리·상반신 영역만 잘라 만듭니다(원본은 지도 캐릭터로 그대로 사용).
- **대화방 얼굴 아이콘**: `💬 대화방` 말풍선 앞 아이콘도 같은 `face-*.png`(30px 라운딩 사각)로 바꿨습니다. 메시지 작성자(`sender` main·shop·gpt·gemini)에 따라 엣셈·위닛·GPT·제미나이 얼굴이 붙고, GPT 말풍선은 금빛 테두리로 팀장 구분을 유지합니다.
- **GPT 프롬프트 조정**: ① 승인 팝업(`approvalRequired: true`)과 `external` 업무는 대표가 이번 메시지에서 **"예매해·예약해·결제해·주문해·취소해·삭제해·발송해·보내줘·신청해"처럼 직접 실행을 지시했을 때만** 만들도록 명시했습니다. 질문·현황 확인·잡담·불만("예매 알아봐줘", "왜 승인창이 떠?")에는 조회·조사 업무만 만들고 승인 팝업을 띄우지 않습니다. ② `[현재 업무 보드]`의 기존·보류 카드는 참고용으로만 보고, 대표가 방금 채팅에서 직접 언급하지 않은 카드를 다시 실행하거나 승인 팝업으로 올리지 않습니다. ③ 최종 보고에서 **실패 0건이면 `실패한 업무:` 줄을, 외부 실행 요청이 없으면 `외부 업무:` 줄을 아예 쓰지 않도록** 했습니다.
- **한눈에 보기 제거**: 맵 탭 맨 아래 `한눈에 보기` 섹션(`#summary`)과 그 제목을 화면에서 뺐습니다(숫자는 업무보드 탭에서 확인). `renderSummary()`는 `#summary`가 없으면 숫자 타일을 건너뛰고 **업무보드 탭의 메모 배지(`#memoBadge`)는 계속 갱신**하므로 콘솔 에러가 없습니다.

### v33 · 대화방 스크롤 · 팀 현황판 컴팩트 (2026-12-09)

- **대화방 스크롤**: 채팅이 렌더된 뒤·`💬 대화방` 탭으로 들어온 뒤·필터를 바꾼 뒤 모두 `requestAnimationFrame`(두 번) + 160ms 뒤 한 번 더 확인해 `chatFeed.scrollTop = scrollHeight`로 **항상 맨 아래 최신 메시지**가 보입니다. 새로고침 직후나 숨겨진 탭에서 데이터가 먼저 도착한 경우(그때는 `scrollHeight`가 0)도 탭 진입 시점에 맞춰 줍니다.
- **피클 상태 카드 제거**: 맵 탭의 `피클 상태`(내 상태·가게 상태) 카드 두 장과 그 섹션을 화면에서 뺐습니다. `/office/status` 구독·`state.status`는 그대로 두어 **팀 현황판 상태 뱃지**와 **GPT 문맥(`officeContextText`의 `[팀 상태]`)**에 계속 쓰입니다. `renderStatus()`는 `#statusGrid`가 없으면 조용히 넘어가고(콘솔 에러 없음), `statusCard()`는 되살릴 때를 위해 코드에 남겨 두었습니다.
- **팀 현황판 4인 1줄**: `grid-template-columns: repeat(4, minmax(0, 1fr))`로 **GPT · 제미나이 · 엣셈 · 위닛** 네 개를 한 줄에 놓고, 각 카드는 아이콘(22px) + 이름(11px) + 상태 뱃지(8.5px)만 담은 **정사각형**(`aspect-ratio: 1/1`, 보드 `max-width: 440px`). 데스크톱에서는 약 100px, 390px 폰에서는 약 80px 사각형으로 4칸이 한 줄에 들어갑니다. 카드를 누르면 그 멤버 대화만 보이는 필터는 그대로입니다.

### v31 · 화이트·민트 16비트 오피스 (2026-12-09)

- **디자인**: 배경 `#F6FAF8`, 카드 `#FFFFFF`, 포인트 민트 `#10B981` / `#059669`, 둥근 보더와 16비트풍 3px 오프셋 그림자. 상단 탭은 둥근 알약 5개(`맵·대화방·업무보드·캘린더·사용량`)이고, 폭 560px 이하에서는 3+2 두 줄로 접힙니다.
- **오늘의 아침 브리핑**: `/office/briefing/today`를 실시간으로 읽어 맨 위 카드에 보여 줍니다. 노드가 아직 없으면 **최근 전달사항**으로, 그것도 없으면 안내 문구로 대신합니다. `접기`를 누르면 한 줄 요약 바만 남고, 접힘 상태는 `localStorage["office.briefingCollapse"] = {key, collapsed, at}`에 저장됩니다. `key`는 브리핑 날짜+내용 해시(또는 메모 id)라서 **같은 날 다시 오면 접힌 채로, 내용이 새로 바뀌면 자동으로 펼쳐집니다.** (v27 규칙부터 `/office/briefing` 쓰기가 허용되어, 허용 계정 4개가 `/office/briefing/today`에 브리핑을 올릴 수 있습니다.)
- **4인 오피스 맵**: `assets/office-map-mint.png`(WebP 우선) 위에 4개 방 클릭 영역을 얹었습니다. 좌상단 GPT 팀장실 → 대화방(@GPT 필터), 우상단 제미나이 리서치실 → 대화방(@제미나이 필터), 좌하단 엣셈 비서실 → 업무보드, 우하단 위닛 모니터링실 → 사용량(모니터링 카드)로 이동합니다.
- **움직이는 캐릭터**: `char-gpt/gemini/etssem/weneed.png`(배경 투명). 5.2초마다 각자 방 안·유리문 앞 좌표로 `left/top` CSS transition(2.5초)으로 이동하고, 이동 중에는 `steps(2)` 톡톡 바운스가 붙습니다. 상단 `움직임 ON/OFF`를 끄면 각자 제자리로 돌아가 정지합니다.
- **상황별 말풍선**: 실제 상태(미회수 모니터 리포트, 모니터 오류·변화, 대기 업무 수, 프록시 오류)가 있으면 그 문구를 우선 표시하고, 없으면 유머 문구가 8.2초마다 번갈아 뜹니다.

### 팀 현황판 & 활동·대화 (현황 탭)

- **팀 현황판(v40)**: 한 줄 5칸 — **총괄 팀장**(`GPT`, 프록시 `활성`), **AI 팀**(`제미나이`, 프록시 `활성`), **피클 팀**(`엣셈` · `미닛` · `위닛`, `/office/status`의 상태 뱃지). 칸마다 **캐릭터 얼굴 아바타(48px)** + 이름 + 상태 뱃지. 카드가 작아 소개 문구는 화면에서 빼고(툴팁 `title`에는 남김) 이름·뱃지만 보여 줍니다.
- **책상 클릭 필터**: 멤버 카드를 누르면 아래 `활동·대화`에 그 멤버가 쓴 메시지와 그 멤버를 부른 멘션이 있는 메시지만 보입니다. 다시 누르거나 `전체`를 누르면 모두 보입니다.
- **활동·대화 채팅**: 메시지는 `/office/chat/{id}`에 쌓이고 두 기기에 실시간으로 반영됩니다. 빠른 멘션 칩(`@전체` `@엣셈` `@위닛` `@제미나이` `@GPT`)으로 입력창에 멘션을 넣을 수 있습니다. Enter 전송, Shift+Enter 줄바꿈.
- **`@엣셈` / `@전체`**: `scheduled-actions/🏢-비서실-새요청-감지`의 5분 감시가 새 멘션을 감지해 `sender: "main"`, `senderName: "엣셈"`, `source: "pickle"`로 답합니다.
- **`@제미나이` / `@전체`**: 로그인한 Firebase 계정의 ID 토큰을 `Authorization: Bearer …`로 실어 **Cloudflare 보안 프록시**(`https://pickle-office-proxy.atssem.workers.dev/api/gemini`)를 호출합니다. 최근 대화 10건을 문맥으로 답하고 `/office/chat`에 `sender: "gemini"`, `senderName: "제미나이"`, `source: "ai"`로 올립니다. 브라우저에는 API 키가 전혀 없고, 실패하면 채팅창 위 배너에 프록시 오류 코드·시도 모델을 보여 줍니다.
- **`@GPT`(v32 · 총괄 팀장 업무 분배)**: 같은 프록시의 `/api/openai`(`gpt-6-luna`)로 다음 3단계를 자동으로 돌립니다.
  1. **요청 분석 → 업무 계획(JSON)**: `response_format: json_object`로 `{summary, reply, approvalRequired, tasks[{title, owner, kind, prompt, detail}]}`를 받습니다. 담당은 `gemini`(일반 정보·뉴스·위치·시세 등 구글 검색으로 풀리는 조사) / `main`(엣셈: 사이트 로그인·버튼 클릭이 필요한 직접 조회, 개인 일정·기록, 승인된 외부 실행) / `shop`(위닛: 매장) 중에서 고르고, 업무는 최대 4개입니다.
  2. **업무 보드 자동 생성**: `/office/tasks`에 카드를 만듭니다. 카드에는 `assignedBy: "gpt"`, `parentReqId`, `dedupeKey`, `idempotencyKey`, `retryCount`, `resultSummary`, `updatedAt`, `kind`(`research`/`lookup`/`internal`/`external`), `detail`, `externalAttempted: false`가 들어갑니다. 보드는 **대기 · 진행 중 · 완료 · 실패** 4칸이고, GPT가 만든 카드는 보라색 테두리와 `GPT 배정` 배지로 구분됩니다.
  3. **제미나이 조사 자동 실행**: `owner: gemini` + `kind: research` 업무는 프록시 `/api/gemini`로 바로 조사하고 결과를 카드(`col: "done"`, `resultSummary`)에 적습니다. 실패하면 `col: "failed"`에 `errorCode`·`errorReason`·`retryable`·`retryCount`를 남기고 보드 실패 칸에 표시합니다.
  4. **결과 취합 보고**: 하위 업무가 끝나면 GPT가 결과를 모아 최종 보고를 채팅에 올립니다(`mentions: []`, `hopCount: 1`). 외부 실행 업무(`kind: external`: 결제·예매 확정·주문·취소·삭제·외부 메일/문자/전화·개인정보 전송)는 **절대 실행하지 않고** "승인 필요"로 남깁니다.
  - **승인선(v32)**: 검색·조회·비교·요약·초안은 승인 없이 바로 배정합니다. GPT가 "사이트 접속 차단"·"브라우저가 없어서" 같은 이유로 단순 조회를 승인 대기로 돌리지 않습니다.
  - **승인 팝업(v32)**: 계획에 외부 실행 업무가 있으면 화면에 `⚠️ 외부 실행 승인 요청` 모달을 띄웁니다. 본문에 업무·담당·대상/금액 요약을 보여 주고, `취소`(보조/레드) 또는 `승인하고 진행`(민트)을 고릅니다. 승인하면 카드에 `externalApproved: true`·`externalApprovedAt`을 적고 `col: "todo"`로 엣셈에게 넘기며 채팅에 `외부 실행 승인 완료: …`를 남깁니다. 취소하면 `외부 실행이 취소/보류되었어요: …`만 남기고 아무것도 실행하지 않습니다.
  - **중복 방지**: 같은 문장(멘션 제외, 공백·대소문자 정리)으로 30분 안에 다시 부르면 `dedupeKey`가 같아 새 카드를 만들지 않고 "이미 배정됐다"고만 알립니다. 실패(`failed`)한 요청은 다시 시도할 수 있습니다.
  - **무한 루프 방지**: GPT·제미나이 답장은 `mentions: []`, `source: "ai"`라 다른 AI를 다시 부르지 않습니다(`hopCount <= 1`). AI 메시지는 지울 수 없고(이력 보호), GPT가 배정한 업무는 삭제 대신 `보관`(archived)으로만 숨길 수 있습니다.
- **무한 루프 방지**: 제미나이 답장에는 멘션이 비어 있고, 답장이 다른 피클/AI를 다시 부르지 않습니다.

### 제미나이 · 보안 프록시 (API 키는 서버 보관)

- **브라우저에 API 키를 저장하지 않습니다.** 페이지는 `await currentUser.getIdToken()`으로 받은 Firebase ID 토큰만 `Authorization: Bearer <token>` 헤더에 실어 프록시로 보냅니다.
- 키(`GEMINI_API_KEY`, `OPENAI_API_KEY`)와 Firebase 웹 키는 **Cloudflare Worker Secret**에만 있고, 페이지 소스·`localStorage`·네트워크 요청·응답 어디에도 나타나지 않습니다. (예전 버전이 `localStorage`에 저장하던 `office.geminiKey`·`office.geminiModels`는 페이지가 시작할 때 지웁니다.)
- 프록시가 Firebase `accounts:lookup`으로 토큰을 검증하고 **허용된 4개 UID만** 통과시킵니다(무인증 401, 비허용 403). 계정별로 **분당 20회 · 하루 200회**(KST 기준) 제한을 세고, 초과하면 `429`를 돌려줍니다.
- 호출: `POST /api/gemini` — 클라이언트는 Gemini `contents`/`systemInstruction`/`generationConfig`를 그대로 보내고 `model`만 지정합니다. 프록시는 요청 모델이 없으면 `gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.5-flash-lite` 순서로 시도하고, 모델이 없거나 종료(`404`)면 다음 모델로 넘어갑니다. 응답에는 `meta: { model, tokens, estimatedUsd, dailyCount, dailyLimit, perMinuteUsed }`가 붙습니다.
- 응답이 느릴 때: 모델별로 45초(v43.5, `gemini-4-hydrogen`이 15~25초대라 넉넉히)를 넘기면 브라우저가 그 시도를 끊고 다음 모델(`gemini-3.8-flash` → `gemini-3.5-flash-lite`)로 넘어갑니다. 마지막에 성공한 모델은 기억해 같은 모델을 앞에서 이미 건너뛰었을 때만 예비로 붙입니다. 응답을 기다리는 동안 채팅창 위에 `제미나이에게 묻는 중이에요…`가 표시됩니다.
- 사용량: `GET /api/usage`로 오늘(KST) **AI 호출 수 · 토큰 · 예상 비용(USD) · 잔여 일일 한도**를 조회해 현황 탭 **AI 사용량** 카드와 `⚙ 설정`에 표시합니다(로그인 직후, 60초마다, AI 호출 직후 갱신). 카드 아래에는 **모델별 오늘 호출 수·예상 비용**도 함께 나옵니다(`gemini-3.8-flash`, `gpt-6-luna` 등).
- 3단계(GPT 총괄 팀장)까지 반영: `callProxyOpenAI()`를 화면에서 실제로 사용합니다. 4단계 자동 지시·중복 방지(`dedupeKey`)는 아직 없습니다.
- 예상 비용은 프록시의 단가 표 기반 근사치이며 실제 청구액과 다를 수 있습니다.

### 일정 캘린더 (현황 탭)

- 월 단위 달력. `◀` `▶`로 달 이동, **오늘** 버튼으로 이번 달(오늘 선택)로 복귀.
- 일정이 있는 날에는 구분별 색 점이 보입니다 — **개인·캠핑(코랄) / 가게·위니드(블루) / 알림·리마인더(그린)**.
- 날짜를 누르면 달력 아래에 **그 날의 일정 목록**이 나오고, `＋ 일정 추가` 폼에서 날짜·시간(선택)·제목·구분·메모를 넣어 저장합니다.
- 일정은 `office/events/{id}`에 저장되어 두 기기에 실시간으로 반영되며, 각 항목의 `✕`로 삭제합니다.
- 달력 아래 **다가오는 일정**에 오늘부터 가까운 6건이 날짜순으로 나옵니다(누르면 해당 날짜로 이동).

- **로그인 잠금**: 계정으로 로그인하지 않으면 내용이 보이지 않습니다. 로그인은 이 기기에 유지되어 새로고침해도 이어집니다. 헤더·⚙ 설정의 **로그아웃**으로 해제합니다.
- **실시간**: Firebase `onValue` 구독으로 새로고침 없이 갱신됩니다. 상단에 연결 상태가 표시됩니다.

### 사용량 (사용량 탭)

**AI 사용량·비용(v24)**: 이 탭과 ⚙ 설정에는 Cloudflare 프록시 `GET /api/usage`를 읽어 **오늘**과 **이번 달**의 AI 호출 수·입력/출력 토큰·모델별 기록을 보여 줍니다. 비용은 단가표 기반 **추정**이며 화면에 "단가표 기반 추정 비용(실제 청구액과 다를 수 있음)"이라고 적혀 있습니다. 이번 달 예산(`$3.00`)과 남은 금액, 팀 전체 이번 달 합계도 함께 나옵니다. 한도(분당 20 · 일일 200 · 월 3,000회 · 월 $3)는 Worker의 Durable Object 원자적 카운터가 호출 전에 정확히 막습니다.

피클 앱의 **실제 일일 사용량(%)은 시스템상 자동으로 읽어올 수 없습니다.** 그래서 이 탭은 두 가지를 따로 보여 줍니다.

1. **새벽 4시 초기화 카운트다운** — 다음 **KST 04:00**까지 남은 시간을 1초마다 갱신합니다(브라우저 시간대와 무관하게 계산). 아래 막대는 오늘 사용량 기간이 얼마나 지났는지를 보여 줍니다.
2. **피클별 카드(엣셈 · 위닛)**
   - **오늘 활동 자동 집계**: 오늘 **새벽 4시 이후** 이 비서실 데이터로 센 숫자입니다.
     - `대화` = `/office/chat`에 그 피클 이름으로 남은 메시지 수
     - `업무` = `/office/tasks`에서 그 피클(또는 공동) 담당으로 **오늘 만든 업무 + 오늘 완료한 업무**(중복 없이)
     - `메모` = `/office/memos`에서 그 피클이 **오늘 쓴 메모 + 오늘 확인한 메모**(중복 없이)
   - **남은 사용량 직접 기록**: 앱의 `내 피클 → 일일 사용량 한도`에서 본 %를 슬라이더나 숫자로 넣고 한 줄 메모와 함께 **저장**하면 `/office/usage/{main|shop}`에 저장되어 **두 기기에 실시간으로 공유**됩니다. 마지막 기록 시각과 기록한 역할이 표시되고, 6시간이 넘으면 `오래된 기록`으로 표시됩니다.

업무 보드에서 단계를 옮기면 `updatedAt`·`updatedBy`, 완료로 옮길 때 `doneAt`이 기록되고, 메모를 확인하면 `doneAt`·`doneBy`가 기록됩니다. 이 값이 위 활동 집계에 쓰입니다(그래서 이 기능을 넣기 전에 완료된 업무는 오늘 활동에 세지 않습니다).

### 위닛 독립 모니터링 (사용량 탭 · v28)

가게 서브폰(위닛)이 **AI를 부르지 않고** 돌리는 자동 감시의 기록을 보여 줍니다. 표준 스크립트는 `tools/weneed-monitor/`에 있습니다.

- **모니터링 실행 횟수**(위닛 스크립트): 오늘 총 실행 · 무변화 · 변화 감지 · 오류, 그리고 누적 실행·중복 차단. `aiCalls`는 항상 0입니다.
- **AI 호출 횟수**(프록시 원장): OpenAI · Gemini를 따로 셉니다. 모니터링 실행은 이 숫자에 **들어가지 않습니다**.
- 변화·오류는 `monitorReports`에 `reportedToGpt:false`로 먼저 저장되고, GPT가 정상일 때(프록시 사용량 조회 성공 · `@GPT` 호출 · `지금 GPT가 취합` 버튼) **한 번에 모아 요약**한 뒤 `reportedToGpt:true`로 바꿉니다.
- 취합에 실패하면(한도 초과·응답 오류) 결과를 **그대로 두고** 점점 간격을 늘려 다시 시도합니다(2분 → 5분 → 15분 → 30분, 최대 4회. 그 뒤에는 버튼으로 직접).

## 데이터 구조

```
office
├─ config
│   └─ createdAt, note   # 처음 만들 때 남긴 메모
├─ briefing
│   └─ today          # { date, title, text|items, updatedAt, updatedBy }  (v27 규칙부터 허용 계정 4개 쓰기 가능 · 없으면 최근 메모로 대체)
├─ cashnote           # v43.0 · 캐시노트 매출 입금 예정 { date, label, amount, formatted, source, updatedAt }
│                     # 쓰기는 메인 계정 2개만, 읽기는 로그인한 허용 계정 6개
├─ rewards            # v43.1 · 🎁 적립금 (1번 폰/2번 폰 분리, 비밀번호·인증정보 없음)
│   ├─ phones         # { p1: { label: "1번 폰 (본인)" }, p2: { label: "2번 폰 (가족)" } }
│   ├─ sites          # { {siteId}: { id, name, url, cashoutMin, referralNote, note,
│   │                 #     p1|p2: { joined, balance, myCode, usedCode, lastChecked: YYYY-MM-DD } } }
│   ├─ links          # { {pushId}: { title, url, addedBy: main|shop|minit|muse, at, done, note } }
│   ├─ reminder       # { intervalDays: 5, lastCheckedAt, nextCheckAt }
│   └─ updatedAt, updatedBy   # 쓰기·읽기 모두 로그인한 허용 계정 6개
├─ status
│   ├─ main           # { state, message, at }
│   └─ shop           # { state, message, at }
├─ tasks
│   └─ {id}           # { title, owner: main|shop|both, col: todo|doing|done, note, at, updatedAt, updatedBy, doneAt }
├─ memos
│   └─ {id}           # { text, author: main|shop, at, done, doneAt, doneBy }
├─ events
│   └─ {id}           # { date: YYYY-MM-DD, time: HH:MM|빈값, title, category: personal|shop|reminder, note, at, author }
├─ usage
│   ├─ main           # { percent: 0~100, note, at, by: main|shop }
│   └─ shop
├─ chat
│   └─ {id}           # { sender: main|shop|main_pickle|gemini|gpt, senderName, text, mentions, at, source: user|pickle|ai }
├─ monitorStats        # 위닛 모니터 실행 통계 (total · byDay · byMonitor · lastRun · lastError · aiCalls: 0)
├─ monitorReports
│   └─ {id}           # { monitorId, target, summary, stateHash, dedupeKey, reportedToGpt, errorCode, at, source: wineed-monitor }
└─ gptMemory           # GPT 장기기억 (v36 UI · v35 규칙부터 허용 계정 4개 읽기/쓰기)
    ├─ profile         # { callStyle, approvalPolicy, roles{main,shop,gemini,gpt} }
    ├─ rules/{ruleId}  # { grade: S|A|B, approved, archived, text, source, topic, count, createdAt, updatedAt }  ← ruleId 단위로만 쓰기
    ├─ lessons/{id}    # { grade: B, approved: false, text, topic, count, source: gpt_candidate, archived }
    ├─ examples/{id}   # 성공 사례 저장소
    ├─ feedback/{id}   # 대표 수정·피드백에서 자동 기록된 B 후보
    ├─ summaries/{id}  # 업무 이력 요약
    └─ meta            # { schemaVersion, grades{S,A,B}, createdAt, updatedAt }
```

`source`는 `user`(사람이 보낸 메시지) / `pickle`(5분 감시가 단 답글) / `ai`(제미나이·GPT 답변)입니다. `mentions`는 본문의 `@멘션` 목록이고, `@gpt`처럼 소문자로 써도 `GPT`로 맞춥니다.

`source`는 `user`(사람이 보낸 메시지) / `pickle`(5분 감시가 단 답글) / `ai`(제미나이 답변)입니다. `mentions`는 본문의 `@멘션` 목록입니다.

## 다른 기기(가게 피클)에서 붙는 방법

1. 같은 페이지를 열고 `shop@pickle.office` 계정으로 로그인합니다.
2. 역할이 자동으로 **가게 피클**로 잡히고, 메모 작성자가 그 역할로 기록됩니다.
3. 이후 상태·업무·메모 변경이 양쪽에 실시간으로 반영됩니다.

프로그램에서 직접 붙일 때는 `assets/firebase-config.js`의 설정값을 쓰고, **이메일/비밀번호로 로그인**한 뒤 읽고 씁니다. 데이터베이스 규칙이 허용된 네 계정(메인 2 · 가게 2)의 UID만 통과시키며, 익명 로그인은 꺼져 있습니다.

```js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
await signInWithEmailAndPassword(auth, "shop@pickle.office", process.env.OFFICE_PW);

const db = getDatabase(app);

await set(ref(db, "office/status/shop"), { state: "작업중", message: "재료 정리 중", at: Date.now() });
onValue(ref(db, "office/status/main"), (snap) => console.log(snap.val()));
```

REST는 두 단계입니다. 먼저 `accounts:signInWithPassword`로 ID 토큰을 받고, 그 토큰을 `?auth=ID_TOKEN`에 붙입니다(1시간 유효).

```bash
curl -X POST \
  "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"shop@pickle.office","password":"...","returnSecureToken":true}'
```

## 보안에 대해

- Firebase 웹 설정값(`apiKey`, `databaseURL` 등)은 공개되어도 되는 값이며, 이 저장소에도 그대로 들어 있습니다.
- 데이터 접근은 Realtime Database 규칙으로 제어됩니다. 최상위 `.read` 는
  `auth != null && (auth.uid === '<메인 UID 2개>' || auth.uid === '<가게 UID 2개>')` 이고, **쓰기는 경로별로만** 허용합니다(루트 `.write` 없음).
  **허용된 계정으로 로그인한 사용자만** 읽고 쓸 수 있으며, 그 밖의 요청은 `Permission denied` 입니다.
- **삭제 보호(v24)**: `assignedBy: "gpt"` 업무는 지울 수 없고 `archived: true`(보관)만 됩니다. AI 발화(`source: ai`/`pickle`, `sender: gpt`/`gemini`)도 지울 수 없어 대화 이력이 남습니다. `assignedBy`·`source` 값은 한 번 정해지면 바꿀 수 없어 우회할 수 없습니다. 일반 업무·사람이 쓴 채팅·메모·일정은 예전처럼 만들기·수정·삭제가 모두 됩니다.
- 익명 로그인은 사용 중지되어 있습니다. 계정은 Firebase 콘솔에서만 만들 수 있습니다.
- 비밀번호는 저장소·페이지·README 어디에도 두지 않습니다. 분실하면 Firebase 콘솔 → Authentication → 사용자에서 새 비밀번호를 정합니다.
- 무료 Spark 요금제 범위(동시 연결 100, 저장 1GB, 전송 10GB/월) 안에서 동작합니다.

## 고칠 때 주의

`index.html`이 불러오는 `assets/style.css`, `assets/app.js`에는 `?v=` 숫자가 붙어 있습니다. 파일을 고친 뒤에는 이 숫자를 올려 주세요(지금은 `?v=38`). GitHub Pages가 파일을 10분가량 캐시하므로, 숫자를 올리지 않으면 이전 파일이 그대로 보일 수 있습니다. `assets/app.js`가 불러오는 `firebase-config.js`의 `?v=`도 같은 숫자로 맞춰 주세요.

## 로컬에서 보기

`index.html`을 직접 열면 ES 모듈·로그인이 동작하지 않습니다. 간단한 정적 서버로 열어 주세요.

```bash
python3 -m http.server 8000    # http://localhost:8000
```

(`localhost`는 Firebase 승인 도메인에 기본 포함되어 있습니다.)

## 파일

```
index.html               화면 구조 (로그인 화면, 5개 알약 탭, 브리핑 카드, 오피스 맵, 모달)
assets/style.css         화이트·민트 16비트 톤 스타일
assets/app.js            Firebase 연동 및 화면 로직 (브리핑·맵·말풍선 포함)
assets/firebase-config.js Firebase 프로젝트 설정 + 계정별 역할 표
assets/office-map-mint.png / .webp  5인 오픈 오피스 맵 (1100px, WebP 우선)
assets/char-gpt.png      총괄 팀장 GPT (왕관·정장)
assets/char-gemini.png   제미나이 (연구원 가운·태블릿)
assets/char-etssem.png   엣셈 (빨간 재킷·펜과 수첩)
assets/char-weneed.png   위닛 (파란 앞치마·커피)
assets/char-minit.png    미닛 (민트 베레모·코랄 재킷·선물 상자)
assets/face-*.png        팀 현황판·대화방 얼굴 크롭 (192×192, 미닛 포함 5인)
assets/office-hero.png   로그인/히어로 예비 일러스트 (v40에서 5인 오픈 오피스로 교체)
assets/room.svg          예전 방 일러스트 (미사용)
assets/favicon.svg
```
