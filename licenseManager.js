const DEV_TOKEN = 'DEVJ-14151014';

let currentLicense = {
  isPro: false,
  isDev: false,
  plan: 'free',
};

function activateLicense(key) {
  // 개발자 토큰
  if (key === DEV_TOKEN) {
    currentLicense = { isPro: true, isDev: true, plan: 'dev' };
    saveLicense(key);
    return { success: true, plan: 'dev' };
  }

  // 일반 라이센스 (나중에 서버 검증으로 교체)
  if (key.startsWith('PRO-') && key.length === 19) {
    currentLicense = { isPro: true, isDev: false, plan: 'pro' };
    saveLicense(key);
    return { success: true, plan: 'pro' };
  }

  return { success: false };
}

function saveLicense(key) {
  localStorage.setItem('license_key', key);
  localStorage.setItem('license_data', JSON.stringify(currentLicense));
}

function loadLicense() {
  const key = localStorage.getItem('license_key');
  if (!key) return;
  activateLicense(key); // 재시작 시 자동 복원
}

function isPro() {
  return currentLicense.isPro;
}

function getPlan() {
  return currentLicense.plan;
}

function deactivateLicense() {
  currentLicense = { isPro: false, isDev: false, plan: 'free' };
  localStorage.removeItem('license_key');
  localStorage.removeItem('license_data');
}

// Pro 기능 게이팅
function requirePro(callback) {
  if (currentLicense.isPro) {
    callback();
  } else {
    document.getElementById('upgrade-modal').classList.add('show');
  }
}

module.exports = { activateLicense, deactivateLicense, loadLicense, isPro, getPlan, requirePro };