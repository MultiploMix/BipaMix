/* V139 - Central MM Supabase Cloud Sync (substitui 100% o Firebase Firestore).
   Conecta o catálogo compartilhado de EANs e o histórico de cores aleatórias do BipaMix
   diretamente ao mesmo banco Supabase da Central MM ERP via API oficial. */
import { connectReports } from './color-cloud.js';

const SYNC_URL = 'https://central-mm-estoque.vercel.app/api/bipamix/sync';
const CACHE_KEY = 'bipamix_supabase_eans_cache_v1';
const emit = (type, data = {}) => window.BipadorCloudUI?.({ type, ...data });

function normalizeRow(row) {
  return {
    ean: String(row.ean || '').trim(),
    sku: String(row.sku || '').trim(),
    produto: String(row.produto || '').trim(),
    cor: String(row.cor || '').trim(),
    tamanho: String(row.tamanho || '').trim(),
    variacoes: String(row.variacoes || '').trim(),
    aleatoria: !!row.aleatoria,
  };
}

function makeCloudId() {
  return 'ean_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

const teamUser = { uid: 'central-mm-supabase', email: 'Central MM · Supabase' };
let connected = false;
let writing = false;
let lastRows = [];

function saveCache(rows) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(rows));
  } catch {}
}

function loadCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

async function fetchRemoteCatalog(quiet = false) {
  if (writing) return;
  if (!quiet && !connected) emit('connecting');
  try {
    const res = await fetch(SYNC_URL + '?mode=eans', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data?.ok) throw new Error(data?.error || 'Falha ao ler catálogo do Supabase');
    const rows = Array.isArray(data.eans) ? data.eans : [];
    lastRows = rows;
    connected = true;
    saveCache(rows);
    emit('snapshot', { rows, fromCache: false });
    emit('online', {
      message: rows.length
        ? `${rows.length} associações sincronizadas no Supabase da Central MM.`
        : 'Conectado ao Supabase da Central MM.',
    });
  } catch (err) {
    connected = false;
    const cached = lastRows.length ? lastRows : loadCache();
    if (cached.length) {
      emit('snapshot', { rows: cached, fromCache: true });
    }
    emit('offline', { message: err?.message || 'Sem conexão com a Central MM.' });
  }
}

emit('configured', { configured: true });

window.BipadorCloud = {
  provider: 'supabase',
  currentUser: () => teamUser,
  canEdit: () => connected && !writing,
  signIn: async () => {
    await fetchRemoteCatalog(false);
    return { user: teamUser };
  },
  signOut: async () => {
    await fetchRemoteCatalog(false);
  },
  pullSnapshot: () => {
    void fetchRemoteCatalog(true);
  },
  async writeCatalog(before, after) {
    if (!connected || writing) {
      throw new Error('Sem conexão com o Supabase da Central MM ou sincronização em andamento.');
    }
    writing = true;
    try {
      const oldMap = new Map((before || []).filter((x) => x.__cloudId).map((x) => [x.__cloudId, x]));
      const newMap = new Map();
      const upserts = [];
      const deletes = [];

      for (const r of after || []) {
        if (!r.__cloudId) r.__cloudId = makeCloudId();
        newMap.set(r.__cloudId, r);
        const prev = oldMap.get(r.__cloudId);
        if (!prev || JSON.stringify(normalizeRow(prev)) !== JSON.stringify(normalizeRow(r))) {
          upserts.push({ id: r.__cloudId, ...normalizeRow(r) });
        }
      }
      for (const [id] of oldMap) {
        if (!newMap.has(id)) deletes.push(id);
      }

      const actor = (() => {
        try {
          const s = JSON.parse(localStorage.getItem('shopee_session_v46_catalogo_compartilhado_teste') || 'null');
          return s?.nome || 'BipaMix';
        } catch {
          return 'BipaMix';
        }
      })();

      const chunkSize = 250;
      const maxLoops = Math.max(1, Math.ceil(upserts.length / chunkSize));
      for (let i = 0; i < maxLoops; i++) {
        const upChunk = upserts.slice(i * chunkSize, (i + 1) * chunkSize);
        const delChunk = i === 0 ? deletes : [];
        if (!upChunk.length && !delChunk.length) continue;
        const res = await fetch(SYNC_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_catalog_eans',
            upserts: upChunk,
            deletes: delChunk,
            actor,
          }),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j?.ok) {
          throw new Error(j?.error || 'Erro ao gravar no Supabase (HTTP ' + res.status + ')');
        }
      }

      lastRows = (after || []).map((r) => ({ ...normalizeRow(r), __cloudId: r.__cloudId }));
      saveCache(lastRows);
    } finally {
      writing = false;
      emit('snapshot', { rows: lastRows, fromCache: false });
      if (connected) {
        emit('online', { message: `${lastRows.length} associações salvas no Supabase da Central MM.` });
      }
    }
  },
};

connectReports();
void fetchRemoteCatalog(false);
setInterval(() => {
  if (!document.hidden && navigator.onLine) void fetchRemoteCatalog(true);
}, 45000);
window.addEventListener('online', () => void fetchRemoteCatalog(false));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && navigator.onLine) void fetchRemoteCatalog(true);
});
