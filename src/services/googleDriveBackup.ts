import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signOut,
  GoogleAuthProvider,
  onAuthStateChanged,
  Auth,
  User as FirebaseUser,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { DriveBackupConfig } from '../types';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime?: string;
  modifiedTime?: string;
  size?: string;
}

export interface DriveAuthSnapshot {
  hasToken: boolean;
  googleEmail: string | null;
  firebaseUser: FirebaseUser | null;
}

export type AutoBackupStatus =
  | 'uploaded'
  | 'already_backed_up'
  | 'already_exists_on_drive'
  | 'waiting_for_schedule'
  | 'disabled'
  | 'needs_auth'
  | 'error';

export interface AutoBackupResult {
  status: AutoBackupStatus;
  config?: DriveBackupConfig;
  fileName?: string;
  error?: string;
  activationUrl?: string;
}

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;

// Strict in-memory token storage ONLY (never store OAuth access tokens in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiry = 0;
let cachedGoogleEmail: string | null = null;
let cachedFirebaseUser: FirebaseUser | null = null;
let authListenerInitialized = false;
let autoBackupInFlight: Promise<AutoBackupResult> | null = null;

const authListeners = new Set<(snapshot: DriveAuthSnapshot) => void>();

function notifyAuthListeners() {
  const snapshot = getDriveAuthSnapshot();
  authListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch {
      // Ignore listener errors
    }
  });
}

function getFirebaseAuthInstance(): Auth {
  if (!firebaseApp) {
    firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  if (!firebaseAuth) {
    firebaseAuth = getAuth(firebaseApp);
  }
  return firebaseAuth;
}

export function initGoogleDriveAuth(): void {
  const auth = getFirebaseAuthInstance();
  if (authListenerInitialized) return;
  authListenerInitialized = true;

  onAuthStateChanged(auth, (user) => {
    cachedFirebaseUser = user;
    if (!user) {
      cachedAccessToken = null;
      cachedTokenExpiry = 0;
      cachedGoogleEmail = null;
    } else if (user.email) {
      cachedGoogleEmail = user.email;
    }
    notifyAuthListeners();
  });
}

export function subscribeDriveAuthState(listener: (snapshot: DriveAuthSnapshot) => void): () => void {
  initGoogleDriveAuth();
  authListeners.add(listener);
  listener(getDriveAuthSnapshot());
  return () => {
    authListeners.delete(listener);
  };
}

export function getDriveAuthSnapshot(): DriveAuthSnapshot {
  const validToken = Boolean(cachedAccessToken && Date.now() < cachedTokenExpiry);
  return {
    hasToken: validToken,
    googleEmail: cachedGoogleEmail || cachedFirebaseUser?.email || null,
    firebaseUser: cachedFirebaseUser,
  };
}

export function getDriveAccessToken(): string | null {
  if (cachedAccessToken && Date.now() < cachedTokenExpiry) {
    return cachedAccessToken;
  }
  if (cachedAccessToken && Date.now() >= cachedTokenExpiry) {
    cachedAccessToken = null;
    cachedTokenExpiry = 0;
    notifyAuthListeners();
  }
  return null;
}

export function clearDriveAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiry = 0;
  notifyAuthListeners();
}

export async function googleDriveSignIn(): Promise<{ accessToken: string; email: string | null }> {
  initGoogleDriveAuth();
  const auth = getFirebaseAuthInstance();
  const provider = new GoogleAuthProvider();
  DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;

  if (!accessToken) {
    throw new Error('لم يتم استلام تصريح الوصول إلى Google Drive. يرجى الموافقة على الصلاحية والمحاولة مرة أخرى.');
  }

  cachedAccessToken = accessToken;
  cachedTokenExpiry = Date.now() + 55 * 60 * 1000;
  cachedFirebaseUser = result.user;
  cachedGoogleEmail = result.user.email || cachedGoogleEmail;
  notifyAuthListeners();

  return {
    accessToken,
    email: cachedGoogleEmail,
  };
}

