/**
 * Encrypted-at-rest storage for personal data (complaints, name, evidence photos).
 *
 * - AES-256-GCM via the browser's WebCrypto API.
 * - The key is generated on the device and stored NON-EXTRACTABLE in IndexedDB, so the
 *   key material can't be read by scripts or copied out together with localStorage.
 * - Ciphertext lives in localStorage (key `takrar_enc_<name>`) with a fresh random IV per write.
 * - If WebCrypto is unavailable (e.g. plain http on a non-localhost address) it falls back to
 *   plain localStorage so the prototype keeps working. Old plain data is migrated automatically.
 */
const DB_NAME = 'takrar_secure';
const STORE = 'keys';
const KEY_ID = 'main';

export const secureAvailable = () =>
  typeof crypto !== 'undefined' && !!crypto.subtle && typeof indexedDB !== 'undefined';

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};

const fromB64 = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const openDb = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const idb = (db, mode, fn) =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });

let keyPromise = null;
const getKey = () => {
  if (!keyPromise) {
    keyPromise = (async () => {
      const db = await openDb();
      let key = await idb(db, 'readonly', (s) => s.get(KEY_ID));
      if (!key) {
        key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        await idb(db, 'readwrite', (s) => s.put(key, KEY_ID));
      }
      return key;
    })();
    keyPromise.catch(() => { keyPromise = null; });
  }
  return keyPromise;
};

const encKey = (name) => `takrar_enc_${name}`;
const legacyKey = (name) => `takrar_${name}`;

export async function saveSecure(name, value) {
  const json = JSON.stringify(value);
  if (!secureAvailable()) {
    localStorage.setItem(legacyKey(name), json);
    return;
  }
  try {
    const key = await getKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json));
    localStorage.setItem(encKey(name), JSON.stringify({ v: 1, iv: toB64(iv), ct: toB64(ct) }));
    localStorage.removeItem(legacyKey(name)); // never leave a readable copy behind
  } catch (e) {
    console.error('Secure save failed', e);
  }
}

export async function loadSecure(name, fallback = null) {
  try {
    const stored = localStorage.getItem(encKey(name));
    if (stored && secureAvailable()) {
      const { iv, ct } = JSON.parse(stored);
      const key = await getKey();
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv) }, key, fromB64(ct));
      return JSON.parse(new TextDecoder().decode(plain));
    }
    const legacy = localStorage.getItem(legacyKey(name)); // older plain data -> migrated on next save
    if (legacy) return JSON.parse(legacy);
  } catch (e) {
    console.error('Secure load failed', e);
  }
  return fallback;
}
