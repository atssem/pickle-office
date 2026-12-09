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

// 데이터베이스를 처음 만들 때 넣는 기본 입장 코드의 SHA-256 해시.
// (코드 원문은 저장소에 두지 않습니다. 화면 설정에서 바꾸면 이 값은 쓰이지 않습니다.)
export const DEFAULT_PIN_HASH =
  "352f9ca4af0253f9876527f4ce322c71729dc63539870e6d4a7a39990448b554";