export async function googleDriveSignOut(): Promise<void> {
  const auth = getFirebaseAuthInstance();
  cachedAccessToken = null;
  cachedTokenExpiry = 0;
  cachedGoogleEmail = null;
  cachedFirebaseUser = null;
  await signOut(auth);
  notifyAuthListeners();
}

export function getCairoDateString(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
}

export function getCairoTimeString(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

export function getBackupFilenameForDate(dateStr: string): string {
  return `highcare_erb_backup_${dateStr}.json`;
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

class DriveUnauthorizedError extends Error {
  constructor(message = 'انتهت صلاحية جلسة Google Drive، يرجى إعادة الربط بحساب Google.') {
    super(message);
    this.name = 'DriveUnauthorizedError';
  }
}

export class DriveApiDisabledError extends Error {
  activationUrl: string;
  projectId: string;

  constructor(activationUrl: string, projectId: string) {
    super(
      `خدمة Google Drive API غير مفعّلة بعد في مشروع Google Cloud (${projectId}). يرجى تفعيلها من الرابط ثم إعادة المحاولة.`
    );
    this.name = 'DriveApiDisabledError';
    this.activationUrl = activationUrl;
    this.projectId = projectId;
  }
}

export function isDriveApiDisabledError(err: unknown): err is DriveApiDisabledError {
  return err instanceof DriveApiDisabledError;
}

async function parseDriveApiError(res: Response, fallbackPrefix: string): Promise<Error> {
  const rawText = await res.text().catch(() => '');
  let parsed: any = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  const errObj = parsed?.error;
  const reasons: string[] = [];
  if (Array.isArray(errObj?.errors)) {
    errObj.errors.forEach((item: any) => {
      if (item?.reason) reasons.push(String(item.reason));
    });
  }
  let activationUrl = '';
  let projectId = firebaseConfig.messagingSenderId || '838965041528';

  if (Array.isArray(errObj?.details)) {
    errObj.details.forEach((det: any) => {
      if (det?.reason) reasons.push(String(det.reason));
      if (det?.metadata?.activationUrl) activationUrl = String(det.metadata.activationUrl);
      if (det?.metadata?.containerInfo) projectId = String(det.metadata.containerInfo);
    });
  }

  const rawMsg = typeof errObj?.message === 'string' ? errObj.message : rawText;
  const isServiceDisabled =
    reasons.includes('SERVICE_DISABLED') ||
    reasons.includes('accessNotConfigured') ||
    rawMsg.includes('Google Drive API has not been used in project') ||
    rawMsg.includes('drive.googleapis.com');

  if (isServiceDisabled) {
    const url =
      activationUrl ||
      `https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=${projectId}`;
    return new DriveApiDisabledError(url, projectId);
  }

  const cleanMsg = typeof errObj?.message === 'string' ? errObj.message : rawText.slice(0, 200);
  return new Error(cleanMsg ? `${fallbackPrefix} (${res.status}): ${cleanMsg}` : `${fallbackPrefix} (${res.status})`);
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    clearDriveAccessToken();
    throw new DriveUnauthorizedError();
  }

  return response;
}

export async function ensureBackupFolder(
  accessToken: string,
  folderName: string,
  cachedFolderId?: string | null
): Promise<string> {
  const normalizedName = folderName.trim() || 'HighCare Backups';

  if (cachedFolderId) {
    try {
      const checkRes = await driveFetch(
        `${DRIVE_API_BASE}/files/${encodeURIComponent(cachedFolderId)}?fields=id,name,mimeType,trashed`,
        accessToken
      );
      if (checkRes.ok) {
        const meta = await checkRes.json();
        if (
          meta?.id &&
          !meta.trashed &&
          meta.mimeType === 'application/vnd.google-apps.folder' &&
          meta.name === normalizedName
        ) {
          return meta.id;
        }
      }
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) throw err;
    }
  }

  const query = `mimeType='application/vnd.google-apps.folder' and name='${escapeDriveQueryValue(normalizedName)}' and trashed=false`;
  const searchRes = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=5`,
    accessToken
  );

  if (!searchRes.ok) {
    throw await parseDriveApiError(searchRes, 'فشل البحث عن مجلد النسخ الاحتياطي في Google Drive');
  }

  const searchData = await searchRes.json();
  if (Array.isArray(searchData.files) && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await driveFetch(`${DRIVE_API_BASE}/files?fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: normalizedName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (!createRes.ok) {
    throw await parseDriveApiError(createRes, `فشل إنشاء مجلد "${normalizedName}" على Google Drive`);
  }

  const created = await createRes.json();
  return created.id;
}

