import { BOOK_PROGRESS_KEY, STORAGE_KEY } from '../config/constants';
import { computeProgressMetrics, normalizeSegmentsArray } from '../utils/progressUtils';

const GOOGLE_SESSION_KEY = 'texto_a_voz_google_session_v1';
const DRIVE_FILE_NAME = 'texto-a-voz-progress.json';
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

function nowIso() {
  return new Date().toISOString();
}

function toMs(val) {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function safeParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function normalizeBookEntry(entry = {}) {
  const totalLength = Math.max(0, Number(entry.totalLength || 0));
  const totalSegments = Math.max(0, Number(entry.totalSegments || 0));
  const completedSegments = normalizeSegmentsArray(
    entry.completedSegments,
    totalSegments > 0 ? totalSegments : 100
  );
  const completedCount = Math.max(0, Number(entry.completedCount || 0));
  const cursorPos = Math.max(0, Number(entry.cursorPos ?? entry.lastReadOffset ?? 0));
  const lastReadOffset = Math.max(0, Number(entry.lastReadOffset ?? cursorPos));

  return {
    cursorPos,
    lastReadOffset,
    totalLength,
    totalSegments,
    completedSegments,
    completedCount,
    lastCompletedAt: entry.lastCompletedAt || null,
    updatedAt: toMs(entry.updatedAt) || Date.now(),
  };
}

/**
 * Lee el estado actual desde las claves reales de localStorage de la app.
 */
export function exportProgressSnapshot() {
  const ttsState = safeParse(localStorage.getItem(STORAGE_KEY), {}) || {};
  const rawBooksMap = safeParse(localStorage.getItem(BOOK_PROGRESS_KEY), {}) || {};

  const books = {};
  for (const [bookKey, entry] of Object.entries(rawBooksMap)) {
    if (!bookKey || !entry || typeof entry !== 'object') continue;
    books[bookKey] = normalizeBookEntry(entry);
  }

  const activeBook =
    ttsState.activeBook && typeof ttsState.activeBook === 'object' && ttsState.activeBook.title
      ? ttsState.activeBook
      : null;

  const text = typeof ttsState.text === 'string' ? ttsState.text : '';
  const cursorPos = Math.max(0, Number(ttsState.cursorPos ?? ttsState.lastReadOffset ?? 0));
  const lastReadOffset = Math.max(0, Number(ttsState.lastReadOffset ?? cursorPos));
  const completedSegments = Array.isArray(ttsState.completedSegments)
    ? ttsState.completedSegments
    : [];
  const completedCount = Math.max(0, Number(ttsState.completedCount || 0));

  const preferences = {
    fontSize: ttsState.fontSize,
    rate: ttsState.rate,
    chunkMaxChars: ttsState.chunkMaxChars,
    voiceName: ttsState.voiceName || '',
    updatedAt: toMs(ttsState.updatedAt) || Date.now(),
  };

  const maxBookUpdatedAt = Object.values(books).reduce(
    (max, b) => Math.max(max, toMs(b.updatedAt)),
    0
  );

  return {
    version: 1,
    exportedAt: nowIso(),
    updatedAt: Math.max(Date.now(), toMs(ttsState.updatedAt), maxBookUpdatedAt),
    preferences,
    activeBook,
    text,
    cursorPos,
    lastReadOffset,
    completedSegments,
    completedCount,
    hasValidCursor: Boolean(ttsState.hasValidCursor) || cursorPos > 0,
    books,
  };
}

/**
 * Fusiona progreso remoto y local conservando el mayor avance o marca de tiempo más reciente.
 */
export function mergeProgressSnapshot(remoteData, localData = exportProgressSnapshot()) {
  const local = localData || exportProgressSnapshot();
  if (!remoteData || typeof remoteData !== 'object') {
    return {
      ...local,
      updatedAt: Math.max(toMs(local.updatedAt), Date.now()),
    };
  }

  const localTime = toMs(local.updatedAt);
  const remoteTime = toMs(remoteData.updatedAt);

  const localPrefTime = toMs(local.preferences?.updatedAt) || localTime;
  const remotePrefTime = toMs(remoteData.preferences?.updatedAt) || remoteTime;
  const preferences =
    remotePrefTime >= localPrefTime
      ? { ...(local.preferences || {}), ...(remoteData.preferences || {}), updatedAt: Math.max(remotePrefTime, localPrefTime) }
      : { ...(remoteData.preferences || {}), ...(local.preferences || {}), updatedAt: Math.max(remotePrefTime, localPrefTime) };

  const remoteBooksRaw = remoteData.books && typeof remoteData.books === 'object' ? remoteData.books : {};
  const localBooksRaw = local.books && typeof local.books === 'object' ? local.books : {};
  const allBookKeys = new Set([...Object.keys(localBooksRaw), ...Object.keys(remoteBooksRaw)]);
  const mergedBooks = {};

  for (const key of allBookKeys) {
    const lRaw = localBooksRaw[key];
    const rRaw = remoteBooksRaw[key];

    if (lRaw && !rRaw) {
      mergedBooks[key] = normalizeBookEntry(lRaw);
      continue;
    }
    if (rRaw && !lRaw) {
      mergedBooks[key] = normalizeBookEntry(rRaw);
      continue;
    }

    const l = normalizeBookEntry(lRaw);
    const r = normalizeBookEntry(rRaw);
    const totalLen = Math.max(l.totalLength, r.totalLength);
    const lMetrics = computeProgressMetrics(l, totalLen || null);
    const rMetrics = computeProgressMetrics(r, totalLen || null);

    const bestSegmentsSet = new Set([...l.completedSegments, ...r.completedSegments]);
    const bestCompletedCount = Math.max(l.completedCount, r.completedCount);
    const bestUpdatedAt = Math.max(l.updatedAt, r.updatedAt);
    const bestLastCompletedAt =
      toMs(r.lastCompletedAt) >= toMs(l.lastCompletedAt)
        ? r.lastCompletedAt || l.lastCompletedAt
        : l.lastCompletedAt || r.lastCompletedAt;

    let chosenCursor = l.cursorPos;
    let chosenOffset = l.lastReadOffset;
    if (rMetrics.percent > lMetrics.percent) {
      chosenCursor = r.cursorPos;
      chosenOffset = r.lastReadOffset;
    } else if (rMetrics.percent === lMetrics.percent) {
      chosenCursor = Math.max(l.cursorPos, r.cursorPos);
      chosenOffset = Math.max(l.lastReadOffset, r.lastReadOffset);
    }

    const totalSegs = Math.max(l.totalSegments, r.totalSegments, lMetrics.totalSegments, rMetrics.totalSegments);
    mergedBooks[key] = normalizeBookEntry({
      cursorPos: chosenCursor,
      lastReadOffset: chosenOffset,
      totalLength: totalLen,
      totalSegments: totalSegs,
      completedSegments: normalizeSegmentsArray(Array.from(bestSegmentsSet), totalSegs > 0 ? totalSegs : 100),
      completedCount: bestCompletedCount,
      lastCompletedAt: bestLastCompletedAt,
      updatedAt: bestUpdatedAt,
    });
  }

  const localActiveKey = local.activeBook?.key || '';
  const remoteActiveKey = remoteData.activeBook?.key || '';
  const sameBook = Boolean(localActiveKey && remoteActiveKey && localActiveKey === remoteActiveKey);

  let activeBook = local.activeBook || null;
  let text = typeof local.text === 'string' ? local.text : '';
  let cursorPos = Number(local.cursorPos || 0);
  let lastReadOffset = Number(local.lastReadOffset || 0);
  let completedSegments = Array.isArray(local.completedSegments) ? [...local.completedSegments] : [];
  let completedCount = Number(local.completedCount || 0);

  if (sameBook) {
    const bookEntry = mergedBooks[localActiveKey];
    activeBook = remoteTime >= localTime && remoteData.activeBook ? remoteData.activeBook : local.activeBook;
    text = text.length >= String(remoteData.text || '').length ? text : String(remoteData.text || '');
    if (bookEntry) {
      cursorPos = bookEntry.cursorPos;
      lastReadOffset = bookEntry.lastReadOffset;
      completedSegments = bookEntry.completedSegments;
      completedCount = bookEntry.completedCount;
    } else {
      cursorPos = Math.max(cursorPos, Number(remoteData.cursorPos || 0));
      lastReadOffset = Math.max(lastReadOffset, Number(remoteData.lastReadOffset || 0));
      completedCount = Math.max(completedCount, Number(remoteData.completedCount || 0));
    }
  } else if (!text.trim() && String(remoteData.text || '').trim()) {
    activeBook = remoteData.activeBook || null;
    text = String(remoteData.text || '');
    cursorPos = Number(remoteData.cursorPos || 0);
    lastReadOffset = Number(remoteData.lastReadOffset || 0);
    completedSegments = Array.isArray(remoteData.completedSegments) ? remoteData.completedSegments : [];
    completedCount = Number(remoteData.completedCount || 0);
  } else if (remoteTime > localTime && remoteData.activeBook && !activeBook) {
    activeBook = remoteData.activeBook;
  }

  return {
    version: 1,
    updatedAt: Math.max(Date.now(), localTime, remoteTime),
    preferences,
    activeBook,
    text,
    cursorPos,
    lastReadOffset,
    completedSegments,
    completedCount,
    hasValidCursor: Boolean(local.hasValidCursor) || Boolean(remoteData.hasValidCursor) || cursorPos > 0,
    books: mergedBooks,
  };
}

/**
 * Escribe el snapshot fusionado en las claves reales de localStorage de la aplicación.
 */
export function applySnapshotToLocalStorage(snapshot) {
  const snap = snapshot || exportProgressSnapshot();
  const prevState = safeParse(localStorage.getItem(STORAGE_KEY), {}) || {};
  const prevBooks = safeParse(localStorage.getItem(BOOK_PROGRESS_KEY), {}) || {};

  const mergedBooksMap = { ...prevBooks };
  for (const [key, entry] of Object.entries(snap.books || {})) {
    mergedBooksMap[key] = normalizeBookEntry(entry);
  }
  localStorage.setItem(BOOK_PROGRESS_KEY, JSON.stringify(mergedBooksMap));

  const prefs = snap.preferences || {};
  const nextTtsState = {
    ...prevState,
    ...(typeof prefs.fontSize === 'number' ? { fontSize: prefs.fontSize } : {}),
    ...(typeof prefs.rate === 'number' ? { rate: prefs.rate } : {}),
    ...(typeof prefs.chunkMaxChars === 'number' ? { chunkMaxChars: prefs.chunkMaxChars } : {}),
    ...(typeof prefs.voiceName === 'string' ? { voiceName: prefs.voiceName } : {}),
    text: typeof snap.text === 'string' ? snap.text : (prevState.text || ''),
    activeBook: snap.activeBook !== undefined ? snap.activeBook : (prevState.activeBook || null),
    cursorPos: Number(snap.cursorPos ?? prevState.cursorPos ?? 0),
    lastReadOffset: Number(snap.lastReadOffset ?? snap.cursorPos ?? prevState.lastReadOffset ?? 0),
    completedSegments: Array.isArray(snap.completedSegments)
      ? snap.completedSegments
      : (prevState.completedSegments || []),
    completedCount: Number(snap.completedCount ?? prevState.completedCount ?? 0),
    hasValidCursor: Boolean(snap.hasValidCursor) || Number(snap.cursorPos || 0) > 0,
    updatedAt: Date.now(),
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTtsState));

  return {
    ...snap,
    books: mergedBooksMap,
  };
}

