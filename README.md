# ICEPDF

아크로벳 리더 스타일의 Windows PDF 뷰어/에디터. 한글(HWPX)·Markdown 변환 내장.

## 기능

- **열기**: PDF·EPUB — 파일 연결(연결 프로그램으로 열기)·드래그드롭·Ctrl+O
- **EPUB 읽기**: 글자 크기(가−/가+)에 맞춰 쪽을 다시 나눔(읽던 위치 유지) · 목차 이동 · 링크 · 텍스트 선택/복사 · 인쇄. 읽기 전용(편집은 PDF 변환 후)
- **읽기 테마 (EPUB)**: 화이트 · 세피아 · 다크 — 툴바 "가" 버튼 또는 보기 → EPUB 읽기 테마. 색만 바꾸므로 쪽 나눔은 그대로, 인쇄·PDF 변환에는 원래 색으로 나감
- **읽기 글꼴 (EPUB)**: 툴바 글꼴 칸에서 이 PC에 설치된 한글 글꼴(바탕·맑은 고딕·나눔명조·마루 부리 등 추천 글꼴이 위에)로 본문을 바꿈. 열린 EPUB 전체에 적용되고 다음 실행에도 유지, 읽던 위치·밑줄은 새 쪽 나눔에서 다시 찾음. PDF 변환·인쇄에도 그 글꼴로 나감
- **읽던 곳 기억**: 다시 열면 마지막으로 보던 쪽부터(EPUB은 글자 크기까지 복원). EPUB은 파일 내용으로 알아보므로 옮기거나 이름을 바꿔도 이어진다
- **밑줄(형광펜)**: 글자를 드래그하면 위에 작은 막대가 뜸 — 색을 누르면 형광펜, 밑줄 모드 전환, 복사, 문장 카드. PDF는 주석으로 저장(칠한 원문 포함), **EPUB은 파일을 건드리지 않고** 앱 기록에 저장하며 글자 크기를 바꿔도 앞뒤 문맥으로 제자리를 찾는다. **쪽을 넘어 끌어도 밑줄 하나**(화면 위·아래 끝에 대면 자동 스크롤, 쪽 경계의 머리말·쪽 번호는 빠짐). 저장되는 글은 **진짜 줄바꿈(문단)만** 남는다 — EPUB은 책 원문을 그대로 찾아 쓰고(문단·띄어쓰기 원래대로, 예전 버전에서 그은 밑줄도 원문으로 보임), PDF는 줄 위치로 화면 줄바꿈을 잇는다(한글이 글자 단위로 잘린 줄은 붙여 씀). 복사(Ctrl+C·복사 버튼)·문장 카드도 같은 글
- **밑줄 모아보기**: 사이드바 "밑줄" 탭(Ctrl+Shift+U) — 쪽 순서 목록, 누르면 그 자리로 이동, 항목별 카드·복사·삭제, 전체 복사·Markdown 저장
- **문장 카드**: 고른 문장을 배경(사진 50종 — 종이·한지·전통 문양·칠판·도시 야경·서재·촛불·성운·오로라·유화·대나무 숲·물속 빛·동백꽃·매화 수묵·한옥 창호·풍등 등, 단색 4종)·글꼴·크기·정렬(왼쪽·가운데·오른쪽·양쪽)·글자색·비율(1:1/4:5/9:16)·출처(정렬·앞 줄표 "—" 켜고 끄기)를 골라 한 장의 PNG로 저장하거나 클립보드에 복사. 고른 꾸밈은 다음에도 기억
- **EPUB → PDF 변환**: 툴바 "PDF 변환" 또는 Ctrl+S — 현재 글자 크기 그대로 굽고 텍스트(검색·복사)·목차·링크 유지, 폰트 서브셋으로 용량 최소화. 끝나면 새 탭에서 열어 바로 편집 가능
- **찾기**: Ctrl+F — 전체 결과 강조·개수 표시, Enter/F3 다음 · Shift+Enter/Shift+F3 이전, 결과 위치로 스크롤. 선택한 한 줄 텍스트는 검색어로 자동 입력. 대소문자 무시
- **보기**: 연속 스크롤 / 그리드(Ctrl+G) / **슬라이드(한 장씩, F6 · Esc로 나가기)** / 한쪽·두쪽(표지 옵션, 표지=오른쪽) · 줌(Ctrl+휠/단축키)·폭맞춤·쪽맞춤 · 너비 조절 썸네일 사이드바
- **도구 숨기기/전체화면**: 툴바 오른쪽 버튼이나 Tab으로 도구 숨김(전체화면 아니어도) — 숨긴 동안 창 위쪽 끝에 마우스를 대면 잠깐 나타남 / Ctrl+L로 숨김+전체화면, Esc로 복귀
- **선명한 글자**: 쪽을 화면 픽셀 크기에 정확히 맞춰 그림(다시 줄이거나 늘리지 않음). 배율이 다른 모니터로 옮겨도 새로 그림
- **음악 컨트롤러 (Windows)**: 하단 ♪ 버튼 — 켜져 있는 음악 앱(Apple Music·YouTube Music 등)의 곡명·표지를 보고 재생/일시정지·이전/다음 곡. 켜진 앱이 없으면 설치된 음악 앱을 바로 실행. 켠 동안만 보조 프로세스가 돌고, 켠 상태는 다음 실행에도 기억
- **손도구**: 스페이스바를 누른 채 드래그하면 화면 이동(grab) — 슬라이드/스크롤 어디서나
- **텍스트 선택**: 드래그 선택 → Ctrl+C 복사
- **인쇄**: Ctrl+P — 한 화면에서 프린터·매수·컬러/흑백·양면·용지(A4·A3·A5·B5·Letter·Legal)·모아찍기(1·2·4·6·8쪽)·방향·범위를 고르면 미리보기(용지 비율·흑백·양면 앞뒤)에 바로 반영되고, [인쇄]로 그 설정 그대로 보냄. 프린터 드라이버 세부 설정은 [고급 설정...]. 프린터·색·양면·용지는 다음에도 기억
- **OCR**: 인식 결과를 페이지 위 **선택 가능한 투명 텍스트 레이어**로 깔아 아크로벳처럼 드래그·복사. 현재 페이지/범위(예: 1-5,8)/전체 선택 가능 (kor+eng)
- **형광펜 / 지우개**: 5색 각진 형광펜·밑줄, 지우개로 형광펜·이미지 클릭 삭제 (EPUB은 밑줄 삭제)
- **이미지 삽입/편집**: 원본 비율 유지 배치, 이동·리사이즈(Shift=비율)·자유 회전·좌우/상하 반전 (일러스트식 커서)
- **페이지 편집**: 빈 페이지/다른 PDF 삽입, 페이지 삭제 (Del키, 썸네일/그리드 우클릭)
- **책갈피**: Ctrl+B 추가, 트리 편집, PDF outline 저장 → 아크로벳에서 목차로 보임
- **변환/내보내기**:
  - **Markdown(.md)** — 텍스트+표, 이미지는 `.assets` 폴더로
  - **한글(.hwpx)** — 표는 실제 HWP 표, 이미지는 임베드. 이미지·텍스트를 순서대로 추출하므로 원본 레이아웃(정확한 위치)은 유지되지 않음(내보내기 전 안내 팝업)
  - **이미지(폴더)** — 각 페이지를 PNG로 저장 (레이아웃을 그대로 보려면 이 방식)
