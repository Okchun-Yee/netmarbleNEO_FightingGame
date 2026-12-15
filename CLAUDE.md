# Project-F — Claude Code 작업 안내

웹 브라우저용 2D 대전 격투 게임입니다. three.js와 순수 JavaScript로 만들고, 제출본은 단일 HTML 파일입니다.
이 레포에서 진행하는 Claude Code 작업이 **개발 세션**입니다.

## 먼저 읽을 문서
1. `docs/개발_계획서.md` — 아키텍처, 마일스톤, 작업 목록, 우선순위
2. `docs/GDD.md` — 게임 기획 (조작, 콤보, 라운드, 적 AI, 튜토리얼)

두 문서의 원본은 Claude 프로젝트에 있고, 레포의 파일은 사본입니다. 기획을 바꿔야 하면 문서를 직접 고치지 말고 사용자에게 알려 주세요.

## 명령
- `npm run dev` — 개발 서버 (http://localhost:5173, 새로고침하면 다시 번들링)
- `npm run build` — `dist/index.html` 단일 파일 빌드

## 반드시 지킬 것
- **회사 리소스 공개 금지:** `resources/`(리소스팩), `dist/`(리소스가 base64로 들어간 빌드본), `private/`는 절대 커밋하지 않습니다. 리소스팩의 JSON(`*_anims.json`, `characters.json`, `vfx_sheets.json` 등)이나 이미지를 `src/`로 복사하지 않습니다. 이 레포는 공개 레포입니다.
- **리소스 사용:** 게임에 쓰는 리소스는 `src/data/resources.json`에 `resources/` 기준 경로로 등록하고 `src/render/resources.js`로 읽습니다. 등록하지 않은 파일은 개발 서버와 빌드 모두에서 읽히지 않습니다.
- **오프라인 실행:** CDN, 외부 폰트, 외부 API, 외부 사이트 이동, 팝업을 쓰지 않습니다. 외부 라이브러리는 three.js만 씁니다.
- **로직과 표현 분리:** 게임 로직은 60Hz 고정 주기, 2D(x, y) 좌표와 2D 판정 박스로만 처리합니다. 3D 모델은 결과를 보여 주기만 하고, 동작의 루트 이동은 무시합니다.
- **수치는 데이터로:** 기술 프레임, 데미지, 게이지, AI 성격은 `src/data/*.json`에 둡니다.
- **기존 프로젝트 코드 재사용 금지:** 전형 기간에 새로 작성한 코드만 씁니다.

## Git
- Git Flow: `main`(제출본) / `develop`(매일 플레이 가능 상태 유지) / `feature/*` / `release/*` / `hotfix/*`
- 세션이 `claude/*` 브랜치나 `main`에서 시작됐으면, 작업 전에 최신 `develop`에서 개발 계획서에 적힌 `feature/*` 브랜치를 만들어 옮긴 뒤 시작합니다.
- 커밋 메시지는 `feat:` `fix:` `docs:` `chore:` `refactor:` 접두어와 한국어 본문으로 씁니다.
- 커밋 전에 `git status`로 리소스 파일이 섞이지 않았는지 확인합니다.
