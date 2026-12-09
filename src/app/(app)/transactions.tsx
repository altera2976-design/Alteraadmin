import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Modal,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { THEME } from "../../constants/theme";
import { useAuth } from "../../context/AuthContext";
import {
    AdvanceSummary,
    createClientAdvance,
    createEmployeeAdvance,
    createTransaction,
    getClientAdvances,
    getMyAdvances,
    getTransactions,
    getTransactionSummary,
    recordPartialPayment,
    refundTransaction,
    TransactionDoc,
    TransactionSummary,
} from "../../services/transactionApi";
import { downloadTransactionReceiptPdf } from "../../services/transactionReceiptExport";
import api from "../../services/api";
import { getSocket } from "../../services/socket";

function formatINR(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatDate(dateStr?: string) {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function getStatusBadgeStyle(status: string) {
  const up = String(status || "").toUpperCase();
  switch (up) {
    case "COMPLETED":
    case "PAID":
      return { bg: "#DEF7EC", text: "#03543F", border: "#84E1BC" };
    case "PARTIALLY PAID":
    case "PARTIALLY_PAID":
      return { bg: "#E0F2FE", text: "#0369A1", border: "#7DD3FC" };
    case "PENDING":
      return { bg: "#FFEDD5", text: "#7A131A", border: "#FED7AA" };
    case "REFUNDED":
      return { bg: "#E2E8F0", text: "#334155", border: "#94A3B8" };
    case "FAILED":
      return { bg: "#F5E0E1", text: "#5A0E13", border: "#D4737A" };
    case "CANCELLED":
      return { bg: "#F3F4F6", text: "#4B5563", border: "#E5E7EB" };
    default:
      return { bg: "#F3F4F6", text: "#4B5563", border: "#E5E7EB" };
  }
}

export default function TransactionsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const userRole = (user as any)?.role;
  const isAdmin =
    userRole === "ADMIN" ||
    userRole === "SUPER_ADMIN" ||
    userRole?.toUpperCase() === "ADMIN" ||
    userRole?.toUpperCase() === "SUPER_ADMIN" ||
    user?.email?.toLowerCase() === "alterakitcheninteriorr@gmail.com";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [summary, setSummary] = useState<TransactionSummary | null>(null);
  const [advanceSummary, setAdvanceSummary] = useState<AdvanceSummary | null>(null);
  const [empRecoveryFilter, setEmpRecoveryFilter] = useState<string>("ALL");

  // Filters & Sub-tabs
  const [adminSubTab, setAdminSubTab] = useState<"ALL" | "CLIENT_ADV" | "EMP_ADV">("ALL");
  const [dateRangeFilter, setDateRangeFilter] = useState<"ALL" | "TODAY" | "WEEK" | "MONTH" | "YEAR">("ALL");
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedType, setSelectedType] = useState<string>("ALL");
  const [selectedMethod, setSelectedMethod] = useState<string>("ALL");
  const [clientsList, setClientsList] = useState<any[]>([]);
  const [projectsList, setProjectsList] = useState<any[]>([]);
  const [employeesList, setEmployeesList] = useState<any[]>([]);

  // Client Advance Modal
  const [isClientAdvModalOpen, setIsClientAdvModalOpen] = useState(false);
  const [clientAdvForm, setClientAdvForm] = useState({
    customerId: "",
    customerName: "",
    projectId: "",
    projectName: "",
    agreedAmount: "",
    amount: "",
    paymentMethod: "UPI",
    referenceId: "",
    remarks: "",
  });

  // Employee Advance Modal
  const [isEmpAdvModalOpen, setIsEmpAdvModalOpen] = useState(false);
  const [empAdvForm, setEmpAdvForm] = useState({
    employeeId: "",
    amount: "",
    paymentMethod: "UPI",
    referenceId: "",
    advanceRecoveryType: "RECOVERABLE" as "RECOVERABLE" | "NON_RECOVERABLE",
    recoveryMode: "NEXT_SALARY" as "CURRENT_PAYROLL" | "NEXT_SALARY" | "PARTIAL",
    remarks: "",
  });

  // Partial Payment Modal
  const [isPartialModalOpen, setIsPartialModalOpen] = useState(false);
  const [partialForm, setPartialForm] = useState({
    amount: "",
    paymentMethod: "UPI",
    referenceId: "",
    remarks: "",
  });

  // Modals
  const [selectedTxn, setSelectedTxn] = useState<TransactionDoc | null>(null);
  const [modalVisible, setModalVisible] = useState(false);

  // Create Transaction Form Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createForm, setCreateForm] = useState({
    type: "Payment Received",
    amount: "",
    paymentMethod: "UPI",
    customerName: "",
    mobileNumber: "",
    referenceId: "",
    note: "",
    status: "COMPLETED",
  });

  // Refund Modal State
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const [isRefunding, setIsRefunding] = useState(false);

  const loadData = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      if (!isAdmin) {
        const res = await getMyAdvances();
        if (res.success) {
          setTransactions(res.data || []);
          setAdvanceSummary(res.summary || null);
        }
        return;
      }

      const params: Record<string, any> = {};
      if (search.trim()) params.search = search.trim();
      if (selectedStatus !== "ALL") params.status = selectedStatus;
      if (selectedType !== "ALL") params.transactionType = selectedType;
      if (selectedMethod !== "ALL") params.paymentMethod = selectedMethod;
      if (dateRangeFilter !== "ALL") params.dateRange = dateRangeFilter.toLowerCase();

      if (adminSubTab === "CLIENT_ADV") {
        const [advRes, summaryRes] = await Promise.all([
          getClientAdvances(),
          getTransactionSummary(),
        ]);
        if (advRes.success) setTransactions(advRes.data || []);
        if (summaryRes.success) setSummary(summaryRes.data || null);
      } else {
        if (adminSubTab === "EMP_ADV") {
          params.transactionType = "Advance Payment";
        }
        const [listRes, summaryRes] = await Promise.all([
          getTransactions(params),
          getTransactionSummary(),
        ]);
        if (listRes.success) {
          const rows = listRes.data || [];
          setTransactions(
            adminSubTab === "EMP_ADV"
              ? rows.filter((r) => r.advanceCategory !== "CLIENT")
              : rows
          );
        }
        if (summaryRes.success) setSummary(summaryRes.data || null);
      }
    } catch (err) {
      console.error("Failed to load transaction data:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedStatus, selectedType, selectedMethod, dateRangeFilter, adminSubTab, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    Promise.all([
      api.get("/clients").catch(() => ({ data: { data: [] } })),
      api.get("/projects").catch(() => ({ data: { data: [] } })),
      api.get("/employees").catch(() => ({ data: { employees: [] } })),
    ]).then(([cRes, pRes, eRes]) => {
      setClientsList(cRes.data?.data || cRes.data?.clients || []);
      setProjectsList(pRes.data?.data || pRes.data?.projects || []);
      setEmployeesList(eRes.data?.employees || eRes.data?.data || []);
    });
  }, [isAdmin]);

  useEffect(() => {
    const socket = getSocket();
    const handleSync = (payload?: any) => {
      if (!isAdmin && payload?.employeeId && (user as any)?._id && payload.employeeId !== (user as any)._id) {
        return;
      }
      loadData(true);
    };
    socket.on("advance_updated", handleSync);
    socket.on("transaction_created", handleSync);
    socket.on("salary_paid", handleSync);
    return () => {
      socket.off("advance_updated", handleSync);
      socket.off("transaction_created", handleSync);
      socket.off("salary_paid", handleSync);
    };
  }, [isAdmin, (user as any)?._id]);

  const handleSearchSubmit = () => {
    loadData();
  };

  const handleCreateSubmit = async () => {
    const amt = parseFloat(createForm.amount);
    if (!amt || isNaN(amt) || amt <= 0) {
      Alert.alert("Validation Error", "Please enter a valid amount.");
      return;
    }

    if (createForm.mobileNumber.trim()) {
      if (createForm.mobileNumber.trim().length !== 10) {
        Alert.alert(
          "Validation Error",
          "Please enter a valid 10-digit mobile number.",
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await createTransaction({
        type: createForm.type as any,
        amount: amt,
        paymentMethod: createForm.paymentMethod as any,
        customerName: createForm.customerName.trim() || undefined,
        mobileNumber: createForm.mobileNumber.trim() || undefined,
        referenceId: createForm.referenceId.trim() || undefined,
        note: createForm.note.trim() || undefined,
        status: createForm.status as any,
      });

      if (res?.success) {
        let successMsg =
          res.message ||
          `Transaction ${res.data.transactionId} recorded successfully.`;
        if (createForm.mobileNumber.trim()) {
          successMsg += `\n\n✅ SMS Receipt successfully sent to ${createForm.mobileNumber}.`;
        }

        Alert.alert("Transaction Recorded", successMsg);
        setIsCreateModalOpen(false);
        setCreateForm({
          type: "Payment Received",
          amount: "",
          paymentMethod: "UPI",
          customerName: "",
          mobileNumber: "",
          referenceId: "",
          note: "",
          status: "COMPLETED",
        });
        loadData();
      }
    } catch (err: any) {
      Alert.alert(
        "Transaction Error",
        err?.response?.data?.message || "Failed to create transaction record.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRefundSubmit = async () => {
    if (!selectedTxn?._id) return;
    setIsRefunding(true);
    try {
      const res = await refundTransaction(selectedTxn._id, refundReason.trim());
      if (res?.success) {
        Alert.alert(
          "Refund Processed",
          res.message || "Transaction refunded successfully.",
        );
        setShowRefundModal(false);
        setModalVisible(false);
        setRefundReason("");
        loadData();
      }
    } catch (err: any) {
      Alert.alert(
        "Refund Error",
        err?.response?.data?.message || "Failed to process refund.",
      );
    } finally {
      setIsRefunding(false);
    }
  };

  const statusOptions = [
    "ALL",
    "COMPLETED",
    "PARTIALLY_PAID",
    "PENDING",
    "REFUNDED",
    "FAILED",
    "CANCELLED",
  ];
  const typeOptions = [
    "ALL",
    "Payment Received",
    "Advance Payment",
    "Quotation Payment",
    "Payroll Disbursement",
    "Expense",
    "Refund",
  ];
  const methodOptions = [
    "ALL",
    "UPI",
    "BANK_TRANSFER",
    "CASH",
    "CARD",
    "ONLINE_PAYMENT",
  ];

  const handleCreateClientAdvance = async () => {
    const agreed = Number(clientAdvForm.agreedAmount);
    const advAmt = Number(clientAdvForm.amount);
    if (!advAmt || isNaN(advAmt) || advAmt <= 0) {
      Alert.alert("Validation", "Enter a valid advance amount (> 0).");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await createClientAdvance({
        customerId: clientAdvForm.customerId || undefined,
        customerName: clientAdvForm.customerName || "Client",
        projectId: clientAdvForm.projectId || undefined,
        projectName: clientAdvForm.projectName || undefined,
        agreedAmount: agreed > 0 ? agreed : advAmt,
        amount: advAmt,
        paymentMethod: clientAdvForm.paymentMethod,
        referenceId: clientAdvForm.referenceId.trim() || undefined,
        remarks: clientAdvForm.remarks.trim() || undefined,
      });
      if (res?.success) {
        Alert.alert("Success", res.message || "Client advance recorded.");
        setIsClientAdvModalOpen(false);
        setClientAdvForm({
          customerId: "",
          customerName: "",
          projectId: "",
          projectName: "",
          agreedAmount: "",
          amount: "",
          paymentMethod: "UPI",
          referenceId: "",
          remarks: "",
        });
        loadData(true);
      }
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to record client advance.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateEmpAdvance = async () => {
    const advAmt = Number(empAdvForm.amount);
    if (!empAdvForm.employeeId) {
      Alert.alert("Validation", "Please select an employee.");
      return;
    }
    if (!advAmt || isNaN(advAmt) || advAmt <= 0) {
      Alert.alert("Validation", "Enter a valid advance amount (> 0).");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await createEmployeeAdvance({
        employeeId: empAdvForm.employeeId,
        amount: advAmt,
        paymentMethod: empAdvForm.paymentMethod,
        advanceRecoveryType: empAdvForm.advanceRecoveryType,
        recoveryMode: empAdvForm.recoveryMode,
        remarks: empAdvForm.remarks.trim() || undefined,
      });
      if (res?.success) {
        Alert.alert("Success", res.message || "Employee advance recorded.");
        setIsEmpAdvModalOpen(false);
        setEmpAdvForm({
          employeeId: "",
          amount: "",
          paymentMethod: "UPI",
          referenceId: "",
          advanceRecoveryType: "RECOVERABLE",
          recoveryMode: "NEXT_SALARY",
          remarks: "",
        });
        loadData(true);
      }
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to record employee advance.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddPartialPayment = async () => {
    if (!selectedTxn?._id) return;
    const addAmt = Number(partialForm.amount);
    if (!addAmt || isNaN(addAmt) || addAmt <= 0) {
      Alert.alert("Validation", "Enter a valid partial payment amount.");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await recordPartialPayment(selectedTxn._id, {
        amount: addAmt,
        paymentMethod: partialForm.paymentMethod,
        referenceId: partialForm.referenceId.trim() || undefined,
        remarks: partialForm.remarks.trim() || undefined,
      });
      if (res?.success) {
        Alert.alert("Success", res.message || "Partial payment recorded.");
        setIsPartialModalOpen(false);
        setSelectedTxn(res.data);
        setPartialForm({ amount: "", paymentMethod: "UPI", referenceId: "", remarks: "" });
        loadData(true);
      }
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to record partial payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderItem = ({ item }: { item: TransactionDoc }) => {
    const statusStyle = getStatusBadgeStyle(item.status);

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => {
          setSelectedTxn(item);
          setModalVisible(true);
        }}
      >
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.txnIdText}>{item.transactionId}</Text>
            {item.referenceId ? (
              <Text style={styles.refIdText}>Ref: {item.referenceId}</Text>
            ) : null}
          </View>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: statusStyle.bg,
                borderColor: statusStyle.border,
              },
            ]}
          >
            <Text style={[styles.statusBadgeText, { color: statusStyle.text }]}>
              {item.status}
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.infoRow}>
            <Ionicons name="person-outline" size={14} color="#6B7280" />
            <Text style={styles.infoText} numberOfLines={1}>
              {item.customerName ||
                item.employeeName ||
                item.adminName ||
                "Direct Transaction"}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Ionicons name="card-outline" size={14} color="#6B7280" />
            <Text style={styles.infoText}>
              {item.paymentMethod} •{" "}
              {((item.transactionType || item.type || "PAYMENT")).replace(/_/g, " ")}
            </Text>
          </View>
          {(item.transactionType === "Advance Payment" || item.type === "Advance Payment") && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: item.advanceRecoveryType === "NON_RECOVERABLE" ? "#FEF3C7" : "#E0F2FE",
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "700",
                    color: item.advanceRecoveryType === "NON_RECOVERABLE" ? "#92400E" : "#0369A1",
                  }}
                >
                  {item.advanceRecoveryType === "NON_RECOVERABLE" ? "Non-Recoverable Payment" : "Recoverable Advance"}
                </Text>
              </View>
              {item.advanceRecoveryType !== "NON_RECOVERABLE" && (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 6,
                    backgroundColor: (item.remainingBalance ?? item.amount) <= 0 ? "#DCFCE7" : "#FEE2E2",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: (item.remainingBalance ?? item.amount) <= 0 ? "#15803D" : "#B91C1C",
                    }}
                  >
                    {(item.remainingBalance ?? item.amount) <= 0
                      ? "Recovered"
                      : `Outstanding: ${formatINR(item.remainingBalance ?? item.amount)}`}
                  </Text>
                </View>
              )}
            </View>
          )}
          {(item.notes || item.description || item.note) ? (
            <View style={styles.infoRow}>
              <Ionicons name="chatbubble-ellipses-outline" size={14} color="#6B7280" />
              <Text style={styles.infoText} numberOfLines={2}>
                {item.notes || item.description || item.note}
              </Text>
            </View>
          ) : null}
          <View style={styles.infoRow}>
            <Ionicons name="time-outline" size={14} color="#6B7280" />
            <Text style={styles.infoText}>{formatDate(item.transactionDate || item.createdAt)}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.amountLabel}>
            {(item.transactionType === "Advance Payment" || item.type === "Advance Payment") && item.advanceRecoveryType !== "NON_RECOVERABLE"
              ? `Recovered: ${formatINR(item.recoveredAmount || 0)}`
              : "Amount"}
          </Text>
          <Text
            style={[
              styles.amountValue,
              {
                color: "#7A131A",
              },
            ]}
          >
            {formatINR(item.amount)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  if (!isAdmin) {
    const filteredAdvances = transactions.filter((tx) => {
      if (empRecoveryFilter === "RECOVERABLE" && tx.advanceRecoveryType === "NON_RECOVERABLE") return false;
      if (empRecoveryFilter === "NON_RECOVERABLE" && tx.advanceRecoveryType !== "NON_RECOVERABLE") return false;
      if (empRecoveryFilter === "PENDING" && tx.recoveryStatus !== "PENDING" && tx.recoveryStatus !== "PARTIAL") return false;
      if (empRecoveryFilter === "RECOVERED" && tx.recoveryStatus !== "RECOVERED") return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          (tx.transactionId || "").toLowerCase().includes(q) ||
          (tx.notes || tx.description || "").toLowerCase().includes(q) ||
          (tx.paymentMethod || "").toLowerCase().includes(q)
        );
      }
      return true;
    });

    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.headerBar}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>My Advance History</Text>
          <View style={{ width: 32 }} />
        </View>

        {advanceSummary && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.summaryScroll}
            contentContainerStyle={styles.summaryContainer}
          >
            <View style={[styles.summaryCard, { borderLeftColor: "#7A131A" }]}>
              <Text style={styles.summaryLabel}>Total Received</Text>
              <Text style={[styles.summaryValue, { color: "#7A131A" }]}>
                {formatINR(advanceSummary.totalAdvanceReceived)}
              </Text>
              <Text style={styles.summarySubtext}>
                Recoverable: {formatINR(advanceSummary.totalRecoverableAdvance)}
              </Text>
            </View>
            <View style={[styles.summaryCard, { borderLeftColor: "#15803D" }]}>
              <Text style={styles.summaryLabel}>Total Recovered</Text>
              <Text style={[styles.summaryValue, { color: "#15803D" }]}>
                {formatINR(advanceSummary.totalRecovered)}
              </Text>
              <Text style={styles.summarySubtext}>Deducted from salary</Text>
            </View>
            <View style={[styles.summaryCard, { borderLeftColor: "#B91C1C" }]}>
              <Text style={styles.summaryLabel}>Outstanding Balance</Text>
              <Text style={[styles.summaryValue, { color: "#B91C1C" }]}>
                {formatINR(advanceSummary.outstandingBalance)}
              </Text>
              <Text style={styles.summarySubtext}>Remaining recoverable</Text>
            </View>
          </ScrollView>
        )}

        <View style={styles.searchContainer}>
          <Ionicons name="search" size={18} color="#9CA3AF" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search advance ID or remarks..."
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <View style={{ maxHeight: 40, marginBottom: 6 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsContainer}>
            {["ALL", "RECOVERABLE", "NON_RECOVERABLE", "PENDING", "RECOVERED"].map((f) => {
              const isActive = empRecoveryFilter === f;
              return (
                <TouchableOpacity
                  key={f}
                  style={[styles.pill, isActive && styles.pillActive]}
                  onPress={() => setEmpRecoveryFilter(f)}
                >
                  <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                    {f.replace("_", " ")}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {loading && !refreshing ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color="#7A131A" />
          </View>
        ) : (
          <FlatList
            data={filteredAdvances}
            keyExtractor={(item) => item._id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} tintColor="#7A131A" />
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name="wallet-outline" size={48} color="#9CA3AF" />
                <Text style={styles.emptyTitle}>No Advance History</Text>
                <Text style={styles.emptySub}>
                  Any advance payments issued by Super Admin will sync here automatically.
                </Text>
              </View>
            }
          />
        )}

        {/* Detail Modal for Employee Advance */}
        <Modal visible={modalVisible} animationType="slide" transparent>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Advance Details</Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <Ionicons name="close" size={24} color="#374151" />
                </TouchableOpacity>
              </View>
              {selectedTxn && (
                <ScrollView style={{ maxHeight: 460 }}>
                  <View style={styles.modalAmountBox}>
                    <Text style={styles.modalAmountLabel}>Advance Amount</Text>
                    <Text style={styles.modalAmountValue}>{formatINR(selectedTxn.amount)}</Text>
                    <View style={styles.modalBadge}>
                      <Text style={styles.modalBadgeText}>
                        {selectedTxn.advanceRecoveryType === "NON_RECOVERABLE"
                          ? "NON-RECOVERABLE PAYMENT"
                          : `RECOVERABLE • ${selectedTxn.recoveryStatus || "PENDING"}`}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Transaction ID</Text>
                    <Text style={styles.detailVal}>{selectedTxn.transactionId}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Payment Date</Text>
                    <Text style={styles.detailVal}>{formatDate(selectedTxn.transactionDate || selectedTxn.createdAt)}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Payment Mode</Text>
                    <Text style={styles.detailVal}>{selectedTxn.paymentMethod}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Recovered</Text>
                    <Text style={styles.detailVal}>{formatINR(selectedTxn.recoveredAmount || 0)}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Outstanding Balance</Text>
                    <Text style={[styles.detailVal, { color: "#B91C1C" }]}>{formatINR(selectedTxn.remainingBalance || 0)}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Remarks</Text>
                    <Text style={styles.detailVal}>{selectedTxn.notes || selectedTxn.description || "—"}</Text>
                  </View>
                  {Array.isArray(selectedTxn.recoveryHistory) && selectedTxn.recoveryHistory.length > 0 && (
                    <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#E5E7EB" }}>
                      <Text style={{ fontWeight: "700", fontSize: 13, color: "#111827", marginBottom: 6 }}>
                        Salary Recovery History
                      </Text>
                      {selectedTxn.recoveryHistory.map((h, i) => (
                        <View key={i} style={styles.modalDetailRow}>
                          <Text style={styles.detailLabel}>{h.month}</Text>
                          <Text style={styles.detailVal}>-{formatINR(h.recoveredAmount)} (Bal: {formatINR(h.remainingBalanceAfter)})</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </ScrollView>
              )}
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.headerBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Transaction History</Text>

        <View style={{ flexDirection: "row", gap: 6 }}>
          <TouchableOpacity
            style={styles.newTxnHeaderBtn}
            onPress={() => {
              if (adminSubTab === "CLIENT_ADV") setIsClientAdvModalOpen(true);
              else if (adminSubTab === "EMP_ADV") setIsEmpAdvModalOpen(true);
              else setIsCreateModalOpen(true);
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={16} color="#7A131A" />
            <Text style={styles.newTxnHeaderBtnText}>
              {adminSubTab === "CLIENT_ADV"
                ? "+ Client Adv"
                : adminSubTab === "EMP_ADV"
                ? "+ Emp Adv"
                : "+ New Txn"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Admin Sub-Tabs: All Transactions / Client Advances / Employee Advances */}
      <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingTop: 10, gap: 8 }}>
        {[
          { key: "ALL", label: "All Transactions" },
          { key: "CLIENT_ADV", label: "Client Advances" },
          { key: "EMP_ADV", label: "Employee Advances" },
        ].map((t) => {
          const active = adminSubTab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setAdminSubTab(t.key as any)}
              style={[
                styles.pill,
                active && styles.pillActive,
                { flex: 1, alignItems: "center" },
              ]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Summary Banner Cards */}
      {summary && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.summaryScroll}
          contentContainerStyle={styles.summaryContainer}
        >
          <View style={[styles.summaryCard, { borderLeftColor: "#7A131A" }]}>
            <Text style={styles.summaryLabel}>Total Received</Text>
            <Text style={[styles.summaryValue, { color: "#7A131A" }]}>
              {formatINR(summary.completedTotalAmount)}
            </Text>
            <Text style={styles.summarySubtext}>
              {summary.totalCompletedCount} completed
            </Text>
          </View>

          <View style={[styles.summaryCard, { borderLeftColor: "#D97706" }]}>
            <Text style={styles.summaryLabel}>Pending</Text>
            <Text style={[styles.summaryValue, { color: "#D97706" }]}>
              {formatINR(summary.pendingAmount)}
            </Text>
            <Text style={styles.summarySubtext}>
              {summary.totalPendingCount} pending
            </Text>
          </View>

          <View style={[styles.summaryCard, { borderLeftColor: "#475569" }]}>
            <Text style={styles.summaryLabel}>Refunded</Text>
            <Text style={[styles.summaryValue, { color: "#475569" }]}>
              {formatINR(summary.refundedAmount)}
            </Text>
            <Text style={styles.summarySubtext}>
              {summary.totalRefundedCount} refunded
            </Text>
          </View>

          <View style={[styles.summaryCard, { borderLeftColor: "#7A131A" }]}>
            <Text style={styles.summaryLabel}>Today's Total</Text>
            <Text style={[styles.summaryValue, { color: "#7A131A" }]}>
              {formatINR(summary.todayTotal)}
            </Text>
          </View>
        </ScrollView>
      )}

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <Ionicons
          name="search"
          size={18}
          color="#9CA3AF"
          style={{ marginRight: 8 }}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by ID, Ref, Customer Name..."
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={handleSearchSubmit}
          returnKeyType="search"
        />
        {search ? (
          <TouchableOpacity
            onPress={() => {
              setSearch("");
              loadData();
            }}
          >
            <Ionicons name="close-circle" size={18} color="#9CA3AF" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Filter Category 0: Date Range */}
      <View style={{ maxHeight: 40, marginBottom: 4 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsContainer}
        >
          {(["ALL", "TODAY", "WEEK", "MONTH", "YEAR"] as const).map((dr) => {
            const isActive = dateRangeFilter === dr;
            return (
              <TouchableOpacity
                key={dr}
                style={[styles.pill, isActive && styles.pillActive]}
                onPress={() => setDateRangeFilter(dr)}
              >
                <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                  {dr === "ALL" ? "All Dates" : dr === "TODAY" ? "Today" : `This ${dr.charAt(0) + dr.slice(1).toLowerCase()}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Filter Category 1: Status */}
      <View style={{ maxHeight: 40, marginBottom: 4 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsContainer}
        >
          {statusOptions.map((st) => {
            const isActive = selectedStatus === st;
            return (
              <TouchableOpacity
                key={st}
                style={[styles.pill, isActive && styles.pillActive]}
                onPress={() => setSelectedStatus(st)}
              >
                <Text
                  style={[styles.pillText, isActive && styles.pillTextActive]}
                >
                  {st}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Filter Category 2: Transaction Types (including Quotation Payment) */}
      <View style={{ maxHeight: 40, marginBottom: 6 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsContainer}
        >
          {typeOptions.map((tp) => {
            const isActive = selectedType === tp;
            return (
              <TouchableOpacity
                key={tp}
                style={[styles.pill, isActive && styles.pillActive]}
                onPress={() => setSelectedType(tp)}
              >
                <Text
                  style={[styles.pillText, isActive && styles.pillTextActive]}
                >
                  {tp}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Transactions List */}
      {loading && !refreshing ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#7A131A" />
        </View>
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              tintColor="#7A131A"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="receipt-outline" size={48} color="#9CA3AF" />
              <Text style={styles.emptyTitle}>No Transactions Found</Text>
              <Text style={styles.emptySub}>
                Try adjusting your search query or filter selection.
              </Text>
            </View>
          }
        />
      )}

      {/* ── CREATE TRANSACTION MODAL ────────────────────────────────────────── */}
      <Modal
        visible={isCreateModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsCreateModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Record CRM Transaction</Text>
              <TouchableOpacity onPress={() => setIsCreateModalOpen(false)}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 480 }}>
              <Text style={styles.inputLabel}>Transaction Type *</Text>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                  marginVertical: 6,
                }}
              >
                {[
                  "Payment Received",
                  "Quotation Payment",
                  "Payroll Disbursement",
                  "Expense",
                  "Refund",
                  "Other",
                ].map((type) => {
                  const isActive = createForm.type === type;
                  return (
                    <TouchableOpacity
                      key={type}
                      style={[
                        styles.smallPill,
                        isActive && styles.smallPillActive,
                      ]}
                      onPress={() => setCreateForm({ ...createForm, type })}
                    >
                      <Text
                        style={[
                          styles.smallPillText,
                          isActive && styles.smallPillTextActive,
                        ]}
                      >
                        {type}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Amount (₹) *</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                placeholder="e.g. 25000"
                value={createForm.amount}
                onChangeText={(amount) =>
                  setCreateForm({ ...createForm, amount })
                }
              />

              <Text style={[styles.inputLabel, { marginTop: 10 }]}>
                Payment Method *
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                  marginVertical: 6,
                }}
              >
                {["UPI", "BANK_TRANSFER", "CASH", "CHEQUE", "ONLINE"].map(
                  (method) => {
                    const isActive = createForm.paymentMethod === method;
                    return (
                      <TouchableOpacity
                        key={method}
                        style={[
                          styles.smallPill,
                          isActive && styles.smallPillActive,
                        ]}
                        onPress={() =>
                          setCreateForm({
                            ...createForm,
                            paymentMethod: method,
                          })
                        }
                      >
                        <Text
                          style={[
                            styles.smallPillText,
                            isActive && styles.smallPillTextActive,
                          ]}
                        >
                          {method}
                        </Text>
                      </TouchableOpacity>
                    );
                  },
                )}
              </View>

              <Text style={styles.inputLabel}>
                Customer / Payee Name (Optional)
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Rajesh Kumar / Client Name"
                value={createForm.customerName}
                onChangeText={(customerName) =>
                  setCreateForm({ ...createForm, customerName })
                }
              />

              <Text style={styles.inputLabel}>
                Mobile Number (For SMS Alert)
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder="Enter 10-digit mobile no."
                placeholderTextColor="#9CA3AF"
                keyboardType="phone-pad"
                maxLength={10}
                value={createForm.mobileNumber}
                onChangeText={(val) =>
                  setCreateForm({ ...createForm, mobileNumber: val })
                }
              />

              <Text style={styles.inputLabel}>
                Reference / Transaction ID (Optional)
              </Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. UTR / Cheque No / Txn Ref"
                value={createForm.referenceId}
                onChangeText={(referenceId) =>
                  setCreateForm({ ...createForm, referenceId })
                }
              />

              <Text style={styles.inputLabel}>Notes / Purpose (Optional)</Text>
              <TextInput
                style={[styles.textInput, { height: 60 }]}
                multiline
                placeholder="e.g. Project advance payment received"
                value={createForm.note}
                onChangeText={(note) => setCreateForm({ ...createForm, note })}
              />

              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleCreateSubmit}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color="#FFFFFF"
                    />
                    <Text style={styles.submitBtnText}>
                      Save &amp; Sync Transaction
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── TRANSACTION DETAIL MODAL ────────────────────────────────────────── */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Transaction Details</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>

            {selectedTxn && (
              <ScrollView style={{ maxHeight: 450 }}>
                <View style={styles.modalAmountBox}>
                  <Text style={styles.modalAmountLabel}>Amount</Text>
                  <Text style={styles.modalAmountValue}>
                    {formatINR(selectedTxn.amount)}
                  </Text>
                  <View style={styles.modalBadge}>
                    <Text style={styles.modalBadgeText}>
                      {selectedTxn.status}
                    </Text>
                  </View>
                </View>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.detailLabel}>Txn ID</Text>
                  <Text style={styles.detailVal}>
                    {selectedTxn.transactionId}
                  </Text>
                </View>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.detailLabel}>Ref ID</Text>
                  <Text style={styles.detailVal}>
                    {selectedTxn.referenceId || "—"}
                  </Text>
                </View>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.detailLabel}>Type</Text>
                  <Text style={styles.detailVal}>{selectedTxn.type}</Text>
                </View>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.detailLabel}>Method</Text>
                  <Text style={styles.detailVal}>
                    {selectedTxn.paymentMethod}
                  </Text>
                </View>

                {selectedTxn.customerName ? (
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Customer</Text>
                    <Text style={styles.detailVal}>
                      {selectedTxn.customerName}
                    </Text>
                  </View>
                ) : null}

                {selectedTxn.employeeName ? (
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Employee</Text>
                    <Text style={styles.detailVal}>
                      {selectedTxn.employeeName}
                    </Text>
                  </View>
                ) : null}

                {selectedTxn.adminName ? (
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.detailLabel}>Admin</Text>
                    <Text style={styles.detailVal}>
                      {selectedTxn.adminName}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.modalDetailRow}>
                  <Text style={styles.detailLabel}>Date</Text>
                  <Text style={styles.detailVal}>
                    {formatDate(selectedTxn.createdAt)}
                  </Text>
                </View>

                {selectedTxn.note ? (
                  <View style={styles.noteSection}>
                    <Text style={styles.detailLabel}>Notes</Text>
                    <Text style={styles.noteText}>{selectedTxn.note}</Text>
                  </View>
                ) : null}

                {selectedTxn.timeline && selectedTxn.timeline.length > 0 && (
                  <View style={styles.timelineSection}>
                    <Text style={styles.timelineTitle}>Audit Trail</Text>
                    {selectedTxn.timeline.map((item, idx) => (
                      <View key={idx} style={styles.timelineItem}>
                        <View style={styles.timelineDot} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.timelineStatus}>
                            {item.status}
                          </Text>
                          {item.note ? (
                            <Text style={styles.timelineNote}>{item.note}</Text>
                          ) : null}
                          <Text style={styles.timelineDate}>
                            {formatDate(item.updatedAt)}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {/* Receipt PDF + Partial Payment + Refund Actions */}
                <View style={{ flexDirection: "row", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <TouchableOpacity
                    style={[styles.refundBtn, { flex: 1, borderColor: "#7A131A", backgroundColor: "#FFF5F6", marginTop: 0 }]}
                    onPress={() =>
                      downloadTransactionReceiptPdf(selectedTxn).catch(() =>
                        Alert.alert("Receipt Error", "Could not generate PDF receipt.")
                      )
                    }
                  >
                    <Ionicons name="document-text-outline" size={18} color="#7A131A" />
                    <Text style={styles.refundBtnText}>Download Receipt</Text>
                  </TouchableOpacity>

                  {(selectedTxn.advanceCategory === "CLIENT" ||
                    String(selectedTxn.status).toUpperCase().includes("PARTIAL")) &&
                    (selectedTxn.remainingBalance ?? 0) > 0 && (
                      <TouchableOpacity
                        style={[styles.refundBtn, { flex: 1, borderColor: "#0369A1", backgroundColor: "#F0F9FF", marginTop: 0 }]}
                        onPress={() => setIsPartialModalOpen(true)}
                      >
                        <Ionicons name="add-circle-outline" size={18} color="#0369A1" />
                        <Text style={[styles.refundBtnText, { color: "#0369A1" }]}>
                          Add Partial Payment
                        </Text>
                      </TouchableOpacity>
                    )}
                </View>

                {/* Refund Action if Completed */}
                {(selectedTxn.status === "COMPLETED" || String(selectedTxn.status).toUpperCase() === "COMPLETED") && (
                  <TouchableOpacity
                    style={styles.refundBtn}
                    onPress={() => setShowRefundModal(true)}
                  >
                    <Ionicons
                      name="refresh-circle-outline"
                      size={18}
                      color="#7A131A"
                    />
                    <Text style={styles.refundBtnText}>
                      Issue Refund for this Transaction
                    </Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            )}

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setModalVisible(false)}
            >
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── REFUND CONFIRMATION MODAL ────────────────────────────────────────── */}
      <Modal visible={showRefundModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Issue Transaction Refund</Text>
              <TouchableOpacity onPress={() => setShowRefundModal(false)}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 13, color: "#6B7280", marginBottom: 12 }}>
              Refunding{" "}
              <Text style={{ fontWeight: "700", color: "#111827" }}>
                {selectedTxn?.transactionId}
              </Text>{" "}
              ({formatINR(selectedTxn?.amount || 0)}).
            </Text>

            <Text style={styles.inputLabel}>Refund Reason / Notes</Text>
            <TextInput
              style={[styles.textInput, { height: 60 }]}
              multiline
              placeholder="e.g. Order cancellation requested by customer"
              value={refundReason}
              onChangeText={setRefundReason}
            />

            <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
              <TouchableOpacity
                style={[
                  styles.closeBtn,
                  { flex: 1, backgroundColor: "#F3F4F6" },
                ]}
                onPress={() => setShowRefundModal(false)}
              >
                <Text style={{ color: "#4B5563", fontWeight: "700" }}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  { flex: 1, backgroundColor: "#7A131A", marginTop: 0 },
                ]}
                onPress={handleRefundSubmit}
                disabled={isRefunding}
              >
                {isRefunding ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Confirm Refund</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── CLIENT ADVANCE MODAL ───────────────────────────────────────────── */}
      <Modal visible={isClientAdvModalOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "88%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Record Client Advance</Text>
              <TouchableOpacity onPress={() => setIsClientAdvModalOpen(false)}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 500 }}>
              <Text style={styles.inputLabel}>Select Client</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                {clientsList.map((c) => {
                  const sel = clientAdvForm.customerId === c._id;
                  return (
                    <TouchableOpacity
                      key={c._id}
                      onPress={() => setClientAdvForm({ ...clientAdvForm, customerId: c._id, customerName: c.name })}
                      style={[styles.pill, sel && styles.pillActive, { marginRight: 6 }]}
                    >
                      <Text style={[styles.pillText, sel && styles.pillTextActive]}>{c.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <TextInput
                style={styles.textInput}
                placeholder="Or enter Client Name"
                value={clientAdvForm.customerName}
                onChangeText={(customerName) => setClientAdvForm({ ...clientAdvForm, customerName })}
              />
              <Text style={styles.inputLabel}>Select Project (Optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                {projectsList.map((p) => {
                  const sel = clientAdvForm.projectId === p._id;
                  return (
                    <TouchableOpacity
                      key={p._id}
                      onPress={() => setClientAdvForm({ ...clientAdvForm, projectId: p._id, projectName: p.name })}
                      style={[styles.pill, sel && styles.pillActive, { marginRight: 6 }]}
                    >
                      <Text style={[styles.pillText, sel && styles.pillTextActive]}>{p.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <Text style={styles.inputLabel}>Agreed Project Amount (₹)</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                placeholder="e.g. 500000"
                value={clientAdvForm.agreedAmount}
                onChangeText={(agreedAmount) => setClientAdvForm({ ...clientAdvForm, agreedAmount })}
              />
              <Text style={styles.inputLabel}>Advance Amount Received (₹) *</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                placeholder="e.g. 100000"
                value={clientAdvForm.amount}
                onChangeText={(amount) => setClientAdvForm({ ...clientAdvForm, amount })}
              />
              <Text style={styles.inputLabel}>Payment Method</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                {["UPI", "CASH", "BANK_TRANSFER", "CARD", "ONLINE_PAYMENT"].map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setClientAdvForm({ ...clientAdvForm, paymentMethod: m })}
                    style={[styles.pill, clientAdvForm.paymentMethod === m && styles.pillActive, { marginRight: 6 }]}
                  >
                    <Text style={[styles.pillText, clientAdvForm.paymentMethod === m && styles.pillTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.inputLabel}>Transaction Reference ID</Text>
              <TextInput
                style={styles.textInput}
                placeholder="UTR / Ref No."
                value={clientAdvForm.referenceId}
                onChangeText={(referenceId) => setClientAdvForm({ ...clientAdvForm, referenceId })}
              />
              <Text style={styles.inputLabel}>Remarks</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Advance remarks"
                value={clientAdvForm.remarks}
                onChangeText={(remarks) => setClientAdvForm({ ...clientAdvForm, remarks })}
              />
              <TouchableOpacity style={styles.submitBtn} onPress={handleCreateClientAdvance} disabled={isSubmitting}>
                {isSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Save Client Advance</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── EMPLOYEE SALARY ADVANCE MODAL ──────────────────────────────────── */}
      <Modal visible={isEmpAdvModalOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "88%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Record Employee Salary Advance</Text>
              <TouchableOpacity onPress={() => setIsEmpAdvModalOpen(false)}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 500 }}>
              <Text style={styles.inputLabel}>Select Employee *</Text>
              <ScrollView style={{ maxHeight: 130, marginBottom: 8 }} nestedScrollEnabled>
                {employeesList.map((e) => {
                  const sel = empAdvForm.employeeId === e._id;
                  return (
                    <TouchableOpacity
                      key={e._id}
                      onPress={() => setEmpAdvForm({ ...empAdvForm, employeeId: e._id })}
                      style={[
                        styles.pill,
                        sel && styles.pillActive,
                        { marginBottom: 6, borderRadius: 8, paddingVertical: 8 },
                      ]}
                    >
                      <Text style={[styles.pillText, sel && styles.pillTextActive]}>
                        {e.name} ({e.employeeId || "EMP"})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <Text style={styles.inputLabel}>Advance Amount (₹) *</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                placeholder="e.g. 5000"
                value={empAdvForm.amount}
                onChangeText={(amount) => setEmpAdvForm({ ...empAdvForm, amount })}
              />
              <Text style={styles.inputLabel}>Payroll Deduction Authorization</Text>
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
                {(["RECOVERABLE", "NON_RECOVERABLE"] as const).map((rt) => (
                  <TouchableOpacity
                    key={rt}
                    onPress={() => setEmpAdvForm({ ...empAdvForm, advanceRecoveryType: rt })}
                    style={[styles.pill, empAdvForm.advanceRecoveryType === rt && styles.pillActive, { flex: 1, alignItems: "center" }]}
                  >
                    <Text style={[styles.pillText, empAdvForm.advanceRecoveryType === rt && styles.pillTextActive]}>
                      {rt === "RECOVERABLE" ? "Authorized Deduction" : "No Auto-Deduct"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {empAdvForm.advanceRecoveryType === "RECOVERABLE" && (
                <>
                  <Text style={styles.inputLabel}>Repayment Schedule</Text>
                  <View style={{ flexDirection: "row", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                    {(["CURRENT_PAYROLL", "NEXT_SALARY", "PARTIAL"] as const).map((rm) => (
                      <TouchableOpacity
                        key={rm}
                        onPress={() => setEmpAdvForm({ ...empAdvForm, recoveryMode: rm })}
                        style={[styles.pill, empAdvForm.recoveryMode === rm && styles.pillActive]}
                      >
                        <Text style={[styles.pillText, empAdvForm.recoveryMode === rm && styles.pillTextActive]}>
                          {rm.replace("_", " ")}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
              <Text style={styles.inputLabel}>Remarks</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Reason / schedule notes"
                value={empAdvForm.remarks}
                onChangeText={(remarks) => setEmpAdvForm({ ...empAdvForm, remarks })}
              />
              <TouchableOpacity style={styles.submitBtn} onPress={handleCreateEmpAdvance} disabled={isSubmitting}>
                {isSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Save Employee Advance</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── ADD PARTIAL PAYMENT MODAL ──────────────────────────────────────── */}
      <Modal visible={isPartialModalOpen} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Partial Payment</Text>
              <TouchableOpacity onPress={() => setIsPartialModalOpen(false)}>
                <Ionicons name="close" size={24} color="#374151" />
              </TouchableOpacity>
            </View>
            <Text style={styles.inputLabel}>Amount (₹) *</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="numeric"
              placeholder="Enter payment amount"
              value={partialForm.amount}
              onChangeText={(amount) => setPartialForm({ ...partialForm, amount })}
            />
            <Text style={styles.inputLabel}>Reference ID</Text>
            <TextInput
              style={styles.textInput}
              placeholder="UTR / Reference"
              value={partialForm.referenceId}
              onChangeText={(referenceId) => setPartialForm({ ...partialForm, referenceId })}
            />
            <Text style={styles.inputLabel}>Remarks</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Installment notes"
              value={partialForm.remarks}
              onChangeText={(remarks) => setPartialForm({ ...partialForm, remarks })}
            />
            <TouchableOpacity style={styles.submitBtn} onPress={handleAddPartialPayment} disabled={isSubmitting}>
              {isSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Record Partial Payment</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F9FAFB",
  },
  headerBar: {
    height: 56,
    backgroundColor: "#7A131A",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  newTxnHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    gap: 3,
  },
  newTxnHeaderBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#7A131A",
  },
  summaryScroll: {
    marginVertical: 10,
    maxHeight: 90,
  },
  summaryContainer: {
    paddingHorizontal: 12,
  },
  summaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    padding: 12,
    marginRight: 10,
    minWidth: 140,
    borderLeftWidth: 4,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  summaryLabel: {
    fontSize: 11,
    color: "#6B7280",
    fontWeight: "600",
  },
  summaryValue: {
    fontSize: 17,
    fontWeight: "800",
    marginTop: 2,
  },
  summarySubtext: {
    fontSize: 10,
    color: "#9CA3AF",
    marginTop: 2,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    height: 40,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: "#111827",
  },
  pillsContainer: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: "center",
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#E5E7EB",
  },
  pillActive: {
    backgroundColor: "#7A131A",
  },

  pillText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
  },
  pillTextActive: {
    color: "#FFFFFF",
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 3,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  txnIdText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
  },
  refIdText: {
    fontSize: 11,
    color: "#6B7280",
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  cardBody: {
    gap: 6,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#F3F4F6",
    marginVertical: 6,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  infoText: {
    fontSize: 12,
    color: "#4B5563",
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  amountLabel: {
    fontSize: 12,
    color: "#6B7280",
    fontWeight: "600",
  },
  amountValue: {
    fontSize: 16,
    fontWeight: "800",
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyContainer: {
    alignItems: "center",
    paddingVertical: 48,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#374151",
    marginTop: 12,
  },
  emptySub: {
    fontSize: 12,
    color: "#9CA3AF",
    marginTop: 4,
    textAlign: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalContent: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    width: "100%",
    maxWidth: 420,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
    paddingBottom: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
  },
  modalAmountBox: {
    backgroundColor: "#F9FAFB",
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  modalAmountLabel: {
    fontSize: 11,
    color: "#6B7280",
    fontWeight: "600",
    textTransform: "uppercase",
  },
  modalAmountValue: {
    fontSize: 22,
    fontWeight: "800",
    color: "#111827",
    marginVertical: 4,
  },
  modalBadge: {
    backgroundColor: "#DEF7EC",
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 10,
  },
  modalBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#03543F",
  },
  modalDetailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#F3F4F6",
  },
  detailLabel: {
    fontSize: 12,
    color: "#6B7280",
    fontWeight: "600",
  },
  detailVal: {
    fontSize: 12,
    color: "#111827",
    fontWeight: "700",
  },
  noteSection: {
    marginTop: 10,
    backgroundColor: "#FFFBEB",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  noteText: {
    fontSize: 12,
    color: "#92400E",
    marginTop: 2,
  },
  timelineSection: {
    marginTop: 14,
  },
  timelineTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#374151",
    marginBottom: 8,
  },
  timelineItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#7A131A",
    marginTop: 4,
  },
  timelineStatus: {
    fontSize: 12,
    fontWeight: "700",
    color: "#111827",
  },
  timelineNote: {
    fontSize: 11,
    color: "#6B7280",
  },
  timelineDate: {
    fontSize: 10,
    color: "#9CA3AF",
  },
  closeBtn: {
    backgroundColor: "#F3F4F6",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 14,
  },
  closeBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#374151",
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#374151",
    marginTop: 8,
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: "#111827",
  },
  smallPill: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: "#E5E7EB",
  },
  smallPillActive: {
    backgroundColor: "#7A131A",
  },
  smallPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#374151",
  },
  smallPillTextActive: {
    color: "#FFFFFF",
  },
  submitBtn: {
    backgroundColor: "#7A131A",
    paddingVertical: 11,
    borderRadius: 8,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 16,
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 13,
  },
  refundBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F5E0E1",
    borderWidth: 1,
    borderColor: "#D4737A",
    paddingVertical: 9,
    borderRadius: 8,
    gap: 6,
    marginTop: 14,
  },
  refundBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#7A131A",
  },
});
