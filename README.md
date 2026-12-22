# ⚙️ 시계태엽 성소 (Clockwork Sanctum)

> **Google AI Studio · Gemini API**와 **Three.js**로 만든 무료 3D 아이소메트릭 빛 반사 퍼즐 게임
> 거울을 돌려 햇빛을 반사하고, 태엽 박자에 맞춰 쫓아오는 석상 가고일을 빛 속으로 유인해 부순 뒤 출구로 탈출하세요.

**🔗 바로 플레이:** https://djai32521.github.io/Clockwork_Sanctum/
**🧪 데모 모드(API 키 없이 AI 성소까지 체험):** https://djai32521.github.io/Clockwork_Sanctum/?demo

![시계태엽 성소 게임 화면](docs/demo_ko.png)

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🧩 턴제 빛 반사 퍼즐 | 햇빛 창 → 거울(/ \) → 가고일. 거울로 걸어 들어가면 90° 회전, 내 몸이 빛을 가리면 그림자 |
| 🗿 추격하는 가고일 | 1~2턴마다 BFS 최단 경로로 다가옴. 빛에 닿으면 산산조각(파편 물리 연출) |
| 🏛️ 기본 성소 5개 | 튜토리얼부터 태양 2개·가고일 3개의 ‘태엽 왕관의 방’까지, 모두 솔버로 풀이 검증 |
| ✦ Gemini 성소 설계 | 테마·난이도를 적으면 Gemini가 구조화 출력(JSON)으로 새 맵 설계 → 브라우저 BFS 솔버가 풀 수 있는지 검증, 실패하면 이유를 알려 주며 재설계 요청(최대 3회) |
| 🔮 오라클 힌트 | 솔버가 현재 상태의 최단 해법을 계산하고, Gemini가 오라클 말투로 다음 수를 귀띔 |
| 🎮 조작 | 키보드(WASD/화살표), 칸 클릭·탭, 화면 D-패드, 되돌리기(Z)·다시(R)·대기(Space) |
| 🌐 한국어 / English | 기본 한국어, 상단 버튼으로 전환 (`?lang=en`) |
| 🔒 개인정보 | 서버 없음. API 키와 진행 상황은 브라우저 localStorage에만 저장 |

## 플레이 방법

1. https://djai32521.github.io/Clockwork_Sanctum/ 에 접속합니다. **게임은 API 키 없이 바로 플레이**할 수 있습니다.
2. ↗↘↙↖ 방향으로 한 칸씩 움직입니다. 가고일은 시계 아이콘이 붉게 변한 턴이 끝나면 한 칸 다가옵니다.
3. 거울로 걸어가 방향을 바꾸고, 가고일이 빛줄기를 밟도록 유인하세요.
4. 모든 가고일이 부서지면 출구 포털이 열립니다.
5. 새 맵을 원하면 [Google AI Studio](https://aistudio.google.com/apikey)에서 무료 키를 발급받아 **API 키**에 저장한 뒤 **성소 생성**을 누르세요. (기본 모델: `gemini-2.5-flash`)

## 핵심 코드 — Gemini가 설계하고, 솔버가 검증한다

```js
const LEVEL_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: { type: "STRING" }, lore: { type: "STRING" },
    tick: { type: "INTEGER", description: "가고일이 몇 턴마다 움직이는지: 1 또는 2" },
    grid: { type: "ARRAY", items: { type: "STRING" } }   // "#>....K..#" 같은 행 문자열
  },
  required: ["name", "lore", "tick", "grid"]
};

for (let n = 1; n <= 3; n++) {
  const r = await gemini(levelPrompt(theme, diff, feedback), LEVEL_SCHEMA);
  const L = parseLevel(r);
  const sol = solve(L, L.start, 200000);          // 상태공간 BFS (플레이어·거울·가고일·박자)
  if (sol && sol.length >= 6) return addLevel(r, sol.length);
  feedback = sol === null ? "unsolvable" : "too easy";   // 실패 이유를 다음 프롬프트에 전달
}
```

LLM이 만든 퍼즐은 그대로 쓰면 풀 수 없는 경우가 많습니다. 이 앱은 **생성(Gemini) + 검증(결정적 솔버)**을 묶어 항상 풀리는 맵만 받아들입니다.

## 로컬 실행

빌드 과정이 없는 정적 앱입니다. ES 모듈을 쓰므로 `file://`이 아니라 로컬 서버로 여세요.

```bash
git clone https://github.com/djai32521/Clockwork_Sanctum.git
cd Clockwork_Sanctum
npx serve .        # 또는 python -m http.server 8080
```

## 파일 구조

```
index.html   화면 구조 + SEO 메타태그 + JSON-LD + three.js importmap
game.js      순수 게임 로직: 레벨 파싱, 빛 경로, 가고일 추격, BFS 솔버, 기본 레벨
scene.js     Three.js 아이소메트릭 렌더링(톱니바퀴·거울·가고일·빛줄기·파편)
app.js       입력, HUD, Gemini 호출(레벨 설계·오라클 힌트), 데모 모드
i18n.js      한국어/영어 문구
styles.css   스타일 (반응형)
```

## 시리즈: Google AI Studio로 만드는 AI 앱 17선

16번째 앱입니다. 전체 목록은 블로그 시리즈를 참고하세요. 다음 편: **에펠탑 3D**.

## 라이선스

MIT

---

### English

**Clockwork Sanctum** — a free 3D isometric light-reflection puzzle built with Three.js and the Gemini API from Google AI Studio. Turn mirrors to bounce sunlight, lure the stone gargoyles that chase you on the clock's beat into the beam, then escape. Gemini designs new levels as structured JSON, and an in-browser BFS solver verifies every level is solvable; the oracle hint combines the solver's shortest path with Gemini's in-character wording. Playable without an API key; `?demo` also shows a pre-generated AI level. Korean by default, English via the toggle.
