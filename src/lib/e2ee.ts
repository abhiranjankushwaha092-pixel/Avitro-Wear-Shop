// Real client-side Web Crypto End-to-End Encryption (ECDH P-256 + HKDF-SHA256 + AES-256-GCM)
// Private keys are persisted locally in IndexedDB and never transmitted in plaintext.

const DB_NAME = 'avitro_e2ee_keystore';
const STORE_NAME = 'keypairs';

export interface StoredKeyRecord {
  uid: string;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  fingerprint: string;
  keyVersion: number;
  createdAt: string;
}

export interface EncryptedEnvelope {
  v: 1;
  alg: 'ECDH-P256-AES-256-GCM';
  senderPubKeyJwk: JsonWebKey;
  senderFingerprint: string;
  iv: string;
  ciphertext: string;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getStoredKeyRecord(uid: string): Promise<StoredKeyRecord | null> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(uid);
    req.onsuccess = () => resolve((req.result as StoredKeyRecord | undefined) || null);
    req.onerror = () => reject(req.error);
  });
}

async function saveStoredKeyRecord(record: StoredKeyRecord): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function computeKeyFingerprint(publicKeyJwk: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({
    crv: publicKeyJwk.crv,
    kty: publicKeyJwk.kty,
    x: publicKeyJwk.x,
    y: publicKeyJwk.y,
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
  return hex;
}

export async function ensureUserE2EEIdentity(uid: string): Promise<StoredKeyRecord> {
  const existing = await getStoredKeyRecord(uid);
  if (existing) return existing;

  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits'],
  );

  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const fingerprint = await computeKeyFingerprint(publicKeyJwk);

  const record: StoredKeyRecord = {
    uid,
    publicKeyJwk,
    privateKeyJwk,
    fingerprint,
    keyVersion: 1,
    createdAt: new Date().toISOString(),
  };

  await saveStoredKeyRecord(record);
  return record;
}

export async function rotateUserE2EEIdentity(uid: string): Promise<StoredKeyRecord> {
  const existing = await getStoredKeyRecord(uid);
  const nextVersion = (existing?.keyVersion || 0) + 1;
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits'],
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const fingerprint = await computeKeyFingerprint(publicKeyJwk);

  const record: StoredKeyRecord = {
    uid,
    publicKeyJwk,
    privateKeyJwk,
    fingerprint,
    keyVersion: nextVersion,
    createdAt: new Date().toISOString(),
  };
  await saveStoredKeyRecord(record);
  return record;
}

async function deriveSharedAesKey(
  ownPrivateKeyJwk: JsonWebKey,
  peerPublicKeyJwk: JsonWebKey,
  saltContext: string,
): Promise<CryptoKey> {
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    ownPrivateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    peerPublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256,
  );

  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(saltContext),
      info: new TextEncoder().encode('AVITRO-E2EE-v1'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptForPeer(
  ownRecord: StoredKeyRecord,
  peerPublicKeyJwk: JsonWebKey,
  plaintext: string,
  context = 'avitro-channel',
): Promise<EncryptedEnvelope> {
  const aesKey = await deriveSharedAesKey(ownRecord.privateKeyJwk, peerPublicKeyJwk, context);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(plaintext),
  );

  return {
    v: 1,
    alg: 'ECDH-P256-AES-256-GCM',
    senderPubKeyJwk: ownRecord.publicKeyJwk,
    senderFingerprint: ownRecord.fingerprint,
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encryptedBuffer)),
  };
}

export async function decryptFromPeer(
  ownRecord: StoredKeyRecord,
  peerPublicKeyJwk: JsonWebKey,
  ivB64: string,
  ciphertextB64: string,
  context = 'avitro-channel',
): Promise<string> {
  const aesKey = await deriveSharedAesKey(ownRecord.privateKeyJwk, peerPublicKeyJwk, context);
  const iv = fromBase64(ivB64);
  const ciphertext = fromBase64(ciphertextB64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    aesKey,
    new Uint8Array(ciphertext),
  );
  return new TextDecoder().decode(plainBuf);
}

// Personal vault encryption (for saved addresses / local private records)
export async function encryptPersonalVault(
  ownRecord: StoredKeyRecord,
  plaintext: string,
): Promise<string> {
  const envelope = await encryptForPeer(
    ownRecord,
    ownRecord.publicKeyJwk,
    plaintext,
    'avitro-personal-vault',
  );
  return JSON.stringify(envelope);
}

export async function decryptPersonalVault(
  ownRecord: StoredKeyRecord,
  envelopeJson: string,
): Promise<string> {
  const parsed = JSON.parse(envelopeJson) as EncryptedEnvelope;
  return decryptFromPeer(
    ownRecord,
    parsed.senderPubKeyJwk,
    parsed.iv,
    parsed.ciphertext,
    'avitro-personal-vault',
  );
}

// Passphrase-protected key backup (PBKDF2-SHA256 + AES-256-GCM)
export async function exportEncryptedKeyBackup(
  record: StoredKeyRecord,
  passphrase: string,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const wrapKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrapKey,
    new TextEncoder().encode(JSON.stringify(record)),
  );
  return JSON.stringify({
    v: 1,
    kdf: 'PBKDF2-SHA256',
    salt: toBase64(salt),
    iv: toBase64(iv),
    payload: toBase64(new Uint8Array(cipher)),
  });
}

export async function importEncryptedKeyBackup(
  uid: string,
  backupJson: string,
  passphrase: string,
): Promise<StoredKeyRecord> {
  const parsed = JSON.parse(backupJson) as { salt: string; iv: string; payload: string };
  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const payload = fromBase64(parsed.payload);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  const unwrapKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new Uint8Array(salt), iterations: 150000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    unwrapKey,
    new Uint8Array(payload),
  );
  const record = JSON.parse(new TextDecoder().decode(plain)) as StoredKeyRecord;
  if (record.uid !== uid) {
    throw new Error('Backup key belongs to a different user account.');
  }
  await saveStoredKeyRecord(record);
  return record;
}
