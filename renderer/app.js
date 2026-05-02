const { ipcRenderer } = require('electron');
const { activateLicense, deactivateLicense, loadLicense, getPlan, isPro, requirePro } = require('../licenseManager.js');

// ─── 전역 상태 ───────────────────────────────────────────
let currentLyrics = [];
let lastTitle = '';
let isFetchingLyrics = false;
let lastLyricIdx = -1;
let eqInterval = null;
let isPausedDisplayed = false;

let localProgress = 0;
let lastSyncTime = null;
let isPlaying = false;
let trackDuration = 0;
let lyricOffset = 600;

let autoFadeEnabled = false;
let fadeTimer = null;
let currentTheme = 'auto';
let lastAlbumImg = null;

// ─── 초기화 (순서 중요) ──────────────────────────────────
loadLicense();        // 먼저 로드
updateLicenseUI();    // 그 다음 UI 업데이트

// ─── 색상 추출 ───────────────────────────────────────────
function extractColor(imgEl) {
  const canvas = document.createElement('canvas');
  canvas.width = 10; canvas.height = 10;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(imgEl, 0, 0, 10, 10);
  const data = ctx.getImageData(0, 0, 10, 10).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i]; g += data[i + 1]; b += data[i + 2];
  }
  const count = data.length / 4;
  return `${Math.floor(r / count)}, ${Math.floor(g / count)}, ${Math.floor(b / count)}`;
}

function applyGradient(imgEl) {
  if (imgEl) lastAlbumImg = imgEl;
  const bar = document.getElementById('bar');
  const titleEl = document.getElementById('title');
  const artistEl = document.getElementById('artist');

  // 테마별 분기
  if (currentTheme === 'dark') {
    bar.style.background = 'rgba(15, 15, 15, 0.95)';
    bar.style.backdropFilter = '';
    bar.style.webkitBackdropFilter = '';
    titleEl.style.color = '#fff';
    artistEl.style.color = 'rgba(255,255,255,0.5)';
    return;
  }

  if (currentTheme === 'glass') {
    bar.style.background = 'rgba(255, 255, 255, 0.07)';
    bar.style.backdropFilter = 'blur(40px) saturate(180%)';
    bar.style.webkitBackdropFilter = 'blur(40px) saturate(180%)';
    titleEl.style.color = '#fff';
    artistEl.style.color = 'rgba(255,255,255,0.5)';
    return;
  }

  // auto / accent: 앨범 컬러 필요
  const img = lastAlbumImg;
  if (!img) return;
  bar.style.backdropFilter = '';
  bar.style.webkitBackdropFilter = '';

  const color = extractColor(img);
  const [r, g, b] = color.split(',').map(Number);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  const isLight = brightness > 128;

  if (currentTheme === 'accent') {
    bar.style.background =
      `linear-gradient(90deg, rgba(${color}, 1.0) 0%, rgba(${color}, 0.85) 45%, rgba(${color}, 0.2) 100%)`;
  } else {
    bar.style.background =
      `linear-gradient(90deg, rgba(${color}, 0.9) 0%, rgba(${color}, 0.5) 25%, rgba(15,15,15,0.92) 55%)`;
  }

  titleEl.style.color = isLight ? '#000' : '#fff';
  artistEl.style.color = isLight ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.5)';
}

// ─── LRC 파싱 ────────────────────────────────────────────
function parseLRC(lrc) {
  const timeRegex = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/g;
  const result = [];
  for (const line of lrc.split('\n')) {
    const times = [];
    let match;
    timeRegex.lastIndex = 0;
    while ((match = timeRegex.exec(line)) !== null) {
      times.push(+match[1] * 60000 + +match[2] * 1000 + +match[3].padEnd(3, '0'));
    }
    const text = line.replace(/\[\d{2}:\d{2}\.\d{2,3}\]/g, '').trim();
    if (text) times.forEach(t => result.push({ time: t, text }));
  }
  return result.sort((a, b) => a.time - b.time);
}

// ─── 가사 컨텍스트 ───────────────────────────────────────
function getLyricContext(progress) {
  let idx = 0;
  for (let i = 0; i < currentLyrics.length; i++) {
    if (currentLyrics[i].time <= progress) idx = i;
    else break;
  }
  return {
    prev: currentLyrics[idx - 1]?.text || '',
    current: currentLyrics[idx]?.text || '',
    next: currentLyrics[idx + 1]?.text || '',
    idx,
  };
}

