# LyricsBar

> macOS 화면 하단에 항상 떠 있는 Spotify 싱크 가사 바

<br>

## 소개

LyricsBar는 Spotify에서 재생 중인 곡의 가사를 실시간으로 화면 하단에 띄워주는 macOS 전용 데스크탑 앱입니다.  
음악을 들으면서 다른 작업을 할 때도 항상 현재·이전·다음 가사를 한눈에 확인할 수 있습니다.

<br>

## 기능

### 무료
- Spotify 현재 재생 곡 표시 (제목 · 아티스트 · 앨범 아트)
- 실시간 싱크 가사 (이전 / **현재** / 다음 3줄)
- 재생 · 일시정지 · 이전 곡 · 다음 곡 컨트롤
- 앨범 아트 색상 기반 그라디언트 배경
- 재생 진행 바 · 이퀄라이저 시각화
- macOS 트레이 메뉴 (보이기 / 숨기기 / 종료)

### Pro
| 기능 | 설명 |
|---|---|
| 투명도 | 바 불투명도 조절 |
| 자동 페이드 | 마우스 이탈 3초 후 희미해지고, hover 시 복귀 |
| 바 테마 | Auto · 강조 · 단색 다크 · 글래스 4가지 테마 |
| 가사 싱크 조절 | 가사 타이밍 ±100ms 단위 미세 조정 |
| 항상 위에 표시 | 전체화면 앱 위에도 표시 토글 |
| 글로벌 단축키 | `⌘ Shift Space` 로 바 보이기 / 숨기기 |

<br>

## 설치

### 다운로드 (권장)

[Releases](../../releases) 페이지에서 본인 Mac에 맞는 파일을 다운로드하세요.

| 파일 | 대상 |
|---|---|
| `LyricsBar-x.x.x-arm64.dmg` | Apple Silicon (M1 / M2 / M3) |
| `LyricsBar-x.x.x.dmg` | Intel Mac |

> **처음 실행 시 보안 경고가 뜨는 경우**  
> 시스템 설정 → 개인 정보 보호 및 보안 → **'그래도 열기'** 클릭

<br>

## 시작하기 (개발 환경)

### 필요 조건

- Node.js 18 이상
- Spotify 계정
- Spotify Developer App (아래 참고)

### Spotify API 설정

1. [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 접속 후 **Create App**
2. App 이름 및 설명 입력
3. Redirect URI에 `http://127.0.0.1:8888/callback` 추가
4. Client ID와 Client Secret 복사

### 설치 및 실행

```bash
# 저장소 클론
git clone https://github.com/JMandoo1014/spotify-lyrics-bar.git
cd spotify-lyrics-bar

# 의존성 설치
npm install

# .env 파일 생성
cp .env.example .env
# .env 파일을 열어 Spotify 자격증명 입력
```

**.env 파일 형식**

```env
SPOTIFY_CLIENT_ID=your_client_id
SPOTIFY_CLIENT_SECRET=your_client_secret
REDIRECT_URI=http://127.0.0.1:8888/callback
PORT=8888
```

```bash
# 앱 실행
npm start
```

실행하면 브라우저에서 Spotify 로그인 페이지가 자동으로 열립니다.  
로그인 후 브라우저를 닫으면 바가 활성화됩니다.

<br>

## 빌드

```bash
npm run dist
```

`dist/` 폴더에 arm64 및 x64 `.dmg` 파일이 생성됩니다.

<br>

## 기술 스택

- [Electron](https://www.electronjs.org/) — 데스크탑 앱 프레임워크
- [Express](https://expressjs.com/) — 내장 로컬 서버 (Spotify OAuth · API 프록시)
- [lrclib.net](https://lrclib.net/) — 무료 싱크 가사 API

<br>

## 라이센스

MIT
