/**
 * Shared CSV export helpers for Admin Web tables.
 */

const escapeCsvCell = (value) => {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const formatCsvDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-IN');
};

/**
 * Exports an array of CRM lead records to an Excel-compatible UTF-8 CSV file.
 */
export function exportLeadsToCsv(leads = []) {
  if (!Array.isArray(leads) || leads.length === 0) {
    return false;
  }

  const headers = [
    'Lead #',
    'Client Name',
    'Phone',
    'Email',
    'Location',
    'Property Type',
    'Requirement / Scope',
    'Estimated Budget',
    'Lead Source',
    'Status',
    'Next Follow-up',
    'Assigned To',
    'Remarks',
    'Created Date',
  ];

  const rows = leads.map((lead) => [
    lead.leadNumber || '',
    lead.name || '',
    lead.phone || '',
    lead.email || '',
    lead.location || '',
    lead.propertyType || '',
    lead.requirement || lead.requirements || '',
    lead.budget ?? '',
    lead.leadSource || lead.source || '',
    lead.status || '',
    formatCsvDate(lead.nextFollowUpDate),
    lead.assignedToName ||
      (typeof lead.assignedTo === 'object' ? lead.assignedTo?.name : '') ||
      '',
    lead.remarks || lead.notes || '',
    formatCsvDate(lead.createdAt),
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);

  link.href = url;
  link.setAttribute('download', `crm-leads-${today}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