// ─── 가사 업데이트 ───────────────────────────────────────
function updateLyrics(prev, current, next) {
  const prevEl = document.getElementById('prev-lyric');
  const currentEl = document.getElementById('current-lyric');
  const nextEl = document.getElementById('next-lyric');
  const container = document.getElementById('lyrics-container');

  [prevEl, currentEl, nextEl].forEach(el => el.style.opacity = '0');

  setTimeout(() => {
    prevEl.textContent = prev;
    currentEl.textContent = current;
    nextEl.textContent = next;

    requestAnimationFrame(() => {
      const containerCenter = container.offsetWidth / 2;
      const currentHalf = currentEl.offsetWidth / 2;
      const gap = 32;
      prevEl.style.left = (containerCenter - currentHalf - gap - prevEl.offsetWidth) + 'px';
      nextEl.style.left = (containerCenter + currentHalf + gap) + 'px';
    });

    [prevEl, currentEl, nextEl].forEach(el => el.style.opacity = '1');
  }, 200);
}

// ─── 가사 fetch ──────────────────────────────────────────
async function fetchLyrics(title, artist, album) {
  if (isFetchingLyrics) return;
  isFetchingLyrics = true;
  currentLyrics = [];
  lastLyricIdx = -1;
  updateLyrics('', '🎵', '');

  try {
    const res = await fetch(
      `http://127.0.0.1:8888/lyrics?` +
      `title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}&album=${encodeURIComponent(album)}`
    ).then(r => r.json());

    currentLyrics = res.lyrics ? parseLRC(res.lyrics) : [];
    if (!currentLyrics.length) updateLyrics('', '가사 없음', '');
  } catch (e) {
    console.error('가사 fetch 실패:', e);
    updateLyrics('', '가사 없음', '');
  } finally {
    isFetchingLyrics = false;
  }
}

// ─── 이퀄라이저 ──────────────────────────────────────────
function startEQ() {
  if (eqInterval) return;
  const bars = document.querySelectorAll('#equalizer .bar');
  eqInterval = setInterval(() => {
    bars.forEach(bar => {
      bar.style.height = (3 + Math.random() * 10) + 'px';
    });
  }, 100);
}

function stopEQ() {
  clearInterval(eqInterval);
  eqInterval = null;
  document.querySelectorAll('#equalizer .bar').forEach(bar => {
    bar.style.height = '3px';
  });
}

// ─── 컨트롤 버튼 ─────────────────────────────────────────
document.getElementById('btn-play-pause').addEventListener('click', () => {
  const wasPlaying = isPlaying; // 토글 전 상태 저장

  if (isPlaying) {
    isPlaying = false;
    lastSyncTime = null;
    stopEQ();
    isPausedDisplayed = true;
    updateLyrics('', '⏸', '');
    document.getElementById('btn-play-pause').textContent = '▶';
  } else {
    isPlaying = true;
    lastSyncTime = performance.now();
    startEQ();
    isPausedDisplayed = false;
    document.getElementById('btn-play-pause').textContent = '⏸';
  }

  // wasPlaying으로 서버에 올바른 상태 전달
  fetch('http://127.0.0.1:8888/play-pause', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playing: wasPlaying })
  }).then(() => setTimeout(syncWithServer, 500));
});

document.getElementById('btn-prev').addEventListener('click', () => {
  lastTitle = '';
  lastLyricIdx = -1;
  currentLyrics = [];
  updateLyrics('', '🎵', '');
  fetch('http://127.0.0.1:8888/previous', { method: 'POST' })
    .then(() => setTimeout(syncWithServer, 800));
});

document.getElementById('btn-next').addEventListener('click', () => {
  lastTitle = '';
  lastLyricIdx = -1;
  currentLyrics = [];
  updateLyrics('', '🎵', '');
  fetch('http://127.0.0.1:8888/next', { method: 'POST' })
    .then(() => setTimeout(syncWithServer, 800));
});

// ─── 로컬 progress 루프 ──────────────────────────────────
function tickProgress() {
  if (isPlaying && lastSyncTime !== null) {
    const progress = Math.min(localProgress + (performance.now() - lastSyncTime), trackDuration);

    document.getElementById('progress-fill').style.width =
      `${(progress / trackDuration) * 100}%`;

    if (currentLyrics.length > 0) {
      const { prev, current, next, idx } = getLyricContext(progress + lyricOffset);
      if (idx !== lastLyricIdx) {
        lastLyricIdx = idx;
        updateLyrics(prev, current, next);
      }
    }
  }
  requestAnimationFrame(tickProgress);
}

