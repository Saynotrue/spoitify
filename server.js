const express = require('express');
const axios = require('axios');
const { shell } = require('electron');

const app = express();
const { SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, REDIRECT_URI, PORT } = process.env;
const SCOPES = 'user-read-playback-state user-read-currently-playing user-modify-playback-state';
const BASE64_CREDENTIALS = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64');
const AUTH_HEADER = { Authorization: `Basic ${BASE64_CREDENTIALS}`, 'Content-Type': 'application/x-www-form-urlencoded' };

let accessToken = null;
let refreshToken = null;

app.use(express.json());

// ─── 토큰 갱신 ───────────────────────────────────────────
async function refreshAccessToken() {
  try {
    const { data } = await axios.post('https://accounts.spotify.com/api/token',
      new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
      { headers: AUTH_HEADER }
    );
    accessToken = data.access_token;
  } catch (e) {
    console.error('리프레시 실패:', e.response?.data);
  }
}

// ─── 로그인 ──────────────────────────────────────────────
app.get('/login', (req, res) => {
  res.redirect(
    `https://accounts.spotify.com/authorize?` +
    `client_id=${SPOTIFY_CLIENT_ID}` +
    `&response_type=code` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&scope=${encodeURIComponent(SCOPES)}`
  );
});

// ─── 콜백 ────────────────────────────────────────────────
app.get('/callback', async (req, res) => {
  try {
    const { data } = await axios.post('https://accounts.spotify.com/api/token',
      new URLSearchParams({ grant_type: 'authorization_code', code: req.query.code, redirect_uri: REDIRECT_URI }),
      { headers: AUTH_HEADER }
    );
    accessToken = data.access_token;
    refreshToken = data.refresh_token;
    console.log('✅ 토큰 수신 완료');
    res.send('<script>window.close()</script>');
  } catch (e) {
    console.error('콜백 실패:', e.response?.data);
    res.status(500).send('인증 실패');
  }
});

// ─── 재생/일시정지 ────────────────────────────────────────
// playing: true → 현재 재생중 → pause 요청
// playing: false → 현재 정지중 → play 요청
app.post('/play-pause', async (req, res) => {
  const { playing } = req.body;
  try {
    await axios.put(
      `https://api.spotify.com/v1/me/player/${playing ? 'pause' : 'play'}`,
      null,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: false });
  }
});

// ─── 이전 곡 ─────────────────────────────────────────────
app.post('/previous', async (req, res) => {
  try {
    await axios.post('https://api.spotify.com/v1/me/player/previous', null, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: false });
  }
});

// ─── 다음 곡 ─────────────────────────────────────────────
app.post('/next', async (req, res) => {
  try {
    await axios.post('https://api.spotify.com/v1/me/player/next', null, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    res.json({ ok: true });
  } catch (e) {
    res.json({ ok: false });
  }
});

// ─── 현재 재생 곡 ────────────────────────────────────────
app.get('/current-track', async (req, res) => {
  if (!accessToken) return res.json({ playing: false });

  try {
    const { data } = await axios.get('https://api.spotify.com/v1/me/player/currently-playing', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    if (!data?.item) return res.json({ playing: false });

    res.json({
      playing: data.is_playing,
      title: data.item.name,
      artist: data.item.artists.map(a => a.name).join(', '),
      album: data.item.album.name,
      albumArt: data.item.album.images[0]?.url,
      progress: data.progress_ms,
      duration: data.item.duration_ms,
    });
  } catch (e) {
    if (e.response?.status === 401) await refreshAccessToken();
    res.json({ playing: false });
  }
});

// ─── 가사 ────────────────────────────────────────────────
app.get('/lyrics', async (req, res) => {
  const { title, artist, album } = req.query;

  try {
    const { data } = await axios.get('https://lrclib.net/api/get', {
      params: { track_name: title, artist_name: artist, album_name: album }
    });
    if (data.syncedLyrics) return res.json({ lyrics: data.syncedLyrics });
  } catch {}

  try {
    const { data } = await axios.get('https://lrclib.net/api/search', {
      params: { track_name: title, artist_name: artist }
    });
    const found = data?.find(r => r.syncedLyrics);
    if (found) return res.json({ lyrics: found.syncedLyrics });
  } catch {}

  res.json({ lyrics: null });
});

// ─── 서버 시작 ───────────────────────────────────────────
app.listen(PORT, '127.0.0.1', () => {
  console.log(`서버 실행중: http://127.0.0.1:${PORT}`);
  shell.openExternal(`http://127.0.0.1:${PORT}/login`);
});

module.exports = { app };