export async function findDailyBackupFile(
  accessToken: string,
  folderId: string,
  fileName: string
): Promise<DriveBackupFile | null> {
  const query = `'${escapeDriveQueryValue(folderId)}' in parents and name='${escapeDriveQueryValue(fileName)}' and trashed=false`;
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&fields=files(id,name,createdTime,modifiedTime,size)&pageSize=5`,
    accessToken
  );

  if (!res.ok) {
    throw await parseDriveApiError(res, 'تعذر التحقق من ملفات النسخ الاحتياطي على Google Drive');
  }

  const data = await res.json();
  if (Array.isArray(data.files) && data.files.length > 0) {
    return data.files[0];
  }
  return null;
}

export async function listDriveBackups(
  accessToken: string,
  folderId: string
): Promise<DriveBackupFile[]> {
  const query = `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`;
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}&orderBy=modifiedTime%20desc&pageSize=30&fields=files(id,name,createdTime,modifiedTime,size)`,
    accessToken
  );

  if (!res.ok) {
    throw await parseDriveApiError(res, 'تعذر جلب قائمة النسخ الاحتياطية من Google Drive');
  }

  const data = await res.json();
  return Array.isArray(data.files) ? data.files : [];
}

export async function uploadJsonToDrive(
  accessToken: string,
  params: {
    folderId: string;
    fileName: string;
    content: string;
    existingFileId?: string | null;
  }
): Promise<DriveBackupFile> {
  const boundary = `highcare_boundary_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata = params.existingFileId
    ? { name: params.fileName, mimeType: 'application/json' }
    : { name: params.fileName, mimeType: 'application/json', parents: [params.folderId] };

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${params.content}\r\n` +
    `--${boundary}--`;

  const isUpdate = Boolean(params.existingFileId);
  const endpoint = isUpdate
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(params.existingFileId!)}?uploadType=multipart&fields=id,name,createdTime,modifiedTime,size`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,createdTime,modifiedTime,size`;

  const res = await driveFetch(endpoint, accessToken, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) {
    throw await parseDriveApiError(res, 'فشل رفع النسخة الاحتياطية إلى Google Drive');
  }

  return res.json();
}

export async function downloadDriveFileJson(accessToken: string, fileId: string): Promise<any> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );

  if (!res.ok) {
    throw await parseDriveApiError(res, 'تعذر تحميل ملف النسخة الاحتياطية من Google Drive');
  }

  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('ملف النسخة الاحتياطية على Google Drive ليس بصيغة JSON صالحة');
  }
}

export async function deleteDriveBackupFile(accessToken: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );

  if (!res.ok && res.status !== 204) {
    throw await parseDriveApiError(res, 'تعذر حذف الملف من Google Drive');
  }
}

