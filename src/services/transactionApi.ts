import api from './api';

export interface TransactionTimeline {
  status: string;
  note?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface TransactionDoc {
  _id: string;
  transactionId: string;
  referenceId: string;
  userId?: string;
  employeeId?: string;
  employeeName?: string;
  adminId?: string;
  adminName?: string;
  customerId?: string;
  customerName?: string;
  projectId?: any;
  projectName?: string;
  advanceCategory?: 'EMPLOYEE' | 'CLIENT' | '';
  agreedAmount?: number;
  partialPayments?: Array<{
    _id?: string;
    amount: number;
    paymentMethod?: string;
    referenceId?: string;
    paymentDate?: string;
    remarks?: string;
    recordedByName?: string;
  }>;
  mobileNumber?: string;
  quotationId?: string;
  invoiceId?: string;
  payrollId?: string;
  amount: number;
  paymentMethod: 'CASH' | 'ONLINE' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CARD' | 'OTHER';
  status: 'PENDING' | 'COMPLETED' | 'PARTIALLY_PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED' | string;
  type?:
    | 'PAYMENT_RECEIVED'
    | 'Payment Received'
    | 'Quotation Payment'
    | 'REFUND'
    | 'Refund'
    | 'PAYROLL_DISBURSEMENT'
    | 'Payroll Disbursement'
    | 'Advance Payment'
    | 'EXPENSE'
    | 'Expense'
    | 'OTHER';
  transactionType?: string;
  transactionDate?: string;
  description?: string;
  notes?: string;
  note?: string;
  advanceRecoveryType?: 'RECOVERABLE' | 'NON_RECOVERABLE' | null;
  recoveryMode?: 'CURRENT_PAYROLL' | 'NEXT_SALARY' | 'PARTIAL' | 'CUSTOM' | 'NONE';
  targetPayrollMonth?: string;
  customRecoveryAmount?: number | null;
  recoveredAmount?: number;
  remainingBalance?: number;
  recoveryStatus?: 'PENDING' | 'PARTIAL' | 'RECOVERED' | 'NON_RECOVERABLE' | 'NONE';
  recoveryHistory?: Array<{
    payrollId?: string;
    month?: string;
    payrollReference?: string;
    recoveredAmount: number;
    remainingBalanceAfter: number;
    recoveryMode?: string;
    recoveredAt?: string;
    recoveredByName?: string;
    notes?: string;
  }>;
  timeline?: TransactionTimeline[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AdvanceSummary {
  totalAdvanceReceived: number;
  totalRecoverableAdvance: number;
  totalNonRecoverablePayment: number;
  totalRecovered: number;
  outstandingBalance: number;
}

export interface TransactionSummary {
  completedTotalAmount: number;
  pendingAmount: number;
  refundedAmount: number;
  todayTotal: number;
  monthlyTotal: number;
  totalCompletedCount: number;
  totalPendingCount: number;
  totalRefundedCount: number;
}

export const getTransactions = async (params?: Record<string, any>) => {
  const response = await api.get<{
    success: boolean;
    data: TransactionDoc[];
    summary: TransactionSummary;
    total: number;
    page: number;
    totalPages: number;
  }>('/transactions', { params });
  return response.data;
};

export const getTransactionSummary = async () => {
  const response = await api.get<{
    success: boolean;
    data: TransactionSummary;
  }>('/transactions/summary');
  return response.data;
};

export const getTransactionById = async (id: string) => {
  const response = await api.get<{
    success: boolean;
    data: TransactionDoc;
  }>(`/transactions/${id}`);
  return response.data;
};

export const createTransaction = async (data: Partial<TransactionDoc>) => {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: TransactionDoc;
  }>('/transactions', data);
  return response.data;
};

export const refundTransaction = async (id: string, reason?: string) => {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: TransactionDoc;
  }>(`/transactions/${id}/refund`, { reason });
  return response.data;
};

export const getMyAdvances = async () => {
  const response = await api.get<{
    success: boolean;
    employeeId: string;
    employeeName: string;
    summary: AdvanceSummary;
    data: TransactionDoc[];
  }>('/transactions/my-advances');
  return response.data;
};

export const getEmployeeAdvanceSummary = async (employeeId: string) => {
  const response = await api.get<{
    success: boolean;
    employee: any;
    summary: AdvanceSummary;
    data: TransactionDoc[];
  }>(`/transactions/employee-advance-summary/${employeeId}`);
  return response.data;
};

export const createEmployeeAdvance = async (payload: {
  employeeId: string;
  amount: number;
  transactionDate?: string;
  paymentMethod?: string;
  advanceRecoveryType: 'RECOVERABLE' | 'NON_RECOVERABLE';
  recoveryMode?: 'CURRENT_PAYROLL' | 'NEXT_SALARY' | 'PARTIAL' | 'CUSTOM';
  targetPayrollMonth?: string;
  customRecoveryAmount?: number;
  remarks?: string;
}) => {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: TransactionDoc;
    summary: AdvanceSummary;
  }>('/transactions/employee-advance', payload);
  return response.data;
};

export const updateAdvanceRecoverySettings = async (
  id: string,
  payload: {
    advanceRecoveryType?: 'RECOVERABLE' | 'NON_RECOVERABLE';
    recoveryMode?: string;
    targetPayrollMonth?: string;
    customRecoveryAmount?: number | null;
    remarks?: string;
  },
) => {
  const response = await api.patch<{
    success: boolean;
    message: string;
    data: TransactionDoc;
    summary?: AdvanceSummary;
  }>(`/transactions/${id}/recovery-settings`, payload);
  return response.data;
};

export const getClientAdvances = async () => {
  const response = await api.get<{
    success: boolean;
    count: number;
    data: TransactionDoc[];
  }>('/transactions/client-advances');
  return response.data;
};

export const createClientAdvance = async (payload: {
  customerId?: string;
  customerName?: string;
  projectId?: string;
  projectName?: string;
  agreedAmount: number;
  amount: number;
  transactionDate?: string;
  paymentMethod?: string;
  referenceId?: string;
  remarks?: string;
}) => {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: TransactionDoc;
  }>('/transactions/client-advance', payload);
  return response.data;
};

export const recordPartialPayment = async (
  id: string,
  payload: {
    amount: number;
    paymentMethod?: string;
    referenceId?: string;
    paymentDate?: string;
    remarks?: string;
  },
) => {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: TransactionDoc;
  }>(`/transactions/${id}/partial-payment`, payload);
  return response.data;
};

export const updateTransaction = async (id: string, payload: Partial<TransactionDoc>) => {
  const response = await api.patch<{
    success: boolean;
    message: string;
    data: TransactionDoc;
  }>(`/transactions/${id}`, payload);
  return response.data;
};

