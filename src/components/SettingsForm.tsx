import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Settings as SettingsIcon,
  Save,
  ShieldCheck,
  Mail,
  Phone,
  MapPin,
  RefreshCw,
  AlertCircle,
  Database,
  Download,
  Upload,
  FileJson,
  CheckCircle2,
  AlertTriangle,
  X,
  Cloud,
  CloudUpload,
  FolderOpen,
  Trash2,
  RotateCcw,
  LogOut as LogOutIcon,
  ExternalLink,
} from 'lucide-react';
import { Settings, DriveBackupConfig } from '../types';
import GoogleSignInButton from './GoogleSignInButton';
import {
  subscribeDriveAuthState,
  DriveAuthSnapshot,
  DriveBackupFile,
  googleDriveSignIn,
  googleDriveSignOut,
  getDriveAccessToken,
  ensureBackupFolder,
  findDailyBackupFile,
  listDriveBackups,
  uploadJsonToDrive,
  downloadDriveFileJson,
  deleteDriveBackupFile,
  fetchAppDriveBackupConfig,
  saveAppDriveBackupConfig,
  recordAppDriveBackup,
  fetchFullBackupJsonText,
  runAutoDailyDriveBackup,
  getCairoDateString,
  getCairoTimeString,
  getBackupFilenameForDate,
  isDriveAuthError,
  isDriveApiDisabledError,
} from '../services/googleDriveBackup';

interface SettingsFormProps {
  token: string;
}

type DriveConfirmAction =
  | { type: 'overwrite'; fileId: string; fileName: string; folderId: string; dateStr: string }
  | { type: 'restore'; file: DriveBackupFile }
  | { type: 'delete'; file: DriveBackupFile };

