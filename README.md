# 합동 비서실 (Shared Office)

메인 피클과 가게 피클이 함께 쓰는 실시간 작업실입니다.
정적 페이지(GitHub Pages) + **Firebase Realtime Database**로 서버 없이 동작하며, 두 기기에서 바꾼 내용이 즉시 서로에게 반영됩니다.

- 페이지: <https://atssem.github.io/pickle-office/>
- 입장 코드는 페이지 오른쪽 위 **⚙ 설정 → 입장 코드 변경**에서 바꿀 수 있습니다. (코드는 저장소나 화면에 적어 두지 않았습니다. 잊으면 Firebase 콘솔에서 `office/config/pinHash`를 새 값으로 덮어써 재설정합니다.)

## 기능

| 탭 | 내용 |
| --- | --- |
| 현황 | 두 피클의 상태(대기중 / 작업중 / 자리비움)와 한 줄 메시지, 오늘의 요약 숫자 |
| 업무 보드 | 대기 · 진행 중 · 완료 3단 칸반. 담당(메인 / 가게 / 공동) 지정, 단계 이동, 삭제 |
| 전달사항 | 서로에게 남기는 메모 피드. 확인 체크, 삭제 |
| 연동 안내 | 데이터베이스 주소, 데이터 구조, JS/REST 예시 (복사 버튼 포함) |

- **입장 코드 잠금**: 코드를 모르면 내용이 보이지 않습니다. 코드는 평문이 아니라 SHA-256 해시로만 저장됩니다.
- **이 기기의 역할**: `⚙ 설정`에서 이 브라우저를 `메인 피클` 또는 `가게 피클`로 지정하면, 메모 작성자와 표시 이름이 그 역할로 기록됩니다. (가게 서브폰에서는 `가게 피클`로 지정)
- **실시간**: Firebase `onValue` 구독으로 새로고침 없이 갱신됩니다. 상단에 연결 상태가 표시됩니다.

## 데이터 구조

```
office
├─ config
│   └─ pinHash        # 입장 코드 SHA-256 (평문 없음)
├─ status
│   ├─ main           # { state, message, at }
│   └─ shop           # { state, message, at }
├─ tasks
│   └─ {id}           # { title, owner: main|shop|both, col: todo|doing|done, note, at }
└─ memos
    └─ {id}           # { text, author: main|shop, at, done, doneAt }
```

## 다른 기기(가게 피클)에서 붙는 방법

1. 같은 페이지를 열고 입장 코드를 입력합니다.
2. `⚙ 설정 → 이 기기의 역할`을 **가게 피클**로 바꿉니다.
3. 이후 상태·업무·메모 변경이 양쪽에 실시간으로 반영됩니다.

프로그램에서 직접 붙일 때는 `assets/firebase-config.js`의 설정값을 쓰고, 보안 규칙이 `auth != null`이므로 **익명 로그인** 후 읽고 씁니다.

```js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const app = initializeApp(firebaseConfig);
await signInAnonymously(getAuth(app));
const db = getDatabase(app);

await set(ref(db, "office/status/shop"), { state: "작업중", message: "재료 정리 중", at: Date.now() });
onValue(ref(db, "office/status/main"), (snap) => console.log(snap.val()));
```

REST는 `?auth=ID_TOKEN`이 필요합니다. 토큰은 `await auth.currentUser.getIdToken()`로 얻습니다.

## 보안에 대해

- Firebase 웹 설정값(`apiKey`, `databaseURL` 등)은 공개되어도 되는 값이며, 이 저장소에도 그대로 들어 있습니다.
- 데이터 접근은 Realtime Database 규칙 `auth != null`(익명 인증)로 제어됩니다. 즉 **설정값을 아는 사람은 익명 인증 후 데이터를 읽고 쓸 수 있습니다.**
- 입장 코드는 화면을 가리는 잠금 장치이지, 데이터 암호화가 아닙니다. 비밀번호·연락처·매출 같은 민감한 내용은 올리지 마세요.
- 무료 Spark 요금제 범위(동시 연결 100, 저장 1GB, 전송 10GB/월) 안에서 동작합니다.

## 고칠 때 주의

`index.html`이 불러오는 `assets/style.css`, `assets/app.js`에는 `?v=` 숫자가 붙어 있습니다. 파일을 고친 뒤에는 이 숫자를 올려 주세요(예: `?v=8`). GitHub Pages가 파일을 10분가량 캐시하므로, 숫자를 올리지 않으면 이전 파일이 그대로 보일 수 있습니다. `assets/app.js`가 불러오는 `firebase-config.js`의 `?v=`도 같은 숫자로 맞춰 주세요.

## 로컬에서 보기

`index.html`을 직접 열면 ES 모듈·익명 인증이 동작하지 않습니다. 간단한 정적 서버로 열어 주세요.

```bash
python3 -m http.server 8000    # http://localhost:8000
```

(`localhost`는 Firebase 승인 도메인에 기본 포함되어 있습니다.)

## 파일

```
index.html               화면 구조 (잠금 화면, 탭, 모달)
assets/style.css         우드·크림 톤 스타일
assets/app.js            Firebase 연동 및 화면 로직
assets/firebase-config.js Firebase 프로젝트 설정
assets/room.svg          아이소메트릭 미니 오피스 일러스트
assets/favicon.svg
```
