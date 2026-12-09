import api from './api';

export const LEAD_STATUS_OPTIONS = [
  { value: 'CALL_DONE', label: 'Call Done', color: '#0369A1', bg: '#E0F2FE' },
  { value: 'FOLLOW_UP', label: 'Follow-Up', color: '#B45309', bg: '#FEF3C7' },
  { value: 'CLIENT_CLOSED', label: 'Client Closed', color: '#15803D', bg: '#DCFCE7' },
  { value: 'PENDING', label: 'Pending', color: '#6D28D9', bg: '#EDE9FE' },
  { value: 'REJECTED', label: 'Rejected', color: '#B91C1C', bg: '#FEE2E2' },
] as const;

export interface LeadStageHistoryItem {
  _id?: string;
  previousStage?: string;
  stage: string;
  updatedAt: string;
  updatedBy?: string;
  updatedByName?: string;
  updatedByEmployeeId?: string;
  note?: string;
}

export interface LeadRemarkHistoryItem {
  _id?: string;
  text: string;
  addedBy?: string;
  addedByName?: string;
  addedByEmployeeId?: string;
  createdAt: string;
}

export interface LeadCounts {
  total: number;
  CALL_DONE: number;
  FOLLOW_UP: number;
  CLIENT_CLOSED: number;
  PENDING: number;
  REJECTED: number;
}

export interface Lead {
  _id: string;
  leadNumber?: string;
  name: string;
  phone: string;
  email?: string;
  propertyType?: string;
  requirement?: string;
  budget?: number;
  location?: string;
  leadSource?: string;
  status: 'CALL_DONE' | 'FOLLOW_UP' | 'CLIENT_CLOSED' | 'PENDING' | 'REJECTED' | string;
  remarks?: string;
  remarksHistory?: LeadRemarkHistoryItem[];
  stageHistory?: LeadStageHistoryItem[];
  notes?: string;
  createdAt?: string;
  nextFollowUpDate?: string;
}

export interface Client {
  _id: string;
  clientId?: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  projectCount?: number;
  totalSpent?: number;
  createdAt?: string;
}

export interface FollowUp {
  _id: string;
  targetId?: string;
  targetType: 'Lead' | 'Client';
  targetName: string;
  targetPhone?: string;
  followUpDate: string;
  followUpTime?: string;
  type?: string;
  status: 'Pending' | 'Completed' | 'Cancelled';
  notes?: string;
}

export interface SalesPipelineStage {
  stage: string;
  count: number;
  value: number;
  conversionRate: number;
  stepRate: number;
}

export interface SalesPipelineResponse {
  success: boolean;
  totalLeads: number;
  overallConversionRate: number;
  pipeline: SalesPipelineStage[];
}

export const crmApi = {
  // Get all leads with optional filters
  getLeads: async (params?: { status?: string; source?: string; search?: string; page?: number; limit?: number }): Promise<Lead[]> => {
    const res = await crmApi.getLeadsPaged(params);
    return res.data;
  },

  getLeadsPaged: async (params?: { status?: string; source?: string; search?: string; page?: number; limit?: number }): Promise<{
    data: Lead[];
    counts: LeadCounts;
    total: number;
    page: number;
    totalPages: number;
  }> => {
    let url = '/crm/leads';
    const query = new URLSearchParams();
    if (params?.status && params.status !== 'All') query.append('status', params.status);
    if (params?.source && params.source !== 'All') query.append('source', params.source);
    if (params?.search) query.append('search', params.search);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));

    const queryString = query.toString();
    if (queryString) url += `?${queryString}`;

    const res = await api.get(url);
    return {
      data: res.data?.data || [],
      counts: res.data?.counts || { total: 0, CALL_DONE: 0, FOLLOW_UP: 0, CLIENT_CLOSED: 0, PENDING: 0, REJECTED: 0 },
      total: res.data?.total ?? (res.data?.data?.length || 0),
      page: res.data?.page ?? 1,
      totalPages: res.data?.totalPages ?? 1,
    };
  },

  // Update lead status & optional remark
  updateLeadStatus: async (id: string, status: string, remarks?: string): Promise<Lead> => {
    const payload: any = { status };
    if (remarks !== undefined && remarks.trim() !== '') {
      payload.remarks = remarks.trim();
    }
    const res = await api.patch(`/crm/leads/${id}`, payload);
    return res.data.data;
  },

  // Update lead remarks only
  updateLeadRemarks: async (id: string, remarks: string): Promise<Lead> => {
    const res = await api.patch(`/crm/leads/${id}`, { remarks });
    return res.data.data;
  },

  // Fetch chronological status & remarks history
  getLeadHistory: async (id: string): Promise<{
    _id: string;
    leadNumber?: string;
    name: string;
    status: string;
    remarks: string;
    stageHistory: LeadStageHistoryItem[];
    remarksHistory: LeadRemarkHistoryItem[];
  }> => {
    const res = await api.get(`/crm/leads/${id}/history`);
    return res.data.data;
  },

  // Create new lead
  createLead: async (data: Partial<Lead>): Promise<Lead> => {
    const res = await api.post('/crm/leads', data);
    return res.data.data;
  },

  // Update lead
  updateLead: async (id: string, data: Partial<Lead>): Promise<Lead> => {
    const res = await api.put(`/crm/leads/${id}`, data);
    return res.data.data;
  },

  // Get clients
  getClients: async (): Promise<Client[]> => {
    const res = await api.get('/clients');
    return res.data.data || res.data.clients || [];
  },

  // Get follow-ups
  getFollowUps: async (params?: { status?: string }): Promise<FollowUp[]> => {
    let url = '/crm/follow-ups';
    if (params?.status && params.status !== 'All') url += `?status=${params.status}`;
    const res = await api.get(url);
    return res.data.data || [];
  },

  // Create follow-up
  createFollowUp: async (data: Partial<FollowUp>): Promise<FollowUp> => {
    const res = await api.post('/crm/follow-ups', data);
    return res.data.data;
  },

  // Update follow-up status
  updateFollowUpStatus: async (id: string, status: string, notes?: string): Promise<FollowUp> => {
    const res = await api.patch(`/crm/follow-ups/${id}/status`, { status, completedNotes: notes });
    return res.data.data;
  },

  // Get Sales Pipeline stats
  getSalesPipeline: async (): Promise<SalesPipelineResponse> => {
    const res = await api.get('/crm/sales-pipeline');
    return res.data;
  },
};