export async function fetchAppDriveBackupConfig(appToken: string): Promise<DriveBackupConfig> {
  const res = await fetch('/api/backup/drive-config', {
    headers: { Authorization: `Bearer ${appToken}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'تعذر جلب إعدادات النسخ الاحتياطي التلقائي');
  }
  return res.json();
}

export async function saveAppDriveBackupConfig(
  appToken: string,
  payload: {
    enabled?: boolean;
    folderName?: string;
    backupTime?: string;
    folderId?: string | null;
    googleEmail?: string | null;
  }
): Promise<DriveBackupConfig> {
  const res = await fetch('/api/backup/drive-config', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${appToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'فشل حفظ إعدادات النسخ الاحتياطي التلقائي');
  }
  window.dispatchEvent(new CustomEvent('hicare-drive-backup-updated', { detail: data }));
  return data;
}

export async function recordAppDriveBackup(
  appToken: string,
  payload: {
    date?: string;
    fileId?: string;
    fileName?: string;
    folderId?: string | null;
    googleEmail?: string | null;
    mode?: 'auto' | 'manual' | 'sync';
    error?: string;
  }
): Promise<DriveBackupConfig> {
  const res = await fetch('/api/backup/drive-record', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${appToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'فشل تسجيل حالة النسخة الاحتياطية');
  }
  window.dispatchEvent(new CustomEvent('hicare-drive-backup-updated', { detail: data }));
  return data;
}

export async function fetchFullBackupJsonText(
  appToken: string,
  mode: 'drive_auto' | 'drive_manual' = 'drive_auto'
): Promise<string> {
  const res = await fetch(`/api/backup/download?mode=${mode}`, {
    headers: { Authorization: `Bearer ${appToken}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'تعذر تجهيز ملف النسخة الاحتياطية من الخادم');
  }
  return res.text();
}

export async function runAutoDailyDriveBackup(
  appToken: string,
  options?: { ignoreScheduleTime?: boolean }
): Promise<AutoBackupResult> {
  if (autoBackupInFlight) {
    return autoBackupInFlight;
  }

  autoBackupInFlight = (async (): Promise<AutoBackupResult> => {
    try {
      const config = await fetchAppDriveBackupConfig(appToken);
      const todayDate = config.todayDate || getCairoDateString();
      const backupTime = config.backupTime || '04:00';
      const currentTime = config.currentTime || getCairoTimeString();

      if (!config.enabled) {
        return { status: 'disabled', config };
      }

      if (config.lastBackupDate === todayDate) {
        return { status: 'already_backed_up', config };
      }

      if (!options?.ignoreScheduleTime && currentTime < backupTime) {
        return { status: 'waiting_for_schedule', config };
      }

      const accessToken = getDriveAccessToken();
      if (!accessToken) {
        return { status: 'needs_auth', config };
      }

      const googleEmail = cachedGoogleEmail || cachedFirebaseUser?.email || config.googleEmail || null;
      const folderId = await ensureBackupFolder(accessToken, config.folderName, config.folderId);
      const fileName = getBackupFilenameForDate(todayDate);

      // Automatic daily backup never overwrites an existing file for today; if it exists, sync record
      const existingFile = await findDailyBackupFile(accessToken, folderId, fileName);
      if (existingFile) {
        const synced = await recordAppDriveBackup(appToken, {
          date: todayDate,
          fileId: existingFile.id,
          fileName: existingFile.name,
          folderId,
          googleEmail,
          mode: 'sync',
        });
        return { status: 'already_exists_on_drive', config: synced, fileName: existingFile.name };
      }

      const backupJsonText = await fetchFullBackupJsonText(appToken, 'drive_auto');
      const uploadedFile = await uploadJsonToDrive(accessToken, {
        folderId,
        fileName,
        content: backupJsonText,
      });

      const updated = await recordAppDriveBackup(appToken, {
        date: todayDate,
        fileId: uploadedFile.id,
        fileName: uploadedFile.name,
        folderId,
        googleEmail,
        mode: 'auto',
      });

      return {
        status: 'uploaded',
        config: updated,
        fileName: uploadedFile.name,
      };
    } catch (err: any) {
      if (err instanceof DriveUnauthorizedError) {
        return { status: 'needs_auth' };
      }
      const message = err?.message || 'تعذر تنفيذ النسخ الاحتياطي التلقائي على Google Drive';
      const activationUrl = err instanceof DriveApiDisabledError ? err.activationUrl : undefined;
      try {
        await recordAppDriveBackup(appToken, { error: message });
      } catch {
        // Ignore secondary error
      }
      return { status: 'error', error: message, activationUrl };
    } finally {
      autoBackupInFlight = null;
    }
  })();

  return autoBackupInFlight;
}

export function isDriveAuthError(err: unknown): boolean {
  return err instanceof DriveUnauthorizedError;
}
