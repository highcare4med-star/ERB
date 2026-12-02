export interface User {
  id: string;
  username: string;
  fullName: string;
  roleId: string;
  permissions?: string[];
  isActive: boolean;
  createdAt: string;
}

export interface Role {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  permissions: string[];
}

export interface Customer {
  id: string;
  code?: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface Service {
  id: string;
  name: string;
  defaultPrice: number;
  description: string;
  category?: string;
  isActive: boolean;
}

export interface InvoiceItem {
  serviceId: string;
  serviceName: string;
  quantity: number;
  price: number;
  total: number;
  serviceDate?: string;
  serviceEndDate?: string;
  serviceDateType?: 'single' | 'range';
}

export interface Invoice {
  id: string;
  invoiceType?: 'sale' | 'return';
  originalInvoiceId?: string;
  returnReason?: string;
  date: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: InvoiceItem[];
  subtotal: number;
  discountType: 'percentage' | 'value';
  discountValue: number;
  discountAmount: number;
  total: number;
  notes: string;
  createdBy: string;
  status: 'new' | 'cancelled';
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  username: string;
  timestamp: string;
  action: string;
  details: string;
  ipAddress: string;
  userAgent: string;
}

export interface Settings {
  companyName: string;
  companyNameEn: string;
  phone: string;
  email: string;
  address: string;
  vatNumber: string;
  invoicePolicy: string;
  primaryColor: string;
  secondaryColor: string;
  logoUrl?: string;
}

export type RevenuePaymentMethod = 'cash' | 'instapay' | 'e_wallet' | 'bank_transfer';

export interface CaseAccount {
  id: string;
  caseName: string;
  customerId?: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  dailyNursingPrice: number;
  consultantName: string;
  totalCost: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface RevenueRecord {
  id: string;
  caseName: string;
  caseAccountId?: string;
  amount: number;
  collectorName: string;
  paymentMethod: RevenuePaymentMethod;
  collectionDate: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export type OutgoingCategory =
  | 'supplies'
  | 'pharmacy_meds'
  | 'labs'
  | 'radiology'
  | 'doctors'
  | 'devices'
  | 'ambulance_blood'
  | 'abg'
  | 'physiotherapy'
  | 'treatment_stores';

export type TreatmentStoreKey = 'youssef' | 'hassan' | 'other';

export interface OutgoingDoctor {
  id: string;
  name: string;
  specialty?: string;
  phone?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface OutgoingRecord {
  id: string;
  category: OutgoingCategory;
  storeName?: TreatmentStoreKey;
  doctorId?: string;
  doctorName?: string;
  caseName: string;
  caseAccountId?: string;
  date: string;
  amount: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface ProfitDistributionRecord {
  id: string;
  caseName: string;
  caseAccountId?: string;
  periodFrom: string;
  periodTo: string;
  drMaiAmount: number;
  drElhamAmount: number;
  drHanySamirAmount: number;
  otherDoctorName: string;
  otherDoctorAmount: number;
  totalDistributed: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface ExternalExpenseRecord {
  id: string;
  title: string;
  recipientName: string;
  paymentMethod: RevenuePaymentMethod;
  date: string;
  amount: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface DriveBackupConfig {
  enabled: boolean;
  folderName: string;
  backupTime: string;
  folderId?: string | null;
  lastBackupDate?: string | null;
  lastBackupAt?: string | null;
  lastBackupFileId?: string | null;
  lastBackupFileName?: string | null;
  lastBackupBy?: string | null;
  googleEmail?: string | null;
  lastError?: string | null;
  todayDate?: string;
  currentTime?: string;
}

export interface AppState {
  token: string | null;
  user: {
    username: string;
    fullName: string;
    roleId: string;
    permissions: string[];
  } | null;
}