- **보기 방식**: 한쪽/두쪽(표지는 오른쪽 단독), 그리드(최대 2배 확대), 슬라이드(한 장씩 — 도구 사용 가능)

## 단축키

| 키 | 동작 |
|---|---|
| Ctrl+O / Ctrl+S / Ctrl+Shift+S | 열기 / 저장(EPUB은 PDF로 변환) / 다른 이름으로 저장 |
| Ctrl+F | 찾기 (Enter·F3 다음 / Shift+Enter·Shift+F3 이전 / Esc 닫기) |
| Ctrl+B | 현재 페이지 책갈피 추가 |
| Ctrl+C | 선택 텍스트 복사 |
| Ctrl+= / Ctrl+- / Ctrl+0 | 확대 / 축소 / 폭 맞춤 |
| Ctrl+G | 그리드 보기 전환 |
| F6 (또는 Ctrl+Shift+P) | 슬라이드 보기 전환 (Esc로 나가기) |
| F4 | 사이드바 전환 |
| Ctrl+Shift+U | 밑줄 모아보기 |
| Tab | 도구 숨기기/보이기 (쪽 번호 입력칸에서도) |
| PageUp / PageDown | 화면 단위 스크롤 (슬라이드 보기에서는 페이지 이동) |

## 개발

```bash
npm install
npm run dev        # 개발 모드
npm run spike      # mupdf 엔진 API 검증 (15항목)
npm run build      # 프로덕션 빌드
npx tsx tests/convert.test.mts # 변환 검증 — 이미지 임베드/표 (#10/#12)
node tests/smoke.mjs           # e2e 스모크 — 기본 편집 (빌드 후)
node tests/smoke2.mjs          # e2e — v0.2 기능 (썸네일/네비/스프레드/지우개/이미지)
node tests/fileopen.mjs        # e2e — 파일 연결 열기 (#1)
node tests/korean-convert.mjs  # 한국어 변환 품질 검증
node spike/make-sample-epub.mjs   # 테스트용 samples/sample.epub 생성 (한글 3장·중첩 목차·링크)
npx tsx tests/doc-kind.test.mts   # PDF/EPUB 판별·글자 크기·리플로우 후 쪽 위치
npx tsx tests/find.test.mts       # 찾기 결과 탐색·순환·상태 문구
npx tsx tests/finder.test.mts     # 찾기 경합 — 검색 도중 Enter·문서 변경·탭 전환·Ctrl+F
npx tsx tests/store-tabs.test.mts # 비동기 결과가 시작한 문서 탭에만 반영되는지
npx tsx tests/epub-engine.test.mts # EPUB 열기·목차·구간 검색·EPUB→PDF 변환(실제 mupdf)
node tests/smoke-find.mjs      # e2e — Ctrl+F 실제 키 입력 (빌드 후)
node tests/smoke-epub.mjs      # e2e — EPUB 읽기·글자 크기·목차·PDF 변환·Markdown 내보내기 (빌드 후)
npx tsx tests/version.test.mts    # 새 버전 알림 — 버전 비교·GitHub 응답 검증
npx tsx tests/anchor.test.mts     # EPUB 밑줄 위치(텍스트 앵커) — 재배치·중복 문구·쪽 경계
npx tsx tests/reading.test.mts    # 읽던 곳 복귀·library.json 입력 검증·Markdown
npx tsx tests/notes-engine.test.mts # 밑줄·테마 엔진(실제 mupdf) — 재배치 후 찾기, PDF 형광펜 그룹
npx tsx tests/quote-card.test.mts # 문장 카드 줄바꿈·크기 맞춤·양쪽 정렬·출처 줄표·꾸밈 기억
npx tsx tests/flow-text.test.mts  # 밑줄 글 문단 잇기(진짜 줄바꿈만)·쪽을 넘는 끌기 나누기
npx tsx tests/page-layout.test.mts # 실제 mupdf — 줄 위치·머리말/꼬리말 빼기·여러 쪽 형광펜/앵커
npx tsx tests/epub-source.test.mts # EPUB 원문으로 밑줄 글 — 줄 간격 넓고 글자 단위 줄바꿈인 책(줄마다 블록)·zip·읽는 순서
npx tsx tests/print.test.mts      # 인쇄 — 범위·모아찍기·용지·흑백·양면·프린터 작업 검증
npx tsx tests/reading-font.test.mts # 읽기 글꼴 — 글꼴 파일 이름표 읽기·가족 묶기·실제 mupdf 적용
node tests/smoke-reading.mjs   # e2e — 도구 숨기기·테마·읽던 곳(재시작)·밑줄·모아보기·문장 카드 (빌드 후)
node tests/smoke-v111.mjs      # e2e — 읽기 글꼴(두 탭·PDF 변환·재시작 복원)·쪽 번호 칸·카드 정렬 (빌드 후)
npx tsx tests/pixel-grid.test.mts # 화면 픽셀 1:1 크기 계산·픽셀 예산 (실제 mupdf)
npx tsx tests/media.test.mts      # 음악 컨트롤러 — 보조 프로세스 출력·명령 검증, 앱 고르기
node tests/smoke-v210.mjs      # e2e — 픽셀 1:1·슬라이드 단축키·음악 컨트롤러(시험용 재생기) (빌드 후)
node tests/smoke-v200.mjs      # e2e — 쪽 넘김 형광펜(PDF·EPUB·자동 스크롤)·줄바꿈·카드 줄표·인쇄 설정 (빌드 후)
# e2e는 ICEPDF_USER_DATA=<임시 폴더> 로 실행하면 실제 읽기 기록을 건드리지 않는다
node tests/smoke-update.mjs    # e2e — 로컬 가짜 GitHub 서버로 알림 카드·다운로드·수동 확인 (빌드 후)
npm run dist       # NSIS 설치파일 생성 → release/ICEPDF-Setup-*.exe
node tests/packaged-smoke.mjs  # 패키징된 앱 검증 (이미지 포함 HWPX)
ICEPDF_EXE=release/win-unpacked/ICEPDF.exe node tests/smoke-epub.mjs  # 패키징 앱으로 EPUB·변환 검증 (smoke-find도 동일)
```

