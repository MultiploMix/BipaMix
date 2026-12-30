/* ============================================================================
   BipaMix V140 — Quality of Life (QoL) Runtime Enhancements
   100% non-invasive: works alongside all existing V67-V139 scanner & SKU logic
   ============================================================================ */
(function () {
  const THEME_KEY = 'bipamix_theme_v140';
  const HAPTIC_KEY = 'bipamix_haptic_v140';
  const PROD_STORE = 'bipamix_production_v135';
  const SESSION_STORE_KEY = 'shopee_session_v46_catalogo_compartilhado_teste';

  // 1) Dual Theme (Dark Industrial Pro default + Light Workbench)
  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#ffffff' : '#090b10');
    const btn = document.getElementById('bmThemeToggle');
    if (btn) {
      btn.setAttribute('aria-label', t === 'light' ? 'Ativar modo escuro' : 'Ativar modo claro');
      btn.setAttribute('title', t === 'light' ? 'Modo escuro' : 'Modo claro');
      btn.innerHTML =
        t === 'light'
          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
    }
  }

  let currentTheme = 'dark';
  try {
    currentTheme = localStorage.getItem(THEME_KEY) || 'dark';
  } catch {}
  applyTheme(currentTheme);

  // 2) Haptic feedback toggle (vibração no acerto/erro no galpão)
  let hapticEnabled = true;
  try {
    hapticEnabled = localStorage.getItem(HAPTIC_KEY) !== '0';
  } catch {}

  function updateHapticBtn() {
    const btn = document.getElementById('bmHapticToggle');
    if (!btn) return;
    btn.classList.toggle('is-active', hapticEnabled);
    btn.setAttribute('title', hapticEnabled ? 'Vibração ativa' : 'Vibração desativada');
  }

  // 3) Wake Lock (impede a tela do celular de apagar durante conferência)
  let wakeLock = null;
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {}
  }

  // 4) Live Supabase status pill in header (mirrors #cloudPill)
  function syncHeaderPill() {
    const pill = document.getElementById('bmSyncPill');
    const txt = document.getElementById('bmSyncText');
    const cloudPill = document.getElementById('cloudPill');
    if (!pill || !txt) return;
    const isOnline = cloudPill?.classList.contains('online');
    const isOffline = cloudPill?.classList.contains('offline');
    pill.classList.toggle('is-online', !!isOnline);
    pill.classList.toggle('is-offline', !!isOffline || !navigator.onLine);
    if (!navigator.onLine) {
      txt.textContent = 'Offline';
    } else if (isOnline) {
      txt.textContent = 'Supabase';
    } else {
      txt.textContent = 'Sincronizando';
    }
  }

  // 5) Live production elapsed timer + lot progress bar + stage badge
  function updateLiveWidgets() {
    // Live timer
    const timerEl = document.getElementById('bmLiveTimer');
    if (timerEl) {
      let active = null;
      try {
        const st = JSON.parse(localStorage.getItem(PROD_STORE) || 'null');
        active = st?.active || null;
      } catch {}
      if (active?.inicio) {
        const sec = Math.max(0, Math.floor((Date.now() - Date.parse(active.inicio)) / 1000));
        const mm = String(Math.floor(sec / 60)).padStart(2, '0');
        const ss = String(sec % 60).padStart(2, '0');
        timerEl.textContent = `${active.nome || 'Ativo'} · ${mm}:${ss}`;
        timerEl.classList.remove('hidden');
      } else {
        timerEl.classList.add('hidden');
      }
    }

    // Lot progress bar
    const barFill = document.getElementById('bmLotBarFill');
    const progFill = document.getElementById('progressFill');
    if (barFill && progFill) {
      barFill.style.width = progFill.style.width || '0%';
    }

    // Stage badge (MONTAGEM / EMBALAGEM)
    const stageBadge = document.getElementById('bmStageBadge');
    if (stageBadge) {
      let stage = '';
      try {
        const sess = JSON.parse(localStorage.getItem(SESSION_STORE_KEY) || 'null');
        stage = sess?.stage || '';
      } catch {}
      if (stage === 'MONTAGEM' || stage === 'EMBALAGEM') {
        stageBadge.textContent = stage;
        stageBadge.className = 'bm-stage-badge ' + (stage === 'MONTAGEM' ? 'is-montagem' : 'is-embalagem');
      } else {
        stageBadge.textContent = '';
        stageBadge.className = 'hidden';
      }
    }

    syncHeaderPill();
  }

  // 6) Bind DOM events after load
  function init() {
    const themeBtn = document.getElementById('bmThemeToggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme') || 'dark';
        applyTheme(cur === 'dark' ? 'light' : 'dark');
      });
    }

    const hapticBtn = document.getElementById('bmHapticToggle');
    if (hapticBtn) {
      updateHapticBtn();
      hapticBtn.addEventListener('click', () => {
        hapticEnabled = !hapticEnabled;
        try {
          localStorage.setItem(HAPTIC_KEY, hapticEnabled ? '1' : '0');
        } catch {}
        updateHapticBtn();
        if (hapticEnabled && navigator.vibrate) navigator.vibrate(30);
      });
    }

    const syncPill = document.getElementById('bmSyncPill');
    if (syncPill) {
      syncPill.addEventListener('click', () => {
        window.BipadorCloud?.pullSnapshot?.();
        syncHeaderPill();
      });
    }

    // Quick account chips
    const accountInput = document.getElementById('accountName');
    const chips = document.querySelectorAll('.bm-chip[data-account]');
    function syncChipSelection() {
      const val = String(accountInput?.value || '').trim().toUpperCase();
      chips.forEach((c) => c.classList.toggle('is-selected', c.getAttribute('data-account') === val));
    }
    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        if (!accountInput) return;
        accountInput.value = chip.getAttribute('data-account') || '';
        accountInput.dispatchEvent(new Event('input', { bubbles: true }));
        syncChipSelection();
      });
    });
    if (accountInput) {
      accountInput.addEventListener('input', syncChipSelection);
      syncChipSelection();
    }

    // Haptic observer on #scanVisual
    const scanVisual = document.getElementById('scanVisual');
    if (scanVisual && typeof MutationObserver !== 'undefined') {
      let lastVisible = false;
      const obs = new MutationObserver(() => {
        const visible = !scanVisual.classList.contains('hidden');
        if (visible && !lastVisible && hapticEnabled && navigator.vibrate) {
          if (scanVisual.classList.contains('bad')) navigator.vibrate([110, 50, 110]);
          else navigator.vibrate(45);
        }
        lastVisible = visible;
      });
      obs.observe(scanVisual, { attributes: true, attributeFilter: ['class'] });
    }

    // Wake Lock on interaction
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    });
    void requestWakeLock();

    // Android / Tablet PWA native install prompt
    let deferredInstallPrompt = null;
    const installBtn = document.getElementById('bmInstallBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) installBtn.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBtn) installBtn.classList.add('hidden');
    });
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => {});
        deferredInstallPrompt = null;
        installBtn.classList.add('hidden');
      });
    }

    // No Tablet (>= 768px), abre o painel lateral automaticamente para visão lado a lado
    if (window.innerWidth >= 768) {
      const adv = document.getElementById('advancedPanel');
      if (adv) adv.open = true;
    }

    updateLiveWidgets();
    setInterval(updateLiveWidgets, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
