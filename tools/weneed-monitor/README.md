# weneed-monitor — 위닛 독립 모니터 규격 v1.0.0

가게 피클(위닛, `@winis9`)이 **AI 없이** 스스로 돌리는 감시 스크립트입니다.
OpenAI·Gemini·Cloudflare Worker를 **한 번도 부르지 않고**, 감시 대상과 Firebase Realtime Database만 오갑니다.
그래서 GPT가 멈추거나 한도에 걸려도, 이 모니터는 계속 돕니다.

```
┌──────────────┐   ① 읽기    ┌──────────┐   ② 해시 비교    ┌─────────────────────┐
│ 감시 대상     │ ─────────▶ │ 스크립트  │ ─────────────▶ │ Firebase /office     │
│ (HTTP/명령)  │             │ (이 파일) │   변화 없음: 카운터  │  monitorStats  (통계)│
└──────────────┘             └──────────┘   변화 있음: 리포트  │  monitorReports(변화)│
                                   │                          └─────────────────────┘
                                   └── ③ 실패하면 로컬 outbox(.state/outbox) → 다음 실행 때 재전송
```

## 1. 설치·실행

Node.js 18 이상만 있으면 됩니다. **npm install 필요 없음**(외부 패키지 0개).

```bash
cd tools/weneed-monitor
cp monitor.config.example.json monitor.config.json   # 대상 수정
chmod +x check.sh

# 자격 증명은 환경변수로만 넘긴다 (파일·git에 절대 적지 않는다)
export OFFICE_EMAIL='가게 계정 이메일'
export OFFICE_PASSWORD='가게 계정 비밀번호'
./check.sh                 # 한 번 실행
./check.sh --json          # 결과를 JSON으로 (스케줄러·로그 수집용)
./check.sh --target wineed-notice
```

정기 실행은 OS 스케줄러나 위닛 쪽 scheduled action에서 `check.sh`를 부르면 됩니다.

| 대상 | 권장 주기 |
| --- | --- |
| 외부 사이트(공지·예약 페이지) | 1~2시간 또는 하루 1회 |
| 가벼운 보드/상태 조회 | 5분 |

`scheduleMinutes`는 대상별 권장 주기이고, 스크립트 자체는 호출될 때 한 번 돕니다(자체 루프·무한 대기 없음).

## 2. 설정 파일

```jsonc
{
  "version": 1,
  "office": { "root": "office", "databaseURL": "...", "apiKey": "..." },  // 생략 시 위니드 모두의 오피스 기본값
  "defaults": { "timeoutMs": 15000, "cooldownMinutes": 360, "scheduleMinutes": 60 },
  "targets": [
    {
      "id": "wineed-notice",              // 영문·숫자·-_: 리포트 키에 쓰인다
      "name": "위니드 공지 페이지",
      "type": "http",                     // http | command
      "url": "https://...",
      "method": "GET",
      "headers": { "Accept-Language": "ko" },
      "scheduleMinutes": 120,
      "cooldownMinutes": 360,             // 같은 변화 재보고 차단 시간
      "extract": { "type": "json", "path": "data.items", "pluck": "name" }
    },
    {
      "id": "wineed-board",
      "name": "가게 업무 보드",
      "type": "command",                  // 셸 명령의 stdout 을 읽는다 (SPA·로그인 페이지를 curl+파서로 다룰 때)
      "command": "sh",
      "args": ["-c", "curl -s ..."],
      "scheduleMinutes": 5,
      "extract": { "type": "text" }
    }
  ]
}
```

### extract (읽은 내용을 '비교할 상태'로 줄이기)

| type | 설명 |
| --- | --- |
| `text` | 공백 정리 후 앞부분(기본 2000자) |
| `html` | 태그·스크립트 제거 후 텍스트 |
| `json` | `path`(점 표기, `a.b.0.c`)로 값 추출, `pluck`으로 배열에서 필드만 |
| `regex` | `pattern`(+`flags`, `group`) 첫 일치 |

추출 결과를 SHA-256(16자)으로 해시해 이전 실행과 비교합니다. **해시가 같으면 AI도, GPT도 부르지 않고 무변화 카운터만 +1** 합니다.

## 3. Firebase 스키마

### `/office/monitorStats` — 실행 통계 (AI 호출과 분리)