## 새 버전 배포 (자동)

1. `package.json`의 `version`을 올려 커밋한다 (커밋 메시지가 릴리스 노트가 됨)
2. `publish` 브랜치에 푸시한다
3. GitHub Actions(`.github/workflows/release.yml`)가 Windows에서 설치파일을 빌드해 **GitHub Releases**에 `v<버전>`으로 게시한다 (이미 있는 버전이면 건너뜀)
4. 설치된 ICEPDF(v1.9.0 이상)는 실행 3초 뒤 최신 릴리스를 확인해 새 버전이면 왼쪽 아래에 **새 버전 알림**(다운로드 → 릴리스 페이지)을 띄운다. 수동 확인: 도움말 → 업데이트 확인

※ v1.8.0 이하에는 확인 기능이 없어 알림이 가지 않는다 — v1.9.0은 한 번 직접 배포해야 한다.

## 알려진 한계

- **HWPX 내보내기**: 이미지·텍스트를 순서대로 추출하므로 원본 레이아웃은 유지되지 않음(내보내기 전 안내). 정확한 레이아웃이 필요하면 "이미지(폴더)" 사용.
- **이미지 재선택**: 회전/반전은 이번 세션에 삽입한 이미지에만 가능(저장·재열기 후에는 이동/리사이즈만).
- **EPUB**: 읽기 전용(텍스트·이미지·쪽 편집은 PDF로 변환한 뒤 — 밑줄은 EPUB에서 바로 가능). DRM(암호화)이 걸린 EPUB은 지원하지 않음(복호화 불가). 글자 크기 변경 시 읽던 위치는 쪽 비율로 근사 유지. PDF 변환은 변환 시점의 글자 크기·글꼴로 쪽이 고정됨. 굵은 글꼴 파일이 없는 글꼴(바탕·궁서 등)은 제목도 보통 굵기로 나오고, 가변 글꼴은 기본 굵기가 본문용일 때만 목록에 나온다.
- **음악 컨트롤러**: 켜져 있는 앱을 조종할 뿐, 곡 검색·재생목록 고르기는 음악 앱에서 해야 한다. 앱이 Windows 미디어 제어를 지원해야 보인다. macOS에는 없다.
- **밑줄 기록**: EPUB 밑줄·읽던 곳은 이 PC의 앱 데이터(`%APPDATA%/ICEPDF/library.json`)에 저장되어 다른 PC로 따라가지 않는다. 예전 버전(v1.9 이하)에서 칠한 PDF 형광펜은 원문이 없어 모아보기에 나오지 않는다.
- **OCR**: 이미지 디자인·해상도에 따라 완벽히 인식되지 않을 수 있음(실행 전 안내). 첫 실행 시 언어데이터(kor+eng) 다운로드(인터넷 필요), 이후 캐시되어 오프라인 동작. 코어는 설치파일 포함.