// ─── 서버 polling ────────────────────────────────────────
async function syncWithServer() {
  try {
    const track = await fetch('http://127.0.0.1:8888/current-track').then(r => r.json());

    if (!track.playing) {
      isPlaying = false;
      lastSyncTime = null;
      stopEQ();
      document.getElementById('btn-play-pause').textContent = '▶';
      if (!isPausedDisplayed) {
        isPausedDisplayed = true;
        updateLyrics('', '⏸', '');
      }
      return;
    }

    document.getElementById('btn-play-pause').textContent = '⏸';
    isPausedDisplayed = false;
    localProgress = track.progress;
    lastSyncTime = performance.now();
    isPlaying = true;
    trackDuration = track.duration;

    const albumArtEl = document.getElementById('album-art');
    if (track.albumArt && albumArtEl.src !== track.albumArt) {
      albumArtEl.src = track.albumArt;
      albumArtEl.onload = () => {
        albumArtEl.classList.add('visible');
        applyGradient(albumArtEl);
      };
    }

    if (track.title !== lastTitle) {
      lastTitle = track.title;
      lastLyricIdx = -1;
      currentLyrics = [];

      const trackInfo = document.getElementById('track-info');
      const lyricsContainer = document.getElementById('lyrics-container');
      trackInfo.classList.add('fade');
      lyricsContainer.classList.add('fade');

      await new Promise(r => setTimeout(r, 400));

      document.getElementById('title').textContent = track.title;
      document.getElementById('artist').textContent = track.artist;
      trackInfo.classList.remove('fade');
      lyricsContainer.classList.remove('fade');

      fetchLyrics(track.title, track.artist, track.album);
    }

    startEQ();

  } catch (e) {
    console.error('동기화 실패:', e);
  }
}

// ─── 라이센스 UI ─────────────────────────────────────────
function updateLicenseUI() {
  const plan = getPlan();
  const statusEl = document.getElementById('license-status');
  const resetBtn = document.getElementById('license-reset');
  if (!statusEl) return;

  if (plan === 'dev') {
    statusEl.textContent = 'Developer';
    statusEl.style.color = '#f59e0b';
    resetBtn.style.display = 'inline';
  } else if (plan === 'pro') {
    statusEl.textContent = 'Pro';
    statusEl.style.color = '#1DB954';
    resetBtn.style.display = 'inline';
  } else {
    statusEl.textContent = 'Free';
    statusEl.style.color = 'rgba(255,255,255,0.38)';
    resetBtn.style.display = 'none';
  }
}

document.getElementById('license-reset').addEventListener('click', () => {
  deactivateLicense();
  updateLicenseUI();

  // 글로벌 단축키 해제
  const shortcutsToggle = document.getElementById('shortcuts-toggle');
  if (shortcutsToggle.checked) {
    shortcutsToggle.checked = false;
    localStorage.setItem('shortcuts_enabled', false);
    ipcRenderer.send('toggle-shortcuts', false);
  }

  // 자동 페이드 해제
  const autoFadeToggle = document.getElementById('auto-fade-toggle');
  if (autoFadeToggle.checked) {
    autoFadeToggle.checked = false;
    localStorage.setItem('auto_fade_enabled', false);
    disableAutoFade();
  }

  // 테마 초기화
  currentTheme = 'auto';
  localStorage.setItem('bar_theme', 'auto');
  updateThemeUI('auto');
  applyGradient(null);
});

// ─── 설정 모달 ───────────────────────────────────────────
function closeSettings() {
  const modal = document.getElementById('settings-modal');
  modal.classList.add('closing');
  setTimeout(() => {
    modal.classList.remove('show', 'closing');
    ipcRenderer.send('close-settings');
  }, 330);
}

ipcRenderer.on('open-settings', () => {
  document.getElementById('settings-modal').classList.add('show');
});

document.getElementById('settings-close').addEventListener('click', closeSettings);

document.getElementById('upgrade-close').addEventListener('click', () => {
  document.getElementById('upgrade-modal').classList.remove('show');
});

document.getElementById('license-activate').addEventListener('click', () => {
  const key = document.getElementById('license-input').value.trim();
  const result = activateLicense(key);
  if (result.success) {
    updateLicenseUI();
    document.getElementById('license-input').value = '';
  } else {
    const errEl = document.getElementById('license-error');
    errEl.style.opacity = '1';
    setTimeout(() => { errEl.style.opacity = '0'; }, 2500);
  }
});

