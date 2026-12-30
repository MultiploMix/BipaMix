/* ==========================================================================
   BipaMix Android Native Bridge (CameraX + Google ML Kit)
   Ativa automaticamente apenas dentro do APK Android (window.BipaMixNative).
   No navegador web/PWA não altera nada.
   ========================================================================== */
(function initBipaMixAndroidBridge() {
  if (typeof window === 'undefined' || !window.BipaMixNative) return;

  const native = window.BipaMixNative;
  document.documentElement.classList.add('is-android-apk');
  document.body.classList.add('is-android-apk');

  const metrics = { firstReadMs: null, readings: 0, rejections: 0 };
  let scannerOpen = false;
  let reviewWasOpen = false;

  const byId = (id) => document.getElementById(id);

  function buildOrderBanner() {
    try {
      if (typeof order !== 'undefined' && order && Array.isArray(order.items)) {
        const total = order.items.reduce((s, i) => s + (i.qtd || 0), 0);
        const done = order.items.reduce((s, i) => s + (i.read || 0), 0);
        const pending = order.items.filter((i) => (i.read || 0) < (i.qtd || 0));
        const nextItem = pending[0];
        const nextText = nextItem
          ? `${nextItem.sku || nextItem.nome || 'Item'} (${(nextItem.qtd || 0) - (nextItem.read || 0)}x)`
          : 'Pedido completo';
        return JSON.stringify({
          hasOrder: true,
          orderId: String(order.id || ''),
          done,
          total,
          nextText,
        });
      }
    } catch (_) {}
    return JSON.stringify({ hasOrder: false, orderId: '', done: 0, total: 0, nextText: 'Aponte para o QR da etiqueta' });
  }

  function pushStatusToNative(feedbackType, feedbackMsg) {
    try {
      if (typeof native.updateHud === 'function') {
        native.updateHud(buildOrderBanner(), String(feedbackType || ''), String(feedbackMsg || ''));
      }
    } catch (_) {}
  }

  function isReviewOpenSafe() {
    try {
      if (typeof v66ReviewIsOpen === 'function') return Boolean(v66ReviewIsOpen());
    } catch (_) {}
    return ['eanReview', 'sharedEANReview', 'lhamaAliasReview'].some((id) => {
      const el = byId(id);
      return el && !el.classList.contains('hidden');
    });
  }

  function syncNativeReview() {
    const open = isReviewOpenSafe();
    if (open === reviewWasOpen) return;
    reviewWasOpen = open;
    if (scannerOpen && typeof native.review === 'function') {
      native.review(open);
    }
  }

  // Observa modais de revisão de EAN / alias
  const reviewObserver = new MutationObserver(syncNativeReview);
  for (const id of ['eanReview', 'sharedEANReview', 'lhamaAliasReview']) {
    const el = byId(id);
    if (el) reviewObserver.observe(el, { attributes: true, attributeFilter: ['class'] });
  }

  // Badge de status nativo abaixo do botão principal
  const primaryBtn = byId('primaryScan');
  let nativeStatusEl = byId('nativeMetricsBar');
  if (primaryBtn && !nativeStatusEl) {
    nativeStatusEl = document.createElement('p');
    nativeStatusEl.id = 'nativeMetricsBar';
    nativeStatusEl.className = 'fine';
    nativeStatusEl.style.cssText = 'margin:8px 0 0;font-size:12px;opacity:.82;display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
    primaryBtn.insertAdjacentElement('afterend', nativeStatusEl);
  }

  function renderNativeMetrics() {
    if (!nativeStatusEl) return;
    const msTxt = metrics.firstReadMs === null ? 'ML Kit pronto' : `${(metrics.firstReadMs / 1000).toFixed(2)}s 1ª leitura`;
    nativeStatusEl.textContent = `App Android Nativo · CameraX + ML Kit · ${msTxt} · ${metrics.readings} leituras · ${metrics.rejections} alertas`;
  }
  renderNativeMetrics();

  window.resetAndroidOrderReader = function (previous) {
    if (scannerOpen && typeof native.discard === 'function') {
      syncNativeReview();
      native.discard(String(previous || ''));
    }
  };

  // Substitui scan() e closeScan() pelo leitor nativo CameraX + ML Kit
  window.scan = async function nativeScan(type) {
    try {
      if (type === 'product' && (typeof order === 'undefined' || !order)) type = 'order';
      if (typeof unlockAudio === 'function') unlockAudio();
      if (!scannerOpen) {
        metrics.firstReadMs = null;
        metrics.readings = 0;
        metrics.rejections = 0;
      }
      scannerOpen = true;
      renderNativeMetrics();

      const awaitingStaff = typeof staffAwaiting135 !== 'undefined' && Boolean(staffAwaiting135);
      const nativeMode =
        type === 'list' && awaitingStaff && typeof native.supportsMode === 'function' && native.supportsMode('staff')
          ? 'staff'
          : String(type || 'order');

      pushStatusToNative('', '');
      native.open(nativeMode);
      if (typeof native.review === 'function') native.review(isReviewOpenSafe());
    } catch (err) {
      console.error('[BipaMixNative] Erro ao abrir scanner:', err);
    }
  };

  window.closeScan = async function nativeCloseScan() {
    scannerOpen = false;
    try {
      native.close();
    } catch (_) {}
  };

  window.nativeScannerClosed = function () {
    try {
      if (scannerOpen && typeof staffAwaiting135 !== 'undefined') staffAwaiting135 = '';
    } catch (_) {}
    scannerOpen = false;
  };

  // Hook em completeOrder para trocar automaticamente para próxima etiqueta e atualizar Central MM ao vivo
  if (typeof completeOrder === 'function') {
    const origCompleteOrder = completeOrder;
    window.completeOrder = function (...args) {
      const done = origCompleteOrder.apply(this, args);
      if (done) {
        try {
          if (typeof readProduction135 === 'function' && typeof syncLiveTimer143 === 'function') {
            const p = readProduction135().active;
            if (p && typeof listRecords !== 'undefined') {
              const ordersDone = listRecords.length;
              const unitsDone = listRecords.reduce((s, r) => s + (r.items || []).reduce((n, i) => n + (i.qtd || 0), 0), 0);
              syncLiveTimer143('update_live', p, { orders_count: ordersDone, units_count: unitsDone });
            }
          }
        } catch (_) {}
      }
      if (done && scannerOpen) {
        pushStatusToNative('ok', 'Pedido concluído! Bipe a próxima etiqueta');
        if (typeof native.phase === 'function') native.phase('order');
      }
      return done;
    };
  }

  // Callback chamado pelo Kotlin quando o ML Kit lê um código
  window.receiveNativeScan = function (mode, code, elapsedMs) {
    if (!scannerOpen || isReviewOpenSafe()) return '';
    if (metrics.firstReadMs === null && typeof elapsedMs === 'number') {
      metrics.firstReadMs = elapsedMs;
    }
    metrics.readings++;

    const errorsBefore = typeof errorCount === 'number' ? errorCount : 0;
    let next = '';
    let feedbackType = 'ok';
    let feedbackMsg = `Lido: ${String(code || '').slice(0, 36)}`;

    try {
      if (mode === 'order') {
        if (typeof load === 'function') load(code);
        if (typeof order !== 'undefined' && order) {
          next = 'product';
          feedbackMsg = `Etiqueta #${order.id || ''} aberta — bipe os produtos`;
        } else {
          feedbackType = 'warn';
          feedbackMsg = 'QR não reconhecido como etiqueta';
        }
      } else if (mode === 'product') {
        if (typeof order !== 'undefined' && order && typeof processProductCode === 'function') {
          processProductCode(code);
        }
        if (typeof order === 'undefined' || !order) {
          next = 'order';
          feedbackMsg = 'Pedido finalizado! Próxima etiqueta';
        }
      } else if (mode === 'list' || mode === 'staff') {
        const res = typeof importMaster === 'function' ? importMaster(code) : '';
        if (res === 'next-qr') {
          next = 'list';
          feedbackMsg = 'Crachá lido! Agora bipe o QR da Lista, Montagem ou Embalagem';
        } else if (res === 'workbench-ready') {
          next = 'order';
          feedbackMsg = 'Lote carregado! Agora bipe a 1ª etiqueta do pedido';
        } else {
          void window.closeScan();
          feedbackMsg = res === 'lista-started' ? 'Listagem iniciada na Central MM!' : 'QR lido com sucesso!';
        }
      } else if (mode === 'ean-catalog') {
        void window.closeScan();
        const input = byId('catalogEAN');
        if (input) input.value = String(code || '').trim();
        if (typeof openCatalog === 'function') openCatalog();
        feedbackMsg = `EAN ${String(code || '').trim()} pronto p/ cadastro`;
      }
    } catch (e) {
      feedbackType = 'err';
      feedbackMsg = 'Erro ao processar código';
      console.error('[BipaMixNative] receiveNativeScan error:', e);
    }

    syncNativeReview();
    const errorsAfter = typeof errorCount === 'number' ? errorCount : errorsBefore;
    if (errorsAfter > errorsBefore) {
      metrics.rejections += errorsAfter - errorsBefore;
      feedbackType = 'err';
      feedbackMsg = 'Código recusado / divergente — confira na tela';
    }

    renderNativeMetrics();
    pushStatusToNative(feedbackType, feedbackMsg);
    return next;
  };

  console.info('[BipaMixNative] Ponte Android CameraX + ML Kit ativa.');
})();