export default function SettingsForm({ token }: SettingsFormProps) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form State
  const [companyName, setCompanyName] = useState('');
  const [companyNameEn, setCompanyNameEn] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [vatNumber, setVatNumber] = useState('');
  const [invoicePolicy, setInvoicePolicy] = useState('');
  
  const [formLoading, setFormLoading] = useState(false);
  const [formSuccess, setFormSuccess] = useState(false);
  const [formError, setFormError] = useState('');

  // Backup & Restore State
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreConfirmModal, setRestoreConfirmModal] = useState(false);
  const [backupMessage, setBackupMessage] = useState<{ type: 'success' | 'error'; text: string; stats?: any } | null>(null);

  // Google Drive Auto-Backup State
  const [driveConfig, setDriveConfig] = useState<DriveBackupConfig | null>(null);
  const [driveFolderInput, setDriveFolderInput] = useState('HighCare Backups');
  const [driveTimeInput, setDriveTimeInput] = useState('04:00');
  const [driveAuth, setDriveAuth] = useState<DriveAuthSnapshot>({
    hasToken: false,
    googleEmail: null,
    firebaseUser: null,
  });
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [driveFilesLoading, setDriveFilesLoading] = useState(false);
  const [driveSigningIn, setDriveSigningIn] = useState(false);
  const [driveUploadingNow, setDriveUploadingNow] = useState(false);
  const [driveSavingConfig, setDriveSavingConfig] = useState(false);
  const [driveActionBusy, setDriveActionBusy] = useState(false);
  const [driveConfirmAction, setDriveConfirmAction] = useState<DriveConfirmAction | null>(null);
  const [driveActivationUrl, setDriveActivationUrl] = useState<string | null>(null);

  const loadDriveFiles = useCallback(
    async (explicitConfig?: DriveBackupConfig | null) => {
      const accessToken = getDriveAccessToken();
      if (!accessToken) {
        setDriveFiles([]);
        return;
      }
      const activeConfig = explicitConfig ?? driveConfig;
      const folderName = activeConfig?.folderName || 'HighCare Backups';
      setDriveFilesLoading(true);
      try {
        const folderId = await ensureBackupFolder(accessToken, folderName, activeConfig?.folderId);
        setDriveActivationUrl(null);
        if (activeConfig && folderId !== activeConfig.folderId) {
          saveAppDriveBackupConfig(token, { folderId }).catch(() => {});
        }
        const files = await listDriveBackups(accessToken, folderId);
        setDriveFiles(files);
      } catch (err: any) {
        if (isDriveApiDisabledError(err)) {
          setDriveActivationUrl(err.activationUrl);
        } else if (!isDriveAuthError(err)) {
          setBackupMessage({
            type: 'error',
            text: err?.message || 'تعذر جلب قائمة النسخ الاحتياطية من Google Drive',
          });
        }
        setDriveFiles([]);
      } finally {
        setDriveFilesLoading(false);
      }
    },
    [driveConfig, token]
  );

  const loadDriveConfig = useCallback(async () => {
    try {
      const cfg = await fetchAppDriveBackupConfig(token);
      setDriveConfig(cfg);
      setDriveFolderInput(cfg.folderName || 'HighCare Backups');
      setDriveTimeInput(cfg.backupTime || '04:00');
      if (getDriveAccessToken()) {
        loadDriveFiles(cfg);
      }
    } catch {
      // Ignore silent fetch error on mount
    }
  }, [token, loadDriveFiles]);

  const fetchSettings = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/settings', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!response.ok) {
        throw new Error('فشل جلب إعدادات الشركة');
      }
      const data = await response.json();
      setSettings(data);

      // Populate form
      setCompanyName(data.companyName);
      setCompanyNameEn(data.companyNameEn || '');
      setPhone(data.phone);
      setEmail(data.email || '');
      setAddress(data.address || '');
      setVatNumber(data.vatNumber);
      setInvoicePolicy(data.invoicePolicy || '');
    } catch (err: any) {
      setError(err.message || 'حدث خطأ أثناء تحميل الإعدادات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
    loadDriveConfig();
  }, [token]);

  useEffect(() => {
    const unsub = subscribeDriveAuthState((snapshot) => {
      setDriveAuth(snapshot);
      if (!snapshot.hasToken) {
        setDriveFiles([]);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (driveAuth.hasToken && driveConfig) {
      loadDriveFiles(driveConfig);
    }
  }, [driveAuth.hasToken, driveConfig?.folderId, driveConfig?.folderName]);

  useEffect(() => {
    const handleUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<DriveBackupConfig>).detail;
      if (detail) {
        setDriveConfig(detail);
        setDriveFolderInput(detail.folderName || 'HighCare Backups');
        setDriveTimeInput(detail.backupTime || '04:00');
      }
    };
    window.addEventListener('hicare-drive-backup-updated', handleUpdated);
    return () => window.removeEventListener('hicare-drive-backup-updated', handleUpdated);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess(false);

    if (!companyName.trim() || !phone.trim() || !vatNumber.trim()) {
      setFormError('يرجى تعبئة اسم الشركة ورقم الهاتف والرقم الضريبي للشركة');
      return;
    }

    setFormLoading(true);
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          companyName: companyName.trim(),
          companyNameEn: companyNameEn.trim(),
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          vatNumber: vatNumber.trim(),
          invoicePolicy: invoicePolicy.trim()
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'فشل حفظ الإعدادات');
      }

      setSettings(data);
      setFormSuccess(true);
      
      // Auto dismiss success alert
      setTimeout(() => setFormSuccess(false), 5000);
    } catch (err: any) {
      setFormError(err.message || 'حدث خطأ غير متوقع أثناء الاتصال بالخادم');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    setBackupMessage(null);
    try {
      const res = await fetch('/api/backup/download', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'فشل تنزيل النسخة الاحتياطية');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().split('T')[0];
      a.download = `highcare_erb_backup_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setBackupMessage({
        type: 'success',
        text: 'تم تنزيل ملف النسخة الاحتياطية الشاملة بنجاح! يمكنك الاحتفاظ به محلياً.'
      });
    } catch (err: any) {
      setBackupMessage({
        type: 'error',
        text: err.message || 'حدث خطأ أثناء تنزيل النسخة الاحتياطية'
      });
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreFile) return;
    setRestoringBackup(true);
    setBackupMessage(null);
    setRestoreConfirmModal(false);

    try {
      const text = await restoreFile.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('الملف المرفق ليس بصيغة JSON صحيحة');
      }

      const res = await fetch('/api/backup/restore', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ backupData: json })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل استعادة النسخة الاحتياطية');
      }

      setBackupMessage({
        type: 'success',
        text: data.message || 'تمت استعادة كافة البيانات بنجاح!',
        stats: data.stats
      });
      setRestoreFile(null);
      fetchSettings();
    } catch (err: any) {
      setBackupMessage({
        type: 'error',
        text: err.message || 'حدث خطأ أثناء استعادة النسخة الاحتياطية'
      });
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleDriveSignIn = async () => {
    setDriveSigningIn(true);
    setBackupMessage(null);
    setDriveActivationUrl(null);
    try {
      const { email: googleEmail } = await googleDriveSignIn();
      const updatedCfg = await saveAppDriveBackupConfig(token, { googleEmail });
      setDriveConfig(updatedCfg);

      const autoRes = await runAutoDailyDriveBackup(token);
      if (autoRes.config) setDriveConfig(autoRes.config);

      if (autoRes.status === 'uploaded') {
        setDriveActivationUrl(null);
        setBackupMessage({
          type: 'success',
          text: `تم ربط Google Drive ورفع النسخة الاحتياطية اليومية تلقائياً (${autoRes.fileName || ''})!`,
        });
      } else if (autoRes.activationUrl) {
        setDriveActivationUrl(autoRes.activationUrl);
      } else if (autoRes.status === 'error') {
        setBackupMessage({
          type: 'error',
          text: autoRes.error || 'تم ربط الحساب ولكن تعذر رفع النسخة تلقائياً',
        });
      } else if (autoRes.status === 'waiting_for_schedule') {
        setBackupMessage({
          type: 'success',
          text: `تم ربط حساب Google Drive بنجاح${googleEmail ? ` (${googleEmail})` : ''}. الرفع التلقائي اليومي مجدول للساعة ${autoRes.config?.backupTime || '04:00'} بتوقيت القاهرة (ويمكنك الرفع يدوياً الآن بالأسفل).`,
        });
      } else {
        setBackupMessage({
          type: 'success',
          text: `تم ربط حساب Google Drive بنجاح${googleEmail ? ` (${googleEmail})` : ''}.`,
        });
      }

      await loadDriveFiles(autoRes.config || updatedCfg);
    } catch (err: any) {
      if (isDriveApiDisabledError(err)) {
        setDriveActivationUrl(err.activationUrl);
      } else {
        setBackupMessage({
          type: 'error',
          text: err?.message || 'فشل تسجيل الدخول بحساب Google Drive',
        });
      }
    } finally {
      setDriveSigningIn(false);
    }
  };

  const handleRetryDriveSync = async () => {
    setDriveUploadingNow(true);
    setBackupMessage(null);
    try {
      const autoRes = await runAutoDailyDriveBackup(token);
      if (autoRes.config) setDriveConfig(autoRes.config);
      if (autoRes.status === 'uploaded') {
        setDriveActivationUrl(null);
        setBackupMessage({
          type: 'success',
          text: `تم تفعيل المزامنة ورفع النسخة الاحتياطية (${autoRes.fileName || ''}) إلى Google Drive بنجاح!`,
        });
      } else if (autoRes.status === 'already_backed_up' || autoRes.status === 'already_exists_on_drive') {
        setDriveActivationUrl(null);
        setBackupMessage({
          type: 'success',
          text: 'الاتصال بـ Google Drive يعمل بنجاح ونسخة اليوم مرفوعة بالفعل.',
        });
      } else if (autoRes.activationUrl) {
        setDriveActivationUrl(autoRes.activationUrl);
      } else if (autoRes.status === 'error') {
        setBackupMessage({
          type: 'error',
          text: autoRes.error || 'تعذر الاتصال بـ Google Drive',
        });
      }
      await loadDriveFiles(autoRes.config || driveConfig);
    } finally {
      setDriveUploadingNow(false);
    }
  };

  const handleDriveSignOut = async () => {
    setBackupMessage(null);
    try {
      await googleDriveSignOut();
      setDriveFiles([]);
      setBackupMessage({
        type: 'success',
        text: 'تم فصل جلسة Google Drive بنجاح.',
      });
    } catch (err: any) {
      setBackupMessage({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء فصل حساب Google Drive',
      });
    }
  };

  const handleToggleAutoBackup = async () => {
    if (!driveConfig) return;
    setDriveSavingConfig(true);
    setBackupMessage(null);
    try {
      const nextEnabled = !driveConfig.enabled;
      const updated = await saveAppDriveBackupConfig(token, { enabled: nextEnabled });
      setDriveConfig(updated);
      setBackupMessage({
        type: 'success',
        text: nextEnabled
          ? 'تم تفعيل النسخ الاحتياطي التلقائي اليومي على Google Drive.'
          : 'تم إيقاف النسخ الاحتياطي التلقائي اليومي مؤقتاً.',
      });
    } catch (err: any) {
      setBackupMessage({
        type: 'error',
        text: err?.message || 'تعذر تحديث حالة النسخ الاحتياطي التلقائي',
      });
    } finally {
      setDriveSavingConfig(false);
    }
  };

  const handleSaveDriveScheduleAndFolder = async () => {
    const trimmed = driveFolderInput.trim();
    if (!trimmed) {
      setBackupMessage({ type: 'error', text: 'يرجى إدخال اسم مجلد صالح على Google Drive' });
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(driveTimeInput)) {
      setBackupMessage({ type: 'error', text: 'يرجى اختيار وقت يومي صحيح' });
      return;
    }
    setDriveSavingConfig(true);
    setBackupMessage(null);
    try {
      const updated = await saveAppDriveBackupConfig(token, {
        folderName: trimmed,
        backupTime: driveTimeInput,
      });
      setDriveConfig(updated);
      setDriveFolderInput(updated.folderName);
      setDriveTimeInput(updated.backupTime || '04:00');
      setBackupMessage({
        type: 'success',
        text: `تم حفظ إعدادات الرفع اليومي (المجلد: ${updated.folderName} • الموعد: ${updated.backupTime} بتوقيت القاهرة)`,
      });
      if (getDriveAccessToken()) {
        await loadDriveFiles(updated);
      }
    } catch (err: any) {
      setBackupMessage({
        type: 'error',
        text: err?.message || 'تعذر حفظ إعدادات Google Drive',
      });
    } finally {
      setDriveSavingConfig(false);
    }
  };

  const handleDriveUploadNow = async () => {
    const accessToken = getDriveAccessToken();
    if (!accessToken) {
      setBackupMessage({
        type: 'error',
        text: 'يرجى الضغط على زر Sign in with Google أولاً لرفع النسخة إلى Google Drive.',
      });
      return;
    }

    setDriveUploadingNow(true);
    setBackupMessage(null);
    try {
      const folderName = driveConfig?.folderName || driveFolderInput.trim() || 'HighCare Backups';
      const folderId = await ensureBackupFolder(accessToken, folderName, driveConfig?.folderId);
      const dateStr = driveConfig?.todayDate || getCairoDateString();
      const fileName = getBackupFilenameForDate(dateStr);

      const existingFile = await findDailyBackupFile(accessToken, folderId, fileName);
      if (existingFile) {
        // Explicit user confirmation required before overwriting an existing file on Drive
        setDriveConfirmAction({
          type: 'overwrite',
          fileId: existingFile.id,
          fileName: existingFile.name,
          folderId,
          dateStr,
        });
        setDriveUploadingNow(false);
        return;
      }

      const jsonText = await fetchFullBackupJsonText(token, 'drive_manual');
      const uploaded = await uploadJsonToDrive(accessToken, {
        folderId,
        fileName,
        content: jsonText,
      });

      const updated = await recordAppDriveBackup(token, {
        date: dateStr,
        fileId: uploaded.id,
        fileName: uploaded.name,
        folderId,
        googleEmail: driveAuth.googleEmail || driveConfig?.googleEmail || null,
        mode: 'manual',
      });
      setDriveConfig(updated);
      setBackupMessage({
        type: 'success',
        text: `تم رفع النسخة الاحتياطية (${uploaded.name}) إلى Google Drive بنجاح!`,
      });
      await loadDriveFiles(updated);
    } catch (err: any) {
      if (isDriveApiDisabledError(err)) {
        setDriveActivationUrl(err.activationUrl);
      } else {
        setBackupMessage({
          type: 'error',
          text: err?.message || 'حدث خطأ أثناء رفع النسخة الاحتياطية إلى Google Drive',
        });
      }
    } finally {
      setDriveUploadingNow(false);
    }
  };

  const handleExecuteConfirmedDriveAction = async () => {
    if (!driveConfirmAction) return;
    const accessToken = getDriveAccessToken();
    if (!accessToken) {
      setDriveConfirmAction(null);
      setBackupMessage({
        type: 'error',
        text: 'انتهت صلاحية جلسة Google Drive، يرجى إعادة تسجيل الدخول بحساب Google.',
      });
      return;
    }

    setDriveActionBusy(true);
    setBackupMessage(null);

    try {
      if (driveConfirmAction.type === 'overwrite') {
        const jsonText = await fetchFullBackupJsonText(token, 'drive_manual');
        const updatedFile = await uploadJsonToDrive(accessToken, {
          folderId: driveConfirmAction.folderId,
          fileName: driveConfirmAction.fileName,
          content: jsonText,
          existingFileId: driveConfirmAction.fileId,
        });
        const updated = await recordAppDriveBackup(token, {
          date: driveConfirmAction.dateStr,
          fileId: updatedFile.id,
          fileName: updatedFile.name,
          folderId: driveConfirmAction.folderId,
          googleEmail: driveAuth.googleEmail || driveConfig?.googleEmail || null,
          mode: 'manual',
        });
        setDriveConfig(updated);
        setBackupMessage({
          type: 'success',
          text: `تم تحديث نسخة اليوم (${updatedFile.name}) على Google Drive بنجاح!`,
        });
        await loadDriveFiles(updated);
      } else if (driveConfirmAction.type === 'restore') {
        const backupJson = await downloadDriveFileJson(accessToken, driveConfirmAction.file.id);
        const res = await fetch('/api/backup/restore', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ backupData: backupJson }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'فشل استعادة النسخة الاحتياطية من Google Drive');
        }
        setBackupMessage({
          type: 'success',
          text: `تمت استعادة البيانات من Google Drive (${driveConfirmAction.file.name}) بنجاح!`,
          stats: data.stats,
        });
        fetchSettings();
      } else if (driveConfirmAction.type === 'delete') {
        await deleteDriveBackupFile(accessToken, driveConfirmAction.file.id);
        setBackupMessage({
          type: 'success',
          text: `تم حذف الملف (${driveConfirmAction.file.name}) من Google Drive.`,
        });
        await loadDriveFiles(driveConfig);
      }
      setDriveConfirmAction(null);
    } catch (err: any) {
      setBackupMessage({
        type: 'error',
        text: err?.message || 'تعذر تنفيذ العملية على Google Drive',
      });
    } finally {
      setDriveActionBusy(false);
    }
  };

  const formatFileSize = (sizeStr?: string) => {
    const bytes = Number(sizeStr);
    if (!Number.isFinite(bytes) || bytes <= 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] font-sans">
        <RefreshCw className="h-8 w-8 text-teal-600 animate-spin mb-3" />
        <p className="text-slate-500 text-sm">جاري جلب إعدادات شركة هاي كير...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50/80 backdrop-blur-md border border-red-200/50 rounded-2xl p-6 text-center max-w-lg mx-auto my-8 font-sans">
        <p className="text-red-700 font-semibold mb-3">{error}</p>
        <button 
          onClick={fetchSettings}
          className="bg-red-600 hover:bg-red-700 text-white font-medium text-sm py-2 px-4 rounded-xl cursor-pointer"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 font-sans text-slate-800" dir="rtl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 glass-card p-6 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 bg-teal-500/10 text-teal-600 border border-teal-500/20 rounded-xl flex items-center justify-center">
            <SettingsIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">إعدادات ملف الشركة الضريبي</h1>
            <p className="text-slate-500 text-xs mt-0.5">تعديل بيانات فواتير شركة هاي كير للخدمات الطبية وعناوين الاتصال</p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="glass-card rounded-2xl shadow-sm overflow-hidden" id="settings-form">
        <div className="p-6 space-y-6">
          {formError && (
            <div className="bg-red-50/80 backdrop-blur-md border border-red-200/50 text-red-700 p-3.5 rounded-xl text-xs font-semibold">
              {formError}
            </div>
          )}

          {formSuccess && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-emerald-500/15 backdrop-blur-md border border-emerald-500/20 text-emerald-800 p-4 rounded-xl flex items-start gap-2.5"
            >
              <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs font-bold leading-relaxed">
                تم تحديث إعدادات الشركة وبيانات الرقم الضريبي وسياسة إصدار الفاتورة الإلكترونية بنجاح! سيتم تطبيق التعديلات فوراً على أي فواتير جديدة أو مطبوعة.
              </div>
            </motion.div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Company Name Arabic */}
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">اسم الشركة (بالعربية)</label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="هاي كير للخدمات الطبية المنزلية"
                className="block w-full px-3 py-2.5 glass-input rounded-xl text-sm focus:outline-none"
              />
            </div>

            {/* Company Name English */}
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">اسم الشركة (بالإنجليزي)</label>
              <input
                type="text"
                required
                value={companyNameEn}
                onChange={(e) => setCompanyNameEn(e.target.value)}
                placeholder="High Care Home Medical Services"
                className="block w-full px-3 py-2.5 glass-input rounded-xl text-sm focus:outline-none"
              />
            </div>

            {/* Phone number */}
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">هاتف التواصل والدعم الفني</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  <Phone className="h-4 w-4 text-slate-400" />
                </span>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+201000000000"
                  className="block w-full pr-8 pl-3 py-2.5 glass-input rounded-xl text-sm font-mono focus:outline-none"
                />
              </div>
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">البريد الإلكتروني للشركة</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  <Mail className="h-4 w-4 text-slate-400" />
                </span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="info@hicare.eg"
                  className="block w-full pr-8 pl-3 py-2.5 glass-input rounded-xl text-sm font-mono focus:outline-none"
                />
              </div>
            </div>

            {/* VAT registration number */}
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">الرقم الضريبي / التسجيل التسجيلي للشركة (VAT)</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  <AlertCircle className="h-4 w-4 text-slate-400" />
                </span>
                <input
                  type="text"
                  required
                  value={vatNumber}
                  onChange={(e) => setVatNumber(e.target.value)}
                  placeholder="123456789"
                  className="block w-full pr-8 pl-3 py-2.5 glass-input rounded-xl text-sm font-mono text-right focus:outline-none"
                />
              </div>
              <p className="text-[10px] text-slate-400 mt-1">رقم التسجيل الضريبي لدى مصلحة الضرائب المصرية.</p>
            </div>

            {/* Address */}
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">عنوان المقر الرئيسي للشركة</label>
              <div className="relative">
                <span className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                  <MapPin className="h-4 w-4 text-slate-400" />
                </span>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="القاهرة - جمهورية مصر العربية"
                  className="block w-full pr-8 pl-3 py-2.5 glass-input rounded-xl text-sm focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Invoice printed policies statement */}
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">شروط وسياسة الفواتير الطبية المطبوعة</label>
            <textarea
              value={invoicePolicy}
              onChange={(e) => setInvoicePolicy(e.target.value)}
              placeholder="تطبع السياسة في أسفل الفواتير الصادرة للعميل كشروط وأحكام الخدمة..."
              rows={4}
              className="block w-full px-3 py-2 glass-input rounded-xl text-sm leading-relaxed focus:outline-none"
            />
          </div>
        </div>

        {/* Submit Actions */}
        <div className="p-6 bg-white/5 border-t border-white/15 flex justify-end">
          <button
            type="submit"
            disabled={formLoading}
            id="save-settings-btn"
            className="flex items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm py-2.5 px-6 rounded-xl shadow transition-all disabled:opacity-50 cursor-pointer"
          >
            {formLoading ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
            ) : (
              <Save className="h-4.5 w-4.5" />
            )}
            <span>حفظ بيانات وتعديلات الشركة</span>
          </button>
        </div>
      </form>

      {/* Full Database Backup & Restore Section */}
      <div className="glass-card rounded-2xl shadow-sm overflow-hidden p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 bg-indigo-500/10 text-indigo-600 border border-indigo-500/20 rounded-xl flex items-center justify-center">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">النسخ الاحتياطي واستعادة قاعدة البيانات الشاملة</h2>
              <p className="text-slate-500 text-xs mt-0.5">تصدير واستعادة كافة الفواتير والخدمات والعملاء والمستخدمين والصلاحيات والإعدادات بضغطة زر</p>
            </div>
          </div>
        </div>

        {/* Message Banner */}
        {backupMessage && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            className={`p-4 rounded-xl border text-xs font-semibold flex items-start gap-3 ${
              backupMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {backupMessage.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 space-y-1">
              <div>{backupMessage.text}</div>
              {backupMessage.stats && (
                <div className="text-[11px] font-normal text-emerald-700 flex flex-wrap gap-x-4 gap-y-1 mt-1 pt-1 border-t border-emerald-200/60">
                  <span>📄 الفواتير المستعادة: <strong>{backupMessage.stats.invoices}</strong></span>
                  <span>🩺 الخدمات المستعادة: <strong>{backupMessage.stats.services}</strong></span>
                  <span>👥 العملاء المستعادون: <strong>{backupMessage.stats.customers}</strong></span>
                  <span>🔐 الحسابات المستعادة: <strong>{backupMessage.stats.users}</strong></span>
                </div>
              )}
            </div>
            <button onClick={() => setBackupMessage(null)} className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Download Backup Box */}
          <div className="p-5 bg-slate-50/80 border border-slate-200/80 rounded-2xl flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <Download className="h-4.5 w-4.5 text-teal-600" />
                <span>تنزيل نسخة احتياطية شاملة (Full Backup JSON)</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                تنزيل ملف واحد يحتوي على كامل قاعدة البيانات (الفواتير، الخدمات، العملاء، المستخدمين والصلاحيات، إعدادات الشركة). يمكنك الاحتفاظ بهذا الملف محلياً واستعادته عند تحديث النظام.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              disabled={downloadingBackup}
              className="w-full flex items-center justify-center gap-2 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl shadow transition-all disabled:opacity-50 cursor-pointer"
            >
              {downloadingBackup ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  <span>جاري استخراج البيانات والتنزيل...</span>
                </>
              ) : (
                <>
                  <FileJson className="h-4 w-4" />
                  <span>تنزيل النسخة الاحتياطية الآن</span>
                </>
              )}
            </button>
          </div>

          {/* Restore Backup Box */}
          <div className="p-5 bg-slate-50/80 border border-slate-200/80 rounded-2xl flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <Upload className="h-4.5 w-4.5 text-indigo-600" />
                <span>استعادة نسخة احتياطية (Restore Data)</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                قم برفع ملف النسخة الاحتياطية (JSON) المحفوظ سابقاً لاستعادة جميع البيانات والفواتير المدمجة دفعة واحدة.
              </p>
            </div>

            <div className="space-y-2">
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    setRestoreFile(e.target.files[0]);
                    setBackupMessage(null);
                  }
                }}
                className="block w-full text-xs text-slate-500 file:mr-0 file:ml-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
              />

              {restoreFile && (
                <div className="flex items-center justify-between text-xs bg-indigo-50/80 border border-indigo-200/60 p-2.5 rounded-xl text-indigo-900 font-medium">
                  <span className="truncate max-w-[200px]">📁 {restoreFile.name}</span>
                  <button
                    type="button"
                    onClick={() => setRestoreConfirmModal(true)}
                    disabled={restoringBackup}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold py-1 px-3 rounded-lg transition-all disabled:opacity-50 cursor-pointer"
                  >
                    استعادة الآن
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Google Drive Daily Auto-Backup Panel */}
        <div className="p-5 bg-gradient-to-br from-teal-50/70 via-white to-sky-50/60 border border-teal-200/80 rounded-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-teal-100 pb-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-teal-600/10 text-teal-700 border border-teal-600/20 flex items-center justify-center shrink-0">
                <Cloud className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">النسخ الاحتياطي التلقائي اليومي على Google Drive</h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  يرفع النظام تلقائياً نسخة احتياطية شاملة (JSON) مرة واحدة كل يوم إلى حسابك على Google Drive لحماية البيانات.
                </p>
              </div>
            </div>

            {/* Today's Status Indicator */}
            {driveConfig && (
              <div className="shrink-0">
                {!driveConfig.enabled ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-xs font-bold">
                    الرفع التلقائي متوقف
                  </span>
                ) : driveConfig.lastBackupDate === (driveConfig.todayDate || getCairoDateString()) ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    مرفوعة لليوم ({driveConfig.lastBackupDate})
                  </span>
                ) : (driveConfig.currentTime || getCairoTimeString()) < (driveConfig.backupTime || '04:00') ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold">
                    <RefreshCw className="h-3.5 w-3.5" />
                    مجدولة للساعة {driveConfig.backupTime || '04:00'} بتوقيت القاهرة
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-xs font-bold">
                    <RefreshCw className="h-3.5 w-3.5" />
                    بانتظار الرفع اليومي
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Account Connection & Auto-Backup Toggle */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Google Account Status */}
            <div className="bg-white/90 border border-slate-200/80 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">حالة الربط بحساب Google</span>
                {driveAuth.hasToken ? (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    متصل الآن
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                    غير متصل
                  </span>
                )}
              </div>

              {driveAuth.hasToken ? (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                  <div className="text-xs text-slate-600 truncate">
                    الحساب: <span className="font-mono font-bold text-slate-900">{driveAuth.googleEmail || driveConfig?.googleEmail || 'Google Account'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDriveSignOut}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-lg border border-red-200 transition-all cursor-pointer shrink-0"
                  >
                    <LogOutIcon className="h-3.5 w-3.5" />
                    <span>فصل الحساب</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {driveConfig?.googleEmail && (
                    <p className="text-[11px] text-slate-500">
                      آخر حساب مستخدم: <span className="font-mono font-semibold text-slate-700">{driveConfig.googleEmail}</span> — سجّل الدخول لتفعيل الرفع التلقائي.
                    </p>
                  )}
                  <GoogleSignInButton
                    onClick={handleDriveSignIn}
                    loading={driveSigningIn}
                    label="Sign in with Google"
                  />
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                ملاحظة: يرفع النظام تلقائياً عند الساعة المحددة إذا كان المتصفح مفتوحاً وحساب Google متصلاً، أو فور فتح النظام بعد هذا الموعد. (لا يتم الرفع في الخلفية والجهاز مغلق بالكامل).
              </p>
            </div>

            {/* Schedule Toggle, Time & Folder Name */}
            <div className="bg-white/90 border border-slate-200/80 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-slate-800">تفعيل النسخ الاحتياطي التلقائي اليومي</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">يُرفع مرة واحدة يومياً بدءاً من الموعد المحدد</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(driveConfig?.enabled)}
                  disabled={driveSavingConfig || !driveConfig}
                  onClick={handleToggleAutoBackup}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                    driveConfig?.enabled ? 'bg-teal-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      driveConfig?.enabled ? '-translate-x-6' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">اسم المجلد على Google Drive</label>
                  <div className="relative">
                    <span className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                      <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                    <input
                      type="text"
                      value={driveFolderInput}
                      onChange={(e) => setDriveFolderInput(e.target.value)}
                      placeholder="HighCare Backups"
                      dir="auto"
                      className="block w-full pr-8 pl-2.5 py-1.5 glass-input rounded-lg text-xs focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">الموعد اليومي (توقيت القاهرة)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={driveTimeInput}
                      onChange={(e) => setDriveTimeInput(e.target.value)}
                      dir="ltr"
                      className="block w-full px-2.5 py-1.5 glass-input rounded-lg text-xs font-mono focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveDriveScheduleAndFolder}
                      disabled={driveSavingConfig}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-all disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      حفظ
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Google Drive API Activation Banner (when drive.googleapis.com needs enabling in GCP Console) */}
          {(driveActivationUrl ||
            (driveConfig?.lastError &&
              (driveConfig.lastError.includes('drive.googleapis.com') ||
                driveConfig.lastError.includes('غير مفعّلة')))) && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-900">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1 leading-relaxed">
                  <div className="font-bold">يلزم تفعيل Google Drive API لمرة واحدة في Google Cloud</div>
                  <p className="text-amber-800">
                    تم ربط حساب Google بنجاح، لكن خدمة <strong>Google Drive API</strong> ما زالت غير مفعّلة في مشروع Google Cloud. افتح رابط التفعيل أدناه واضغط على <strong>Enable (تفعيل)</strong> ثم انتظر دقيقة واضغط على <strong>إعادة المحاولة الآن</strong>.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={
                    driveActivationUrl ||
                    'https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=838965041528'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-all"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>فتح صفحة تفعيل Google Drive API</span>
                </a>
                <button
                  type="button"
                  onClick={handleRetryDriveSync}
                  disabled={driveUploadingNow || !driveAuth.hasToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${driveUploadingNow ? 'animate-spin' : ''}`} />
                  <span>إعادة المحاولة الآن</span>
                </button>
              </div>
            </div>
          )}

          {/* Last Backup Info + Upload Now Button */}
          <div className="bg-white/80 border border-slate-200/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs text-slate-600 space-y-1">
              {driveConfig?.lastBackupAt ? (
                <>
                  <div>
                    <span className="font-bold text-slate-800">آخر نسخة احتياطية مرفوعة:</span>{' '}
                    <span className="font-mono text-teal-700 font-semibold">{driveConfig.lastBackupFileName}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    التاريخ: {new Date(driveConfig.lastBackupAt).toLocaleString('ar-EG')}
                    {driveConfig.lastBackupBy ? ` • بواسطة: ${driveConfig.lastBackupBy}` : ''}
                  </div>
                </>
              ) : (
                <div className="text-slate-500">لم يتم رفع أي نسخة احتياطية إلى Google Drive بعد.</div>
              )}
              {driveConfig?.lastError &&
                !driveConfig.lastError.includes('drive.googleapis.com') &&
                !driveConfig.lastError.includes('غير مفعّلة') && (
                  <div className="text-[11px] text-red-600 font-semibold">
                    آخر ملاحظة/خطأ: {driveConfig.lastError}
                  </div>
                )}
            </div>

            <button
              type="button"
              onClick={handleDriveUploadNow}
              disabled={driveUploadingNow || !driveAuth.hasToken}
              className="inline-flex items-center justify-center gap-2 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs py-2.5 px-4 rounded-xl shadow transition-all disabled:opacity-50 cursor-pointer shrink-0"
            >
              {driveUploadingNow ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>جاري الرفع إلى Drive...</span>
                </>
              ) : (
                <>
                  <CloudUpload className="h-4 w-4" />
                  <span>رفع نسخة الآن إلى Google Drive</span>
                </>
              )}
            </button>
          </div>

          {/* Drive Backup History List */}
          {driveAuth.hasToken && (
            <div className="bg-white/90 border border-slate-200/80 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200/70 flex items-center justify-between">
                <div className="text-xs font-bold text-slate-800">
                  النسخ الاحتياطية المحفوظة في مجلد ({driveConfig?.folderName || 'HighCare Backups'})
                </div>
                <button
                  type="button"
                  onClick={() => loadDriveFiles()}
                  disabled={driveFilesLoading}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700 hover:text-teal-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${driveFilesLoading ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>

              {driveFilesLoading ? (
                <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-teal-600" />
                  <span>جاري جلب ملفات النسخ الاحتياطية من Google Drive...</span>
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  لا توجد ملفات نسخ احتياطي في هذا المجلد حالياً.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                  {driveFiles.map((file) => (
                    <div
                      key={file.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold text-slate-800 truncate" dir="ltr">
                          {file.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-3">
                          {file.modifiedTime && (
                            <span>{new Date(file.modifiedTime).toLocaleString('ar-EG')}</span>
                          )}
                          <span>الحجم: {formatFileSize(file.size)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setDriveConfirmAction({ type: 'restore', file })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition-all cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>استعادة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDriveConfirmAction({ type: 'delete', file })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-[11px] font-bold transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Google Drive Overwrite / Restore / Delete */}
      {driveConfirmAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200"
            dir="rtl"
          >
            <div className="flex items-center gap-3 text-amber-600">
              <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="font-bold text-base text-slate-900">
                {driveConfirmAction.type === 'overwrite'
                  ? 'نسخة اليوم موجودة بالفعل على Google Drive'
                  : driveConfirmAction.type === 'restore'
                    ? 'تأكيد استعادة النسخة من Google Drive'
                    : 'تأكيد حذف الملف من Google Drive'}
              </h3>
            </div>

            {driveConfirmAction.type === 'overwrite' && (
              <p className="text-xs text-slate-600 leading-relaxed">
                يوجد ملف نسخة احتياطية مسجل بالفعل لتاريخ اليوم (<span className="font-mono font-bold">{driveConfirmAction.fileName}</span>).
                <br /><br />
                هل تريد استبدال الملف الموجود بأحدث بيانات النظام الحالية؟
              </p>
            )}

            {driveConfirmAction.type === 'restore' && (
              <p className="text-xs text-slate-600 leading-relaxed">
                تحذير: سيتم استبدال جميع الفواتير، الخدمات، العملاء، المستخدمين والحسابات الحالية بالبيانات الموجودة في ملف (<span className="font-mono font-bold">{driveConfirmAction.file.name}</span>).
                <br /><br />
                هل أنت متأكد من إكمال الاستعادة؟
              </p>
            )}

            {driveConfirmAction.type === 'delete' && (
              <p className="text-xs text-slate-600 leading-relaxed">
                هل أنت متأكد من حذف ملف النسخة الاحتياطية (<span className="font-mono font-bold">{driveConfirmAction.file.name}</span>) من Google Drive؟ لا يمكن التراجع عن هذا الإجراء.
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDriveConfirmAction(null)}
                disabled={driveActionBusy}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleExecuteConfirmedDriveAction}
                disabled={driveActionBusy}
                className={`flex items-center gap-2 px-4 py-2 text-xs font-bold text-white rounded-xl shadow transition-all cursor-pointer disabled:opacity-50 ${
                  driveConfirmAction.type === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : driveConfirmAction.type === 'restore'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-teal-600 hover:bg-teal-700'
                }`}
              >
                {driveActionBusy && (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                <span>
                  {driveConfirmAction.type === 'overwrite'
                    ? 'نعم، تحديث نسخة اليوم'
                    : driveConfirmAction.type === 'restore'
                      ? 'نعم، استعادة البيانات'
                      : 'نعم، حذف الملف'}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Confirmation Modal for Restore */}
      {restoreConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200"
            dir="rtl"
          >
            <div className="flex items-center gap-3 text-amber-600">
              <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h3 className="font-bold text-base text-slate-900">تأكيد استعادة النسخة الاحتياطية</h3>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              تحذير: سيتم استبدال جميع الفواتير، الخدمات، العملاء، المستخدمين والإعدادات الحالية في النظام بالبيانات الموجودة في ملف النسخة الاحتياطية (<strong>{restoreFile?.name}</strong>).
              <br /><br />
              هل أنت متأكد من رغبتك في إكمال الاستعادة؟
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRestoreConfirmModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleRestoreBackup}
                disabled={restoringBackup}
                className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow transition-all cursor-pointer disabled:opacity-50"
              >
                {restoringBackup && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>}
                <span>نعم، استعادة كافة البيانات</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
