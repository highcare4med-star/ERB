import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Activity, 
  LayoutDashboard, 
  FileText, 
  FilePlus, 
  Users, 
  HeartHandshake, 
  Shield, 
  Settings as SettingsIcon, 
  History, 
  LogOut, 
  Menu, 
  X, 
  User as UserIcon,
  Bell,
  Heart,
  Globe,
  Printer,
  RefreshCw,
  Wallet,
  Cloud
} from 'lucide-react';

// Import Types
import { AppState, Invoice, DriveBackupConfig } from './types';

// Import Subcomponents
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import InvoiceList from './components/InvoiceList';
import InvoiceForm from './components/InvoiceForm';
import CustomerList from './components/CustomerList';
import ServiceList from './components/ServiceList';
import UserList from './components/UserList';
import SettingsForm from './components/SettingsForm';
import AuditLogs from './components/AuditLogs';
import InvoicePrint from './components/InvoicePrint';
import AccountsManagement from './components/AccountsManagement';
import GoogleSignInButton from './components/GoogleSignInButton';
import {
  subscribeDriveAuthState,
  runAutoDailyDriveBackup,
  googleDriveSignIn,
  fetchAppDriveBackupConfig,
  saveAppDriveBackupConfig,
  getCairoDateString,
} from './services/googleDriveBackup';