export async function fetchGoogleUserProfile(accessToken) {
  if (!accessToken) return null;
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      name: data.name || '',
      email: data.email || '',
      picture: data.picture || '',
    };
  } catch {
    return null;
  }
}

export function requestGoogleDriveToken(clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID) {
  return new Promise((resolve, reject) => {
    if (!clientId) {
      reject(new Error('Falta configurar VITE_GOOGLE_CLIENT_ID en .env'));
      return;
    }
    const gis = window.google?.accounts?.oauth2;
    if (!gis?.initTokenClient) {
      reject(new Error('Google Identity Services no está cargado en la página'));
      return;
    }

    const tokenClient = gis.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      callback: async (tokenResponse) => {
        if (tokenResponse?.error) {
          reject(new Error(tokenResponse.error_description || tokenResponse.error));
          return;
        }
        const accessToken = tokenResponse.access_token;
        const user = await fetchGoogleUserProfile(accessToken);
        const session = {
          accessToken,
          user,
          expiresAt: Date.now() + (Number(tokenResponse.expires_in) || 3600) * 1000,
        };
        localStorage.setItem(GOOGLE_SESSION_KEY, JSON.stringify(session));
        resolve(session);
      },
    });

    tokenClient.requestAccessToken({ prompt: '' });
  });
}