## 아키텍처

```
Electron
├─ main process
│  ├─ engine worker (worker_thread) ── mupdf.js(WASM): 렌더·선택·검색·주석·페이지편집·책갈피·저장, EPUB 리플로우·PDF 변환
│  └─ convert worker (worker_thread) ─ kordoc: PDF→Markdown→HWPX
└─ renderer (React + zustand) ──────── 뷰어 UI, 좌표는 전부 fitz 공간(좌상단 원점)×zoom
```

## 후원

이 프로그램이 유용했다면 ☕ [Buy Me a Coffee](https://buymeacoffee.com/icenovel)로 응원해 주세요. (앱 메뉴 `후원` 또는 우측 상단 ☕)

## 라이선스

ICEPDF는 **GNU AGPL-3.0**으로 배포됩니다. 핵심 엔진 **MuPDF(mupdf.js)가 AGPL-3.0**이라 전체가 AGPL을 따릅니다.
배포(설치파일 공유 포함) 시 해당 버전의 **전체 소스를 AGPL-3.0으로 제공**해야 합니다. 비공개/상업 이용은 Artifex의 MuPDF 상용 라이선스가 필요합니다.

의존성 라이선스 전체 목록은 [`THIRD_PARTY-NOTICES.md`](THIRD_PARTY-NOTICES.md), 라이선스 본문은 [`LICENSE`](LICENSE) 참고.
(AGPL 전문은 `curl -L https://www.gnu.org/licenses/agpl-3.0.txt -o COPYING`로 받아 함께 배포)