export default function App() {
  // Session & Auth state
  const [session, setSession] = useState<AppState['user']>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Tab navigation state
  const [activeTab, setActiveTab] = useState('dashboard');
  
  // Mobile drawer control
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  // Interactive Invoice selection for Viewing / Editing
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  // Router override: check if viewing public invoice receipt e.g., /print/HC-YYYYMM-XXXX
  const [publicPrintId, setPublicPrintId] = useState<string | null>(null);
  const [publicInvoiceData, setPublicInvoiceData] = useState<{ invoice: Invoice; settings: any } | null>(null);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState('');

  // Toast notifications state
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Google Drive Daily Auto-Backup State
  const [driveHasToken, setDriveHasToken] = useState(false);
  const [driveConfig, setDriveConfig] = useState<DriveBackupConfig | null>(null);
  const [driveNeedsAuth, setDriveNeedsAuth] = useState(false);
  const [drivePromptDismissed, setDrivePromptDismissed] = useState(false);
  const [driveBannerSigningIn, setDriveBannerSigningIn] = useState(false);

  // Helper permissions (computed safely at top level)
  const perms = session?.permissions || [];
  const canManageSettings = Boolean(session && perms.includes('manage_settings'));
  const canAccessAccounts =
    Boolean(session && (session.roleId === 'admin' || session.roleId === 'company_manager') && perms.includes('manage_accounts'));

  const getDefaultTab = (permissions: string[], roleId?: string): string => {
    if (permissions.includes('view_dashboard')) return 'dashboard';
    if (permissions.includes('create_invoice')) return 'new-invoice';
    if (permissions.includes('view_invoices')) return 'invoices';
    if (permissions.includes('manage_customers')) return 'customers';
    if (permissions.includes('manage_services')) return 'services';
    if ((roleId === 'admin' || roleId === 'company_manager') && permissions.includes('manage_accounts')) return 'accounts';
    if (permissions.includes('manage_users')) return 'users';
    if (permissions.includes('view_logs')) return 'logs';
    if (permissions.includes('manage_settings')) return 'settings';
    return 'invoices';
  };

  // 1. Inspect URL parameters for sharing / printing
  useEffect(() => {
    const path = window.location.pathname;
    const match = path.match(/^\/print\/(HC-\d+-\d+)$/);
    if (match && match[1]) {
      setPublicPrintId(match[1]);
      fetchPublicInvoice(match[1]);
    } else {
      // Check for saved session in sessionStorage
      const savedToken = sessionStorage.getItem('hicare_token');
      const savedUser = sessionStorage.getItem('hicare_user');
      if (savedToken && savedUser) {
        const parsedUser = JSON.parse(savedUser);
        setToken(savedToken);
        setSession(parsedUser);
        fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${savedToken}` }
        })
          .then(res => (res.ok ? res.json() : null))
          .then(data => {
            if (data?.user) {
              setSession(data.user);
              sessionStorage.setItem('hicare_user', JSON.stringify(data.user));
            }
          })
          .catch(() => {});
      }
      setAuthChecked(true);
    }
  }, []);

  // Sidebar Tabs depending on credentials (computed unconditionally before any early returns)
  const navigationItems = [
    { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, visible: perms.includes('view_dashboard') },
    { id: 'new-invoice', label: 'إصدار فاتورة', icon: FilePlus, visible: perms.includes('create_invoice') },
    { id: 'invoices', label: 'سجل الفواتير', icon: FileText, visible: perms.includes('view_invoices') },
    { id: 'customers', label: 'سجل العملاء', icon: Users, visible: perms.includes('manage_customers') || perms.includes('view_invoices') },
    { id: 'services', label: 'الخدمات الطبية', icon: HeartHandshake, visible: perms.includes('manage_services') || perms.includes('create_invoice') || perms.includes('view_invoices') },
    { id: 'accounts', label: 'الحسابات', icon: Wallet, visible: canAccessAccounts },
    { id: 'users', label: 'المستخدمين', icon: Shield, visible: perms.includes('manage_users') },
    { id: 'logs', label: 'سجل العمليات', icon: History, visible: perms.includes('view_logs') },
    { id: 'settings', label: 'إعدادات الشركة', icon: SettingsIcon, visible: perms.includes('manage_settings') },
  ];

  const visibleNavs = navigationItems.filter(item => item.visible);

  useEffect(() => {
    if (!session || !token || publicPrintId || !authChecked) return;
    const isTabVisible = visibleNavs.some(item => item.id === activeTab);
    if (!isTabVisible) {
      setActiveTab(getDefaultTab(perms, session.roleId));
    }
  }, [session, token, publicPrintId, authChecked, activeTab, perms.join(','), canAccessAccounts]);

  // Subscribe to in-memory Google Drive OAuth token changes
  useEffect(() => {
    if (!canManageSettings || publicPrintId) {
      setDriveHasToken(false);
      return;
    }
    return subscribeDriveAuthState((snapshot) => {
      setDriveHasToken(snapshot.hasToken);
    });
  }, [canManageSettings, publicPrintId]);

  // Listen to Drive config updates emitted by SettingsForm or auto-backup service
  useEffect(() => {
    if (!canManageSettings || !token || publicPrintId) return;

    const handleUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<DriveBackupConfig>).detail;
      if (detail) {
        setDriveConfig(detail);
        const today = detail.todayDate || getCairoDateString();
        if (!detail.enabled || detail.lastBackupDate === today) {
          setDriveNeedsAuth(false);
        }
      }
    };

    window.addEventListener('hicare-drive-backup-updated', handleUpdated);
    return () => window.removeEventListener('hicare-drive-backup-updated', handleUpdated);
  }, [canManageSettings, token, publicPrintId]);

  // Daily automatic Google Drive backup runner (on load, token acquisition, focus, and every 15 mins)
  useEffect(() => {
    if (!canManageSettings || !token || publicPrintId || !authChecked) return;

    let cancelled = false;

    const checkAndRunBackup = async () => {
      try {
        const res = await runAutoDailyDriveBackup(token);
        if (cancelled) return;
        if (res.config) {
          setDriveConfig(res.config);
        }
        if (res.status === 'uploaded') {
          setDriveNeedsAuth(false);
          showToast(`تم رفع النسخة الاحتياطية اليومية تلقائياً إلى Google Drive (${res.fileName || ''})`, 'success');
        } else if (
          res.status === 'already_backed_up' ||
          res.status === 'already_exists_on_drive' ||
          res.status === 'disabled' ||
          res.status === 'waiting_for_schedule'
        ) {
          setDriveNeedsAuth(false);
        } else if (res.status === 'needs_auth') {
          setDriveNeedsAuth(true);
        }
      } catch {
        if (!cancelled) {
          // Fallback to reading config
          fetchAppDriveBackupConfig(token).then((cfg) => {
            if (!cancelled) setDriveConfig(cfg);
          }).catch(() => {});
        }
      }
    };

    checkAndRunBackup();

    const onFocus = () => {
      checkAndRunBackup();
    };
    window.addEventListener('focus', onFocus);
    const intervalId = window.setInterval(checkAndRunBackup, 60 * 1000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      window.clearInterval(intervalId);
    };
  }, [canManageSettings, token, publicPrintId, authChecked, driveHasToken]);

  const handleBannerDriveSignIn = async () => {
    if (!token) return;
    setDriveBannerSigningIn(true);
    try {
      const authRes = await googleDriveSignIn();
      await saveAppDriveBackupConfig(token, { googleEmail: authRes.email }).catch(() => {});
      const backupRes = await runAutoDailyDriveBackup(token);
      if (backupRes.config) setDriveConfig(backupRes.config);
      if (backupRes.status === 'uploaded') {
        setDriveNeedsAuth(false);
        showToast(`تم الربط ورفع النسخة الاحتياطية اليومية إلى Google Drive (${backupRes.fileName || ''})`, 'success');
      } else if (backupRes.status === 'already_backed_up' || backupRes.status === 'already_exists_on_drive') {
        setDriveNeedsAuth(false);
        showToast('تم ربط Google Drive بنجاح — نسخة اليوم مرفوعة بالفعل.', 'success');
      } else if (backupRes.status === 'error') {
        showToast(backupRes.error || 'تم ربط الحساب ولكن تعذر رفع النسخة تلقائياً', 'error');
      } else {
        setDriveNeedsAuth(false);
        showToast('تم ربط حساب Google Drive بنجاح!', 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'تعذر إتمام تسجيل الدخول إلى Google Drive', 'error');
    } finally {
      setDriveBannerSigningIn(false);
    }
  };

  const fetchPublicInvoice = async (invoiceId: string) => {
    setPublicLoading(true);
    setPublicError('');
    try {
      const response = await fetch(`/api/public/invoices/${invoiceId}`);
      if (!response.ok) {
        throw new Error('تعذر تحميل تفاصيل الفاتورة المطلوبة. يرجى التحقق من الرقم والاتصال بنا.');
      }
      const data = await response.json();
      setPublicInvoiceData(data);
    } catch (err: any) {
      setPublicError(err.message || 'حدث خطأ أثناء تحميل الفاتورة');
    } finally {
      setPublicLoading(false);
    }
  };

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  const handleLoginSuccess = (newToken: string, newUser: AppState['user']) => {
    setToken(newToken);
    setSession(newUser);
    // Persist in session storage
    sessionStorage.setItem('hicare_token', newToken);
    sessionStorage.setItem('hicare_user', JSON.stringify(newUser));
    setActiveTab(getDefaultTab(newUser?.permissions || [], newUser?.roleId));
    showToast('تم تسجيل الدخول بنجاح! مرحباً بك في نظام هاي كير.');
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } catch (err) {
        console.error('Logout request failed:', err);
      }
    }
    // Clean states
    setToken(null);
    setSession(null);
    sessionStorage.removeItem('hicare_token');
    sessionStorage.removeItem('hicare_user');
    setViewingInvoice(null);
    setEditingInvoice(null);
    setActiveTab('dashboard');
    showToast('تم تسجيل الخروج من النظام بنجاح، يومك سعيد.', 'success');
  };

  const handleInvoiceIssued = (invoice: Invoice) => {
    setEditingInvoice(null);
    // Load print view directly so they can print or share right away!
    setViewingInvoice(invoice);
    setActiveTab('invoices');
    showToast(editingInvoice ? 'تم تعديل وحفظ بيانات الفاتورة بنجاح!' : 'تم إصدار الفاتورة الطبية وحفظها في السجلات الإلكترونية بنجاح!');
  };

  if (publicPrintId) {
    // PUBLIC INVOICE VIEWING PORTAL (Exempt from auth rules)
    return (
      <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8 font-sans" dir="rtl">
        {publicLoading ? (
          <div className="flex flex-col items-center justify-center min-h-[400px]">
            <RefreshCw className="h-10 w-10 text-sky-600 animate-spin mb-3" />
            <p className="text-slate-500 text-sm">جاري جلب الفاتورة الطبية الإلكترونية...</p>
          </div>
        ) : publicError ? (
          <div className="max-w-md mx-auto bg-white p-8 rounded-2xl border border-slate-100 shadow-xl text-center space-y-4">
            <X className="h-12 w-12 text-red-500 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">خطأ في التحميل!</h2>
            <p className="text-xs text-slate-500 leading-normal">{publicError}</p>
            <a 
              href="/"
              className="inline-block bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold py-2 px-6 rounded-xl transition-all"
            >
              الذهاب للرئيسية
            </a>
          </div>
        ) : publicInvoiceData ? (
          <div className="space-y-6">
            <div className="max-w-4xl mx-auto flex items-center justify-between bg-white py-3.5 px-6 rounded-xl border border-slate-100 shadow-sm print:hidden">
              <span className="text-xs text-slate-500 font-medium flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-emerald-500" />
                <span>رابط الفاتورة الإلكترونية المعتمد</span>
              </span>
              <button 
                onClick={() => window.print()}
                className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs py-1.5 px-3 rounded-lg transition-all"
              >
                <Printer className="h-4 w-4" />
                <span>طباعة وتنزيل PDF</span>
              </button>
            </div>
            
            <InvoicePrint 
              token="" 
              invoice={publicInvoiceData.invoice} 
              onBack={() => {}} 
            />
          </div>
        ) : null}
      </div>
    );
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!session || !token) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-transparent flex font-sans text-slate-800" dir="rtl">
      
      {/* Toast Notifications */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -50, x: 20 }}
            animate={{ opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-5 left-5 z-50 py-3.5 px-5 rounded-2xl shadow-xl flex items-center gap-3 border ${
              notification.type === 'success' 
                ? 'bg-white text-slate-900 border-emerald-100' 
                : 'bg-red-50 text-red-800 border-red-100'
            }`}
          >
            <div className={`h-2 w-2 rounded-full ${notification.type === 'success' ? 'bg-emerald-500' : 'bg-red-500'}`} />
            <span className="text-xs font-bold">{notification.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar Rail (Desktop View - Hidden in print) */}
      <aside className="hidden lg:flex flex-col w-64 glass-sidebar shrink-0 select-none print:hidden">
        {/* Brand Header */}
        <div className="p-6 border-b border-white/10 flex items-center gap-3">
          <img 
            src="/logo.jpg" 
            alt="High Care Logo" 
            className="h-11 w-11 object-contain rounded-xl bg-white p-0.5 shadow-md shadow-slate-950/20"
            referrerPolicy="no-referrer"
          />
          <div>
            <h1 className="font-extrabold text-sm text-white tracking-tight leading-normal">شركة هاي كير بمصر</h1>
            <p className="text-[10px] text-teal-300 tracking-wider font-semibold font-mono">HIGH CARE EGYPT</p>
          </div>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
          {visibleNavs.map(item => {
            const Icon = item.icon;
            const isSelected = activeTab === item.id && !viewingInvoice && !editingInvoice;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setViewingInvoice(null);
                  setEditingInvoice(null);
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center gap-3 py-3 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-teal-600 text-white shadow-md shadow-teal-950/20'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`h-4.5 w-4.5 shrink-0 ${isSelected ? 'text-white' : 'text-slate-400 group-hover:text-white'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* User Account summary Footer */}
        <div className="p-4 border-t border-white/10 bg-slate-950/40">
          <div className="flex items-center gap-3 p-2 bg-white/5 rounded-xl">
            <div className="h-9 w-9 bg-teal-950/50 text-teal-300 rounded-lg flex items-center justify-center font-bold text-sm">
              {session.fullName[0]}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-xs font-bold text-white truncate">{session.fullName}</h4>
              <p className="text-[9px] text-slate-400 font-semibold truncate mt-0.5">
                {session.roleId === 'admin'
                  ? 'مدير النظام'
                  : session.roleId === 'company_manager'
                    ? 'مدير الشركة'
                    : session.roleId === 'operations_manager'
                      ? 'مشرف التشغيل والفواتير'
                      : session.roleId === 'financial'
                        ? 'مدير مالي'
                        : session.roleId === 'billing'
                          ? 'موظف فواتير'
                          : session.roleId === 'data_entry'
                            ? 'مدخل بيانات'
                            : 'موظف مصرح'}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full mt-3 flex items-center justify-center gap-2 py-2 px-4 border border-white/10 hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-400 text-slate-400 rounded-xl font-bold transition-all cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Main Panel Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        
        {/* Header toolbar (Hidden in print) */}
        <header className="glass-header py-4 px-6 flex items-center justify-between select-none print:hidden">
          <div className="flex items-center gap-4">
            {/* Mobile menu toggle */}
            <button
              onClick={() => setShowMobileMenu(!showMobileMenu)}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 hover:bg-white/20 rounded-lg transition-all cursor-pointer"
            >
              {showMobileMenu ? <X className="h-5.5 w-5.5" /> : <Menu className="h-5.5 w-5.5" />}
            </button>

            <div className="flex items-center gap-2 text-slate-500 text-xs">
              <span className="font-bold text-slate-800">الفرع الرئيسي:</span>
              <span>القاهرة، مصر</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-xs font-bold text-slate-600 bg-white/30 backdrop-blur-sm py-1.5 px-3 rounded-full border border-white/40">
              {new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </div>
          </div>
        </header>

        {/* Mobile menu drawer */}
        <AnimatePresence>
          {showMobileMenu && (
            <div className="lg:hidden fixed inset-0 z-40 flex print:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.5 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowMobileMenu(false)}
                className="fixed inset-0 bg-black"
              />
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'tween', duration: 0.25 }}
                className="relative flex flex-col w-64 glass-sidebar h-full"
              >
                <div className="p-6 border-b border-white/10 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <Heart className="h-5 w-5 text-teal-500 fill-teal-500" />
                    <span className="font-extrabold text-white text-sm">هاي كير الطبية</span>
                  </div>
                  <button onClick={() => setShowMobileMenu(false)} className="text-slate-400 hover:text-white">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <nav className="flex-1 px-4 py-6 space-y-1">
                  {visibleNavs.map(item => {
                    const Icon = item.icon;
                    const isSelected = activeTab === item.id && !viewingInvoice && !editingInvoice;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setViewingInvoice(null);
                          setEditingInvoice(null);
                          setActiveTab(item.id);
                          setShowMobileMenu(false);
                        }}
                        className={`w-full flex items-center gap-3 py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-teal-600 text-white'
                            : 'text-slate-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>

                <div className="p-4 border-t border-white/10 bg-slate-950/40 text-slate-400 text-xs">
                  <div className="font-bold text-white mb-2">{session.fullName}</div>
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-white/10 rounded-xl text-xs font-bold text-slate-300 hover:bg-red-500/20 hover:text-red-400 transition-all"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Primary Tab Content Routing Screen */}
        <main className="flex-1 p-6 sm:p-8 overflow-y-auto print:p-0 print:m-0">
          {canManageSettings &&
            driveConfig?.enabled &&
            driveNeedsAuth &&
            !drivePromptDismissed &&
            activeTab !== 'settings' &&
            !viewingInvoice &&
            !editingInvoice && (
              <div className="mb-5 bg-white/90 backdrop-blur-md border border-teal-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-teal-50 text-teal-600 border border-teal-200 flex items-center justify-center shrink-0">
                    <Cloud className="h-5 w-5" />
                  </div>
                  <div className="text-xs leading-relaxed">
                    <div className="font-bold text-slate-900">
                      النسخة الاحتياطية اليومية على Google Drive جاهزة للرفع
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      سجّل الدخول بحساب Google لرفع نسخة اليوم ({driveConfig.todayDate || getCairoDateString()}) تلقائياً إلى مجلد{' '}
                      <span className="font-semibold text-teal-700">{driveConfig.folderName}</span>.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <GoogleSignInButton
                    compact
                    loading={driveBannerSigningIn}
                    onClick={handleBannerDriveSignIn}
                    label="Sign in with Google"
                  />
                  <button
                    type="button"
                    onClick={() => setDrivePromptDismissed(true)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all cursor-pointer"
                    title="إخفاء التنبيه مؤقتاً"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

          <AnimatePresence mode="wait">
            {viewingInvoice ? (
              <motion.div
                key="print-view"
                initial={{ opacity: 0, scale: 0.99 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.2 }}
              >
                <InvoicePrint
                  token={token}
                  invoice={viewingInvoice}
                  onBack={() => {
                    setViewingInvoice(null);
                    setActiveTab('invoices');
                  }}
                />
              </motion.div>
            ) : editingInvoice ? (
              <motion.div
                key="edit-view"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                <InvoiceForm
                  token={token}
                  editingInvoice={editingInvoice}
                  onCancel={() => setEditingInvoice(null)}
                  onSuccess={handleInvoiceIssued}
                />
              </motion.div>
            ) : (
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.25 }}
              >
                {activeTab === 'dashboard' && perms.includes('view_dashboard') && (
                  <Dashboard
                    token={token}
                    userPermissions={perms}
                    onNavigateToTab={(tab) => setActiveTab(tab)}
                    onSelectInvoice={(inv) => setViewingInvoice(inv)}
                  />
                )}
                
                {activeTab === 'new-invoice' && perms.includes('create_invoice') && (
                  <InvoiceForm
                    token={token}
                    editingInvoice={null}
                    onCancel={() => setActiveTab(getDefaultTab(perms, session.roleId))}
                    onSuccess={handleInvoiceIssued}
                  />
                )}

                {activeTab === 'invoices' && perms.includes('view_invoices') && (
                  <InvoiceList
                    token={token}
                    currentUsername={session.username}
                    userPermissions={perms}
                    onSelectInvoice={(inv) => setViewingInvoice(inv)}
                    onEditInvoice={(inv) => setEditingInvoice(inv)}
                  />
                )}

                {activeTab === 'customers' && (perms.includes('manage_customers') || perms.includes('view_invoices')) && (
                  <CustomerList
                    token={token}
                    userPermissions={perms}
                    onSelectInvoice={(inv) => setViewingInvoice(inv)}
                  />
                )}

                {activeTab === 'services' && (perms.includes('manage_services') || perms.includes('create_invoice') || perms.includes('view_invoices')) && (
                  <ServiceList
                    token={token}
                    userPermissions={perms}
                  />
                )}

                {activeTab === 'accounts' && canAccessAccounts && (
                  <AccountsManagement
                    token={token}
                  />
                )}

                {activeTab === 'users' && perms.includes('manage_users') && (
                  <UserList
                    token={token}
                    currentUsername={session.username}
                  />
                )}

                {activeTab === 'logs' && perms.includes('view_logs') && (
                  <AuditLogs
                    token={token}
                  />
                )}

                {activeTab === 'settings' && perms.includes('manage_settings') && (
                  <SettingsForm
                    token={token}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>

      </div>

    </div>
  );
}