```jsonc
{
  "version": 2,
  "updatedAt": 1796800000000,
  "aiCalls": 0,                       // 이 모니터는 AI를 부르지 않는다 (항상 0)
  "total":  { "runs": 120, "unchanged": 116, "changed": 3, "errors": 1,
              "duplicatesBlocked": 0, "queued": 0, "flushed": 0, "aiCalls": 0 },
  "byDay":  { "2026-12-09": { "runs": 10, "unchanged": 10, "changed": 0, "errors": 0, "aiCalls": 0 } },
  "byMonitor": { "wineed-notice": { "runs": 20, "unchanged": 19, "changed": 1, "errors": 0, "aiCalls": 0 } },
  "dedupe": { "mon:wineed-notice:ab12...": 1796790000000 },   // 30일 보관
  "lastRun": { "at": 1796800000000, "runId": "2026-12-09-1a2b3c4d", "targets": 1,
               "unchanged": 1, "changed": 0, "errors": 0, "aiCalls": 0, "durationMs": 320 },
  "lastError": { "at": ..., "errorCode": "RATE_LIMITED", "errorMessage": "...", "monitorId": "wineed-notice" }
}
```

- 쓰기는 **ETag 낙관적 동시성**으로 합니다(읽고-고치고-쓰기, 충돌 시 최대 3회). 두 기기가 동시에 써도 카운터가 사라지지 않습니다.

### `/office/monitorReports/{id}` — 변화·오류 리포트

```jsonc
{
  "monitorId": "wineed-notice",
  "target": "위니드 공지 페이지",
  "title": "위니드 공지 페이지 변화 감지",
  "summary": "위니드 공지 페이지: 3f2a1c → 9b77e0 · 신메뉴 출시 안내",
  "stateHash": "9b77e0...", "prevHash": "3f2a1c...",
  "dedupeKey": "mon:wineed-notice:9b77e0...",
  "status": "new",
  "reportedToGpt": false,        // ★ GPT가 아직 안 가져감. GPT가 정상일 때 읽어서 요약하고 true 로 바꾼다
  "detectedAt": 1796800000000,
  "at": 1796800000000,
  "source": "wineed-monitor",
  "reportedByUid": "THLIGvWsOkctc4zW4REAn9GoESC2",
  "url": "https://..."
}
```

- 변화가 나면 **Firebase에 먼저 저장**(`reportedToGpt:false`)합니다. 저장이 성공해야 로컬 상태 해시를 갱신하므로, 저장 실패 시 다음 실행에서 다시 시도됩니다.
- 오류도 같은 경로에 `status:"error"`, `errorCode`, `errorMessage`로 남깁니다(쿨다운 안에서 같은 오류는 한 번만).

### 보안 규칙 (v26)

`office/monitorStats`, `office/monitorReports/{id}` 쓰기는 허용된 4개 UID(메인 2 + 가게 2)만 가능합니다.
루트 `.write`는 여전히 `false`이고 경로별로만 열려 있습니다. (`cloudflare-worker/pickle-office-proxy/rules/pickle-office-rules-v26.json`)

## 4. 오류 처리 — 재시도하지 않는다

| errorCode | 언제 | 할 일 |
| --- | --- | --- |
| `CAPTCHA` | 캡차·봇 차단 문구 감지 | 사람이 한 번 열어 확인. 스크립트는 멈춤 |
| `LOGIN_EXPIRED` | 401, 로그인 필요/세션 만료 문구 | 비밀번호/세션 갱신 |
| `FORBIDDEN` | 403 | 접근 권한 확인 |
| `RATE_LIMITED` | 429 | 다음 주기까지 대기 |
| `NETWORK` | 연결 실패·타임아웃 | 네트워크 확인 후 다음 실행 |
| `PARSE_ERROR` | 추출 경로·정규식 불일치 | extract 설정 수정 |
| `COMMAND_FAILED` | command 대상 실패 | 명령 확인 |

- **한 번 시도하고 즉시 중단**합니다. 같은 실행 안에서 재시도 루프를 돌지 않습니다.
- Firebase 인증 자체가 401이면 refresh token으로 1회 갱신 → 실패 시 1회 재로그인 → 그래도 실패하면 `LOGIN_EXPIRED`로 기록하고 끝냅니다.
- 오류 원인은 `monitorStats.lastError` + `monitorReports`에 `at`과 함께 남습니다.

## 5. ID 토큰 자동 갱신 (가게 서브폰 환경 대응)

- 로그인 결과의 `refreshToken`을 `.state/auth.json`(권한 600)에 보관합니다.
- 토큰 만료 2분 전부터 **자동 refresh**(`securetoken.googleapis.com`).
- refresh가 거부되면(비밀번호 변경 등) `OFFICE_EMAIL`/`OFFICE_PASSWORD`로 **1회 재로그인**.
- 비밀번호는 파일·로그에 남기지 않습니다.

## 6. 네트워크 단절 시 (누락 0 · 중복 0)

