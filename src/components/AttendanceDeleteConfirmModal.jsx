import ConfirmModal from './ConfirmModal';

/**
 * Shared confirmation dialog for deleting an attendance record in Super Admin & Admin CRM.
 */
export default function AttendanceDeleteConfirmModal({
  isOpen,
  item,
  fallbackDate = '',
  reason = '',
  onReasonChange,
  loading = false,
  onConfirm,
  onCancel,
}) {
  const empName = item?.name || item?.employeeName || item?.userId?.name || item?.user?.name || 'Employee';
  const empCode = item?.employeeId || item?.userId?.employeeId || item?.user?.employeeId || 'N/A';
  const attDate = item?.date || fallbackDate || 'N/A';
  const attStatus = item?.status || 'PRESENT';

  return (
    <ConfirmModal
      isOpen={isOpen}
      title="Confirm Delete Attendance"
      message="Are you sure you want to delete this attendance record?"
      confirmText="Confirm Delete"
      cancelText="Cancel"
      danger={true}
      loading={loading}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <div
        style={{
          background: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: 8,
          padding: '12px 14px',
          marginBottom: 14,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px 12px',
          fontSize: 13,
          color: '#334155',
        }}
      >
        <div>
          <span style={{ color: '#64748B', fontSize: 11, fontWeight: 600, display: 'block' }}>
            Employee Name
          </span>
          <strong>{empName}</strong>
        </div>
        <div>
          <span style={{ color: '#64748B', fontSize: 11, fontWeight: 600, display: 'block' }}>
            Employee ID
          </span>
          <strong>{empCode}</strong>
        </div>
        <div>
          <span style={{ color: '#64748B', fontSize: 11, fontWeight: 600, display: 'block' }}>
            Attendance Date
          </span>
          <strong>{attDate}</strong>
        </div>
        <div>
          <span style={{ color: '#64748B', fontSize: 11, fontWeight: 600, display: 'block' }}>
            Attendance Status
          </span>
          <strong>{attStatus}</strong>
        </div>
      </div>

      {typeof onReasonChange === 'function' && (
        <div style={{ marginBottom: 16 }}>
          <label
            style={{
              display: 'block',
              fontSize: 12,
              fontWeight: 600,
              color: '#475569',
              marginBottom: 6,
            }}
          >
            Deletion Reason (Optional)
          </label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g., Duplicate check-in or incorrect entry"
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            disabled={loading}
            maxLength={300}
            style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: 6,
              border: '1px solid #CBD5E1',
              fontSize: 13,
              boxSizing: 'border-box',
            }}
          />
        </div>
      )}
    </ConfirmModal>
  );
}
