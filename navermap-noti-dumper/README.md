# 네이버지도 알림 덤퍼 (NaverMapNotiDumper)

차량용 태블릿에서 **네이버지도(`com.nhn.android.nmap`)** 알림의 `Notification.extras`·아이콘·RemoteViews(레이아웃 텍스트뷰/이미지)를 한 화면에서 덤프해 주는 초미니 Android 앱.

- PC 없이 태블릿에서 알림 접근 권한만 허용 → 모의주행 켜고 **지금 새로고침** → **복사하기/공유하기**.
- **인터넷 권한 없음** (`INTERNET` 미선언) — 외부 전송 원천 차단.
- `NotificationListenerService`로 **`com.nhn.android.nmap` 알림만** 필터링. 다른 앱 알림은 즉시 무시.
- 파일·DB 저장 없음. 메모리 최대 200건만 보관(같은 내용은 중복 제거).

## 화면

- 상단: `알림 접근 권한: ON / OFF` 배지, **알림 접근 설정 열기**
- 버튼: **지금 새로고침**(활성 알림 재스캔) · **복사하기** · **공유하기** · **지우기**
- 본문(모노스페이스 스크롤): 알림별
  - `key`, `postTime`, `isOngoing`, `category`, `channelId`, `groupKey`, flags 등
  - 주요 텍스트(title/text/bigText/subText/infoText/textLines)
  - smallIcon · largeIcon · `android.largeIcon` · `android.picture` 등 유무와 비트맵 크기
  - `extras` 전체 키 · 타입 · 값 (Bundle/배열/Icon/PendingIntent 등 안전 요약)
  - `contentView` / `bigContentView` / `headsUpContentView` — `mActions` 리플렉션 요약 + safe inflate로 TextView text / ImageView drawable 크기까지 best-effort

## 설치 및 사용

1. `NaverMapNotiDumper-debug.apk` 설치 (출처를 알 수 없는 앱 설치 허용)
2. 앱에서 **알림 접근 설정 열기** → 목록에서 "네이버지도 알림 덤퍼" 허용
3. 네이버지도 모의주행/실주행을 켜고 → 앱에서 **지금 새로고침** → **복사하기** 또는 **공유하기**

## 빌드

GitHub Actions (`Build NaverMapNotiDumper APK` 워크플로) — `workflow_dispatch` 또는 push 시 `assembleDebug` → 아티팩트 `NaverMapNotiDumper-debug`.

- minSdk 26 · targetSdk 34 · compileSdk 34 · Kotlin 2.0.21 · AGP 8.7.3 · Gradle 8.9
- 외부 라이브러리 없음(AndroidX 미사용)