1. Firebase 저장 실패 → `.state/outbox/<id>.json`에 보관, `monitorStats`의 `queued` +1.
2. 다음 실행 시작 때 outbox를 순서대로 재전송, 성공하면 파일 삭제·`flushed` +1.
3. 리포트 id가 `대상-상태해시-시각`으로 고정되어 **같은 리포트를 다시 보내도 한 건**입니다(PUT 멱등).
4. 재전송도 실패하면 남은 파일은 그대로 두고 이번 실행에서는 더 시도하지 않습니다.

## 7. AI 미의존 증명

- 코드에 `openai`, `generativelanguage`, `workers.dev`, `pickle-office-proxy` 주소가 없습니다.
- 실행 결과의 `hosts`에 실제로 접속한 호스트가 나옵니다 — 감시 대상과 `*.firebasedatabase.app` 뿐이어야 합니다.
- `MONITOR_BLOCK_HOSTS=pickle-office-proxy.atssem.workers.dev,api.openai.com,generativelanguage.googleapis.com` 로 실행해도 결과가 같습니다(부르지 않으므로 차단할 것도 없음).

## 8. 한계

- **SPA(자바스크립트 렌더링) 페이지**는 순수 HTTP로 값이 안 보일 수 있습니다. `command` 타깃으로 공개 JSON API나 서버가 내려주는 데이터를 쓰는 편이 안전합니다.
- 로그인·캡차 뒤의 화면은 다루지 않습니다. 그런 대상은 `LOGIN_EXPIRED`/`CAPTCHA`로 기록하고 사람이 처리합니다.
- 값이 자주 흔들리는 페이지(조회수·시간 표시)는 `extract`로 **변화를 판단할 부분만** 잘라내야 합니다.
- 이 모니터는 **외부 실행을 하지 않습니다**. 예약·결제·주문·취소는 어떤 경우에도 하지 않습니다.

## 9. 테스트

```bash
node test/selftest.mjs      # 네트워크·Firebase 없이 29개 항목 점검
```

셀프테스트는 무변화 10회·변화 감지·dedupe·오류 5종·outbox 재전송(누락 0/중복 0)·통계 분리를 확인합니다.

## 10. (선택) Worker 중계 경로로 돌리기 — `/api/weneed-sync`

기본 모드(가게 계정으로 Firebase 직접 로그인)는 그대로입니다. 서브폰에 가게 계정 비밀번호를 두기 싫을 때만 아래 중계 경로를 씁니다.

- 준비: Worker 에 `WENEED_SYNC_TOKEN`(스크립트가 들고 다닐 키)과 `WENEED_FIREBASE_PASSWORD`(가게 계정 비밀번호, Worker 에만)를 등록합니다. 등록·동작 방식은 `cloudflare-worker/pickle-office-proxy/README.md` 의 **v28** 절 참고.
- 키는 환경변수로만: `export WENEED_SYNC_KEY='...'` (파일·git 에 적지 않습니다)
- 할 수 있는 일은 다섯 가지뿐입니다 — `health` · `get_state` · `report_monitor` · `update_task` · `post_chat`. Worker 가 `reportedBy: "shop"` · `reportedToGpt: false` 를 보정하고, `owner` 가 `shop` 인 업무만 고칩니다.

```bash
# 연결 확인(토큰 발급까지) — 비밀번호가 없으면 503 weneed_secret_missing
curl -sS -X POST "$WORKER/api/weneed-sync" -H "X-Weneed-Key: $WENEED_SYNC_KEY" \
  -H 'Content-Type: application/json' -d '{"action":"health"}'

# 변화 보고 (monitorReports PUT + monitorStats/{monitorId} PATCH)
curl -sS -X POST "$WORKER/api/weneed-sync" -H "X-Weneed-Key: $WENEED_SYNC_KEY" \
  -H 'Content-Type: application/json' -d '{"action":"report_monitor","payload":{"monitorId":"wineed-notice","report":{"title":"위니드 공지 변화","summary":"…","stateHash":"9b77e0"}}}'

# 채팅 한 줄
curl -sS -X POST "$WORKER/api/weneed-sync" -H "X-Weneed-Key: $WENEED_SYNC_KEY" \
  -H 'Content-Type: application/json' -d '{"action":"post_chat","payload":{"text":"공지 페이지에 신메뉴 안내가 올라왔어"}}'
```

- 중계 경로를 쓰면 §7 의 "AI 미의존" 은 **AI 호출 0회**라는 뜻으로만 유지됩니다(네트워크에 Worker 가 하나 늘어납니다). 그래서 기본값은 지금처럼 Firebase 직접 모드입니다.
- 이 경로는 스크립트 대신 무엇이든 부를 수 있으므로 키를 잃으면 바로 `wrangler secret put WENEED_SYNC_TOKEN` 으로 교체하세요.