export function getStoredGoogleSession() {
  const session = safeParse(localStorage.getItem(GOOGLE_SESSION_KEY), null);
  if (!session?.accessToken) return null;
  if (session.expiresAt && Date.now() > session.expiresAt - 10_000) return null;
  return session;
}

export function clearGoogleSession() {
  const existing = safeParse(localStorage.getItem(GOOGLE_SESSION_KEY), null);
  localStorage.removeItem(GOOGLE_SESSION_KEY);
  if (existing?.accessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(existing.accessToken, () => {});
    } catch {}
  }
}

async function findDriveProgressFile(accessToken) {
  const query = encodeURIComponent(`name = '${DRIVE_FILE_NAME}' and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Error al buscar en Google Drive (${res.status})`);
  }
  const data = await res.json();
  return data.files?.[0] || null;
}

async function downloadDriveProgressJson(accessToken, fileId) {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Error al descargar el JSON de Drive (${res.status})`);
  }
  return res.json();
}

async function uploadDriveProgressJson(accessToken, payload, existingFileId = null) {
  const boundary = '-------tav_drive_sync_boundary';
  const metadata = { name: DRIVE_FILE_NAME, mimeType: 'application/json' };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const url = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

  const method = existingFileId ? 'PATCH' : 'POST';
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`Error al guardar el JSON en Google Drive (${res.status})`);
  }
  return res.json();
}

export async function syncWithGoogleDrive(accessToken) {
  if (!accessToken) {
    throw new Error('Token de acceso de Google no disponible');
  }

  const localSnap = exportProgressSnapshot();
  const remoteFile = await findDriveProgressFile(accessToken);

  if (!remoteFile) {
    await uploadDriveProgressJson(accessToken, localSnap, null);
    const saved = applySnapshotToLocalStorage(localSnap);
    return { status: 'uploaded_initial', snapshot: saved };
  }

  const remoteSnap = await downloadDriveProgressJson(accessToken, remoteFile.id);
  const merged = mergeProgressSnapshot(remoteSnap, localSnap);
  const savedLocal = applySnapshotToLocalStorage(merged);
  await uploadDriveProgressJson(accessToken, savedLocal, remoteFile.id);

  return { status: 'merged_and_synced', snapshot: savedLocal };
}
