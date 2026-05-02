const { app, BrowserWindow, screen, Tray, Menu, nativeImage, globalShortcut, shell } = require('electron');
const { ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// ─── 설정 파일 경로 (userData: ~/Library/Application Support/LyricsBar) ───
const configPath = path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  // 1. userData에 저장된 설정 우선
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    Object.assign(process.env, config);
    return true;
  }
  // 2. 개발 환경 fallback: 프로젝트 루트 .env
  if (!app.isPackaged) {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
      require('dotenv').config({ path: envPath });
      if (process.env.SPOTIFY_CLIENT_ID) return true;
    }
  }
  return false;
}

function saveConfig(clientId, clientSecret) {
  const config = {
    SPOTIFY_CLIENT_ID: clientId,
    SPOTIFY_CLIENT_SECRET: clientSecret,
    REDIRECT_URI: 'http://127.0.0.1:8888/callback',
    PORT: '8888',
  };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  Object.assign(process.env, config);
}

// ─── 전역 창 참조 ─────────────────────────────────────────
let win;
let tray;
let setupWin;

// ─── 단축키 ───────────────────────────────────────────────
function registerShortcuts() {
  try {
    globalShortcut.register('CommandOrControl+Shift+Space', () => {
      if (win.isVisible()) win.hide();
      else win.show();
    });
  } catch {}
}

function unregisterShortcuts() {
  globalShortcut.unregisterAll();
}

// ─── 바 + 트레이 생성 ─────────────────────────────────────
function createBar() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const barWidth = 700;
  const barHeight = 44;

  win = new BrowserWindow({
    width: barWidth,
    height: barHeight,
    x: Math.floor((width - barWidth) / 2),
    y: height - barHeight - 4,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    visibleOnAllWorkspaces: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadFile('renderer/index.html');

  const iconPath = path.join(__dirname, 'assets', 'playerTemplate.png');
  let trayIcon;
  try {
    trayIcon = nativeImage.createFromPath(iconPath);
    trayIcon.setTemplateImage(true);
  } catch {
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('LyricsBar');
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: '설정',
      click: () => { win.show(); ipcMain.emit('open-settings'); },
    },
    { type: 'separator' },
    {
      label: '보이기',
      accelerator: 'CommandOrControl+Shift+Space',
      click: () => win.show(),
    },
    {
      label: '숨기기',
      accelerator: 'CommandOrControl+Shift+Space',
      click: () => win.hide(),
    },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]));
}

// ─── 초기 설정 창 ─────────────────────────────────────────
function showSetupWindow() {
  setupWin = new BrowserWindow({
    width: 460,
    height: 600,
    resizable: false,
    title: 'LyricsBar 초기 설정',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });
  setupWin.loadFile('renderer/setup.html');
  setupWin.on('closed', () => {
    setupWin = null;
    // 설정 완료 없이 창을 닫으면 앱 종료
    if (!win) app.quit();
  });
}

// ─── 앱 시작 ──────────────────────────────────────────────
app.whenReady().then(() => {
  const hasConfig = loadConfig();

  if (!hasConfig) {
    showSetupWindow();
    return;
  }

  require('./server.js');
  createBar();
});

// setup 창에서 자격증명 제출
ipcMain.on('setup-submit', (event, { clientId, clientSecret }) => {
  saveConfig(clientId, clientSecret);
  if (setupWin) {
    setupWin.removeAllListeners('closed');
    setupWin.close();
    setupWin = null;
  }
  require('./server.js');
  createBar();
});

// Spotify 개발자 대시보드 열기
ipcMain.on('open-spotify-dashboard', () => {
  shell.openExternal('https://developer.spotify.com/dashboard');
});

// 창 닫아도 앱 종료 안 되게
app.on('window-all-closed', (e) => {
  e.preventDefault();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// ─── 설정 모달 IPC ────────────────────────────────────────
ipcMain.on('open-settings', () => {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win.setSize(700, 600);
  win.setPosition(Math.floor((width - 700) / 2), height - 600 - 4);
  win.webContents.send('open-settings');
});

ipcMain.on('close-settings', () => {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win.setSize(700, 44);
  win.setPosition(Math.floor((width - 700) / 2), height - 44 - 4);
});

ipcMain.on('toggle-shortcuts', (event, enabled) => {
  if (enabled) registerShortcuts();
  else unregisterShortcuts();
});