// Pro: 투명도
let currentOpacity = 1;
document.getElementById('opacity-slider').addEventListener('input', (e) => {
  if (!isPro()) {
    e.target.value = currentOpacity;
    document.getElementById('upgrade-modal').classList.add('show');
    return;
  }
  currentOpacity = e.target.value;
  document.getElementById('bar').style.opacity = e.target.value;
  document.getElementById('opacity-value').textContent = Math.round(e.target.value * 100) + '%';
});

// Pro: 자동 페이드
function scheduleFade() {
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    const bar = document.getElementById('bar');
    bar.style.transition = 'background 1.5s ease, opacity 1.2s ease';
    bar.style.opacity = '0.65';
  }, 3000);
}

function onMouseMove() {
  const bar = document.getElementById('bar');
  bar.style.transition = 'background 1.5s ease, opacity 0.15s ease';
  bar.style.opacity = '1';
  scheduleFade();
}

function enableAutoFade() {
  autoFadeEnabled = true;
  document.addEventListener('mousemove', onMouseMove);
  scheduleFade();
  document.getElementById('opacity-section').classList.add('section-disabled');
}

function disableAutoFade() {
  autoFadeEnabled = false;
  clearTimeout(fadeTimer);
  document.removeEventListener('mousemove', onMouseMove);
  const bar = document.getElementById('bar');
  bar.style.transition = 'background 1.5s ease, opacity 0.15s ease';
  bar.style.opacity = currentOpacity;
  document.getElementById('opacity-section').classList.remove('section-disabled');
}

document.getElementById('auto-fade-toggle').addEventListener('change', (e) => {
  if (!isPro()) {
    e.target.checked = !e.target.checked;
    document.getElementById('upgrade-modal').classList.add('show');
    return;
  }
  const enabled = e.target.checked;
  localStorage.setItem('auto_fade_enabled', enabled);
  if (enabled) enableAutoFade();
  else disableAutoFade();
});

// 저장된 자동 페이드 상태 복원
const autoFadeSaved = localStorage.getItem('auto_fade_enabled') === 'true';
document.getElementById('auto-fade-toggle').checked = autoFadeSaved;
if (autoFadeSaved && isPro()) enableAutoFade();

// Pro: Lyric offset
document.getElementById('offset-minus').addEventListener('click', () => {
  requirePro(() => {
    lyricOffset = Math.max(0, lyricOffset - 100);
    document.getElementById('offset-display').textContent = `+${lyricOffset}ms`;
  });
});

document.getElementById('offset-plus').addEventListener('click', () => {
  requirePro(() => {
    lyricOffset += 100;
    document.getElementById('offset-display').textContent = `+${lyricOffset}ms`;
  });
});

// Pro: always-on-top
document.getElementById('always-on-top-toggle').addEventListener('change', (e) => {
  if (!isPro()) {
    e.target.checked = !e.target.checked;
    document.getElementById('upgrade-modal').classList.add('show');
    return;
  }
  ipcRenderer.send('set-always-on-top', e.target.checked);
});

// Pro: 글로벌 단축키
document.getElementById('shortcuts-toggle').addEventListener('change', (e) => {
  if (!isPro()) {
    e.target.checked = !e.target.checked;
    document.getElementById('upgrade-modal').classList.add('show');
    return;
  }
  const enabled = e.target.checked;
  localStorage.setItem('shortcuts_enabled', enabled);
  ipcRenderer.send('toggle-shortcuts', enabled);
});

// Pro: 바 테마
function updateThemeUI(theme) {
  document.querySelectorAll('.theme-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === theme);
  });
}

document.querySelectorAll('.theme-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!isPro() && btn.dataset.theme !== 'auto') {
      document.getElementById('upgrade-modal').classList.add('show');
      return;
    }
    currentTheme = btn.dataset.theme;
    localStorage.setItem('bar_theme', currentTheme);
    updateThemeUI(currentTheme);
    applyGradient(null);
  });
});

// 저장된 테마 복원
const savedTheme = localStorage.getItem('bar_theme') || 'auto';
currentTheme = isPro() ? savedTheme : 'auto';
updateThemeUI(currentTheme);
applyGradient(null);

// 저장된 단축키 상태 복원
const shortcutsEnabled = localStorage.getItem('shortcuts_enabled') === 'true';
document.getElementById('shortcuts-toggle').checked = shortcutsEnabled;
if (shortcutsEnabled && isPro()) ipcRenderer.send('toggle-shortcuts', true);

// ─── 시작 ────────────────────────────────────────────────
tickProgress();
syncWithServer();
setInterval(syncWithServer, 3000);