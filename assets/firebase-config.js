// Firebase 프로젝트: pickle-shared-office (Spark 무료 요금제)
// 이 값들은 공개되어도 되는 웹 앱 설정값입니다. (비밀 키가 아닙니다)
export const firebaseConfig = {
  apiKey: "AIzaSyAPRCuURJX3BsgjAoEH2rBXGlPH-GqZmyE",
  authDomain: "pickle-shared-office-2d0f0.firebaseapp.com",
  databaseURL: "https://pickle-shared-office-2d0f0-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "pickle-shared-office-2d0f0",
  storageBucket: "pickle-shared-office-2d0f0.firebasestorage.app",
  messagingSenderId: "232986846875",
  appId: "1:232986846875:web:3ad3dd031927c6a72d883e",
};

// 데이터는 모두 이 경로 아래에 저장됩니다.
export const OFFICE_ROOT = "office";

// 로그인 계정(UID)과 역할의 대응. 데이터베이스 규칙도 아래 UID만 허용합니다.
export const ROLE_BY_UID = {
  "8Qi6JL57l3N6Bhi3LC2Omp11E1E3": "main",  // 메인 피클 계정 1 (main@pickle.office)
  "WmlllhQz4JfsSNvpYMkK4nHZgz23": "main",  // 메인 피클 계정 2 (2026-12-09 추가)
  "THLIGvWsOkctc4zW4REAn9GoESC2": "shop",  // 가게 피클 계정 1 (shop@pickle.office · 위닛)
  "djf8sRKVALPd06jH42USrcRknoo2": "shop",  // 가게 피클 계정 2 (weneed@pickle.office · 위닛, 2026-12-09 추가)
  "LbRdyhQeYsTtuL1CDGvWdKhgTWk1": "minit", // 이벤트 피클 (minit@pickle.office · 미닛, 2026-12-10 추가)
  "EBPClefJTSZJ56E8PTDssOLz13U2": "muse",  // 쇼핑 피클 (muse@pickle.office · 뮤즈, 2026-12-10 추가)
};
