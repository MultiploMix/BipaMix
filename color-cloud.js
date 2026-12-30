/* V139 - Sincronização de cores aleatórias e pedidos diretamente no Supabase da Central MM
   (substitui 100% a coleção bipamix_cores do Firebase Firestore). */
const SYNC_URL = 'https://central-mm-estoque.vercel.app/api/bipamix/sync';

export function connectReports() {
  const el = (id) => document.getElementById(id);
  const status = el('colorStatus');
  const panel = el('colorHistory');
  const upload = el('colorUpload');
  const retryBtn = el('colorRetry');
  const shortEl = el('colorShort');
  const ownerId = 'central-mm-supabase';

  let busy = false;
  let failure = '';
  let online = false;
  let retryTimer = null;

  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  const save = (h) => {
    try {
      localStorage.setItem(STORE, JSON.stringify(h));
    } catch {}
  };
  const lines = (h) =>
    typeof randomColorRows === 'function'
      ? randomColorRows(h.report?.pedidos).map(([pedido, sku, cor, n]) => ({
          pedido,
          sku,
          cor,
          qtd: Number(n) || 1,
        }))
      : [];
  const needsSync = (h) => !h.synced && lines(h).length > 0;

  function show() {
    const all = read();
    const waiting = all.filter(needsSync).length;
    if (upload) upload.hidden = waiting === 0;
    if (retryBtn) retryBtn.hidden = false;
    const msg =
      (failure ||
        (!navigator.onLine
          ? 'Sem internet'
          : busy
            ? 'Enviando p/ Central MM…'
            : online
              ? 'Conectado ao Supabase (Central MM)'
              : 'Sincronizando com a Central MM…')) +
      ' · ' +
      waiting +
      ' lista(s) aguardando envio.';
    if (status) status.textContent = msg;
    if (shortEl) shortEl.textContent = msg;
  }

  function drawEvents(events) {
    if (!panel) return;
    panel.replaceChildren();
    const withRandom = [];
    for (const ev of events || []) {
      let items = [];
      try {
        items = ev.packed_items_json ? JSON.parse(ev.packed_items_json) : [];
      } catch {
        items = [];
      }
      const randItems = items.filter((i) => i && (i.is_random || i.chosen_color));
      if (randItems.length) {
        withRandom.push({ ev, randItems });
      }
    }
    if (!withRandom.length) {
      panel.textContent = 'Nenhuma lista com cores aleatórias sincronizada recentemente na Central MM.';
      return;
    }
    for (const { ev, randItems } of withRandom.slice(0, 40)) {
      const box = document.createElement('details');
      const label = document.createElement('summary');
      const dt = ev.packed_at ? new Date(ev.packed_at).toLocaleString('pt-BR') : '';
      label.textContent = [ev.lot_code || 'Lote', ev.account || 'MM', ev.order_id, dt]
        .filter(Boolean)
        .join(' · ');
      box.append(label);
      for (const l of randItems) {
        const line = document.createElement('div');
        line.textContent = [
          ev.order_id,
          l.order_sku || l.chosen_sku || '',
          (Number(l.qty) || 1) + ' × ' + (l.chosen_color || l.raw_variation || '—'),
        ]
          .filter(Boolean)
          .join(' · ');
        box.append(line);
      }
      panel.append(box);
    }
  }

  async function refreshRemote() {
    if (!navigator.onLine) {
      online = false;
      show();
      return;
    }
    try {
      const res = await fetch(SYNC_URL + '?mode=events', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!data?.ok) throw new Error(data?.error || 'Erro ao consultar Central MM');
      online = true;
      failure = '';
      drawEvents(data.events || []);
    } catch {
      online = false;
      failure = 'Não foi possível consultar a Central MM agora.';
    }
    show();
  }

  async function send() {
    if (busy || !navigator.onLine) {
      show();
      return;
    }
    busy = true;
    failure = '';
    show();
    try {
      while (navigator.onLine) {
        const all = read();
        const idx = all.findIndex(needsSync);
        if (idx === -1) break;
        const h = all[idx];
        const colorLines = lines(h);
        // Agrupa as cores escolhidas por pedido para cruzar com a fila de aleatórios da Central MM
        const byOrder = new Map();
        for (const l of colorLines) {
          const oid = String(l.pedido || '').trim();
          if (!oid) continue;
          if (!byOrder.has(oid)) byOrder.set(oid, []);
          byOrder.get(oid).push({
            order_sku: String(l.sku || '').trim(),
            raw_variation: 'ALEATORIA',
            is_random: true,
            chosen_ean: '',
            chosen_sku: String(l.sku || '').trim(),
            chosen_color: String(l.cor || '').trim(),
            chosen_name: '',
            qty: Number(l.qtd) || 1,
          });
        }
        const colab = h.nome || h.report?.identificacao?.nome || 'BipaMix';
        const deviceType = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') ? 'iphone' : 'android';
        const ordersPayload = Array.from(byOrder.entries()).map(([orderId, packedItems]) => ({
          order_id: orderId,
          lot_code: h.lista || h.report?.identificacao?.lista || '',
          account: h.conta || h.report?.identificacao?.conta || '',
          marketplace: h.report?.identificacao?.stage || 'BipaMix',
          collaborator_name: colab,
          badge_code: 'BIPAMIX:FUNC:' + String(colab).toUpperCase(),
          items_count: packedItems.length,
          units_count: packedItems.reduce((s, i) => s + (Number(i.qty) || 1), 0),
          status: 'ok',
          device_type: deviceType,
          packed_items: packedItems,
          packed_at: new Date().toISOString(),
        }));

        if (ordersPayload.length > 0) {
          const res = await fetch(SYNC_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'order_packed', orders: ordersPayload }),
          });
          const j = await res.json().catch(() => ({}));
          if (!res.ok || !j?.ok) {
            throw new Error(j?.error || 'HTTP ' + res.status);
          }
        }
        const latest = read();
        const target = latest.find(
          (x) => (h.colorId && x.colorId === h.colorId) || (x.id === h.id && x.date === h.date)
        );
        if (target) {
          target.owner = ownerId;
          target.synced = true;
          save(latest);
        } else {
          break;
        }
      }
      online = true;
      await refreshRemote();
    } catch {
      failure = 'Não foi possível enviar agora. Relatório mantido salvo no aparelho.';
      clearTimeout(retryTimer);
      retryTimer = setTimeout(send, 45000);
    } finally {
      busy = false;
      show();
    }
  }

  if (upload) {
    upload.onclick = () => {
      void send();
    };
  }
  if (retryBtn) {
    retryBtn.onclick = () => {
      void send();
      void refreshRemote();
    };
  }

  window.addEventListener('online', () => {
    void send();
    void refreshRemote();
  });
  window.addEventListener('offline', show);
  window.addEventListener('storage', (e) => {
    if (e.key === STORE) show();
  });
  window.addEventListener('bipa-saved', () => void send());

  void send();
  void refreshRemote();
}
