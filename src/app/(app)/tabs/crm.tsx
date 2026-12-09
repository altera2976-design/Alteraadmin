import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { THEME } from "../../../constants/theme";
import { useAuth } from "../../../context/AuthContext";
import api from "../../../services/api";
import { crmApi, LEAD_STATUS_OPTIONS, LeadCounts, LeadRemarkHistoryItem, LeadStageHistoryItem } from "../../../services/crmApi";
import { getSocket } from "../../../services/socket";

export default function CRMScreen() {
  const { user } = useAuth();
  const userRole = (user as any)?.role;
  const isAdmin =
    userRole === "ADMIN" ||
    userRole === "SUPER_ADMIN" ||
    userRole?.toUpperCase() === "ADMIN" ||
    userRole?.toUpperCase() === "SUPER_ADMIN" ||
    user?.email?.toLowerCase() === "alterakitcheninteriorr@gmail.com";
  const hasAccess = isAdmin || user?.employeeAppPermissions?.crm === true;

  const [activeTab, setActiveTab] = useState("All Clients"); // 'All Clients', 'Leads', 'Projects'
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [leadStatusFilter, setLeadStatusFilter] = useState("All");
  const [leadPage, setLeadPage] = useState(1);
  const [leadTotalPages, setLeadTotalPages] = useState(1);
  const [leadCounts, setLeadCounts] = useState<LeadCounts>({
    total: 0,
    CALL_DONE: 0,
    FOLLOW_UP: 0,
    CLIENT_CLOSED: 0,
    PENDING: 0,
    REJECTED: 0,
  });

  // Status Update Modal State
  const [statusModalLead, setStatusModalLead] = useState<any>(null);
  const [selectedLeadStatus, setSelectedLeadStatus] = useState("PENDING");
  const [statusModalRemark, setStatusModalRemark] = useState("");
  const [savingLeadUpdate, setSavingLeadUpdate] = useState(false);

  // Remarks Modal State
  const [remarkModalLead, setRemarkModalLead] = useState<any>(null);
  const [remarkText, setRemarkText] = useState("");

  // History Modal State
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<{
    leadNumber?: string;
    name: string;
    status: string;
    remarks: string;
    stageHistory: LeadStageHistoryItem[];
    remarksHistory: LeadRemarkHistoryItem[];
  } | null>(null);

  // Add Lead Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [leadForm, setLeadForm] = useState({
    name: "",
    phone: "",
    email: "",
    requirement: "Full Home Interior",
    propertyType: "3BHK",
    location: "",
    leadSource: "Mobile App",
    budget: 800000,
  });

  const fetchCRMData = useCallback(
    async (isRefresh = false, currentSearch = search) => {
      if (!hasAccess) {
        setLoading(false);
        return;
      }
      if (!isRefresh) setLoading(true);
      try {
        if (activeTab === "Leads") {
          const res = await crmApi.getLeadsPaged({
            status: leadStatusFilter,
            search: currentSearch,
            page: leadPage,
            limit: 20,
          });
          setData(res.data);
          setLeadCounts(res.counts);
          setLeadTotalPages(res.totalPages);
        } else if (activeTab === "All Clients") {
          const res = await api.get("/clients");
          let clients = res.data?.data || res.data?.clients || [];
          if (currentSearch) {
            const s = currentSearch.toLowerCase();
            clients = clients.filter(
              (c: any) =>
                c.name?.toLowerCase().includes(s) || c.phone?.includes(s),
            );
          }
          setData(clients);
        } else if (activeTab === "Projects") {
          const res = await api.get("/projects");
          let projects = res.data?.data || res.data?.projects || [];
          if (currentSearch) {
            const s = currentSearch.toLowerCase();
            projects = projects.filter(
              (p: any) =>
                p.name?.toLowerCase().includes(s) ||
                p.clientName?.toLowerCase().includes(s),
            );
          }
          setData(projects);
        }
      } catch (err) {
        console.log("CRM Fetch Error:", err);
      } finally {
        setLoading(false);
        if (isRefresh) setRefreshing(false);
      }
    },
    [activeTab, leadStatusFilter, leadPage],
  );

  useEffect(() => {
    // Debounce search by 350ms to prevent excessive API requests per keystroke
    const timer = setTimeout(
      () => {
        fetchCRMData(false, search);
      },
      search ? 350 : 0,
    );

    return () => clearTimeout(timer);
  }, [fetchCRMData, search]);

  useEffect(() => {
    const socket = getSocket();
    const handleUpdate = () => {
      fetchCRMData(true, search);
    };

    if (socket) {
      socket.on("lead_added", handleUpdate);
      socket.on("lead_updated", handleUpdate);
      socket.on("client_updated", handleUpdate);
      socket.on("project_updated", handleUpdate);
    }
    return () => {
      if (socket) {
        socket.off("lead_added", handleUpdate);
        socket.off("lead_updated", handleUpdate);
        socket.off("client_updated", handleUpdate);
        socket.off("project_updated", handleUpdate);
      }
    };
  }, [fetchCRMData, search]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchCRMData(true);
  }, [fetchCRMData]);

  const handleAddLead = async () => {
    const trimmedName = leadForm.name?.trim();
    const trimmedPhone = leadForm.phone?.trim();
    if (!trimmedName || !trimmedPhone) {
      Alert.alert(
        "Required Fields",
        "Please enter both Name and Phone number.",
      );
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    try {
      const payload = {
        ...leadForm,
        name: trimmedName,
        phone: trimmedPhone,
        location: leadForm.location?.trim() || "",
        requirement: leadForm.requirement?.trim() || "Full Home Interior",
        leadSource: "Mobile App",
      };
      await api.post("/crm/leads", payload);
      Alert.alert("Success", "Lead added successfully!");
      setShowAddModal(false);
      setLeadForm({
        name: "",
        phone: "",
        email: "",
        requirement: "Full Home Interior",
        propertyType: "3BHK",
        location: "",
        leadSource: "Mobile App",
        budget: 800000,
      });
      // Ensure we switch to or refresh Leads tab
      setActiveTab("Leads");
      fetchCRMData(true);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Failed to add lead. Please try again.";
      Alert.alert("Error", errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getLeadStatusMeta = (status?: string) => {
    const found = LEAD_STATUS_OPTIONS.find((opt) => opt.value === status);
    if (found) return found;
    return { value: status || "PENDING", label: status || "Pending", color: "#475569", bg: "#F1F5F9" };
  };

  const handleOpenStatusModal = (lead: any) => {
    setStatusModalLead(lead);
    setSelectedLeadStatus(
      LEAD_STATUS_OPTIONS.some((o) => o.value === lead.status) ? lead.status : "PENDING"
    );
    setStatusModalRemark("");
  };

  const handleSaveStatusUpdate = async () => {
    if (!statusModalLead?._id) return;
    setSavingLeadUpdate(true);
    try {
      const updated = await crmApi.updateLeadStatus(
        statusModalLead._id,
        selectedLeadStatus,
        statusModalRemark.trim() || undefined
      );
      setData((prev) => prev.map((it) => (it._id === updated._id ? updated : it)));
      setStatusModalLead(null);
      fetchCRMData(true);
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to update lead status.");
    } finally {
      setSavingLeadUpdate(false);
    }
  };

  const handleOpenRemarkModal = (lead: any) => {
    setRemarkModalLead(lead);
    setRemarkText(lead.remarks || lead.notes || "");
  };

  const handleSaveRemark = async () => {
    if (!remarkModalLead?._id) return;
    if (!remarkText.trim()) {
      Alert.alert("Validation", "Please enter a remark.");
      return;
    }
    setSavingLeadUpdate(true);
    try {
      const updated = await crmApi.updateLeadRemarks(remarkModalLead._id, remarkText.trim());
      setData((prev) => prev.map((it) => (it._id === updated._id ? updated : it)));
      setRemarkModalLead(null);
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to save remark.");
    } finally {
      setSavingLeadUpdate(false);
    }
  };

  const handleOpenHistoryModal = async (lead: any) => {
    setHistoryModalVisible(true);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await crmApi.getLeadHistory(lead._id);
      setHistoryData(res);
    } catch (err: any) {
      Alert.alert("Error", err?.response?.data?.message || "Failed to load lead history.");
      setHistoryModalVisible(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  const renderItem = (item: any) => {
    if (activeTab === "Leads") {
      const statusMeta = getLeadStatusMeta(item.status);
      const latestRemark = item.remarks || item.notes || "";
      const dateStr = item.createdAt
        ? new Date(item.createdAt).toLocaleDateString("en-GB")
        : "";
      return (
        <View key={item._id} style={styles.leadCard}>
          <View style={styles.leadTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.listName}>{item.name}</Text>
              <Text style={styles.listSub}>
                {item.phone || "No phone"} • {item.requirement || item.propertyType || "Interior"}
              </Text>
              {dateStr ? <Text style={styles.listDate}>Added {dateStr}</Text> : null}
            </View>
            <TouchableOpacity
              onPress={() => handleOpenStatusModal(item)}
              style={[styles.statusBadge, { backgroundColor: statusMeta.bg }]}
            >
              <Text style={[styles.statusBadgeText, { color: statusMeta.color }]}>
                {statusMeta.label} ▾
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.remarkBox}>
            <Text style={styles.remarkLabel}>Latest Remark:</Text>
            <Text style={styles.remarkValue} numberOfLines={2}>
              {latestRemark || "No remarks added yet."}
            </Text>
          </View>

          <View style={styles.leadActionRow}>
            <TouchableOpacity
              style={styles.leadActionBtn}
              onPress={() => handleOpenStatusModal(item)}
            >
              <Ionicons name="swap-horizontal-outline" size={14} color={THEME.colors.primary} />
              <Text style={styles.leadActionText}>Status</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.leadActionBtn}
              onPress={() => handleOpenRemarkModal(item)}
            >
              <Ionicons name="create-outline" size={14} color={THEME.colors.primary} />
              <Text style={styles.leadActionText}>
                {latestRemark ? "Edit Remark" : "Add Remark"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.leadActionBtn}
              onPress={() => handleOpenHistoryModal(item)}
            >
              <Ionicons name="time-outline" size={14} color="#475569" />
              <Text style={[styles.leadActionText, { color: "#475569" }]}>History</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    let name = "";
    let sub = "";
    let date = "";

    if (activeTab === "All Clients") {
      name = item.name;
      sub = item.phone || item.email || "Client";
      date = item.createdAt
        ? new Date(item.createdAt).toLocaleDateString("en-GB")
        : "";
    } else if (activeTab === "Projects") {
      name = item.name;
      sub = item.clientName || "Project";
      date = item.startDate
        ? new Date(item.startDate).toLocaleDateString("en-GB")
        : "";
    }

    return (
      <View key={item._id} style={styles.listItem}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {name ? name.charAt(0).toUpperCase() : "?"}
          </Text>
        </View>
        <View style={styles.listInfo}>
          <Text style={styles.listName}>{name}</Text>
          <Text style={styles.listSub}>{sub}</Text>
          <Text style={styles.listDate}>{date}</Text>
        </View>
        <Ionicons
          name="chevron-forward"
          size={20}
          color={THEME.colors.textSecondary}
        />
      </View>
    );
  };

  if (!hasAccess) {
    return (
      <View style={styles.restrictedContainer}>
        <Ionicons
          name="lock-closed-outline"
          size={64}
          color={THEME.colors.primary}
        />
        <Text style={styles.restrictedTitle}>Access Restricted</Text>
        <Text style={styles.restrictedSubtitle}>
          You do not have permission to access the CRM module. Please contact
          your administrator.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Ionicons
          name="search-outline"
          size={20}
          color={THEME.colors.textSecondary}
          style={styles.searchIcon}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Search clients, projects, leads..."
          placeholderTextColor={THEME.colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
        <Ionicons
          name="filter-outline"
          size={20}
          color={THEME.colors.textSecondary}
        />
      </View>

      {/* Segmented Control / Tabs */}
      <View style={styles.tabsContainer}>
        {["All Clients", "Leads", "Projects"].map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === tab && styles.tabTextActive,
              ]}
            >
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Leads Summary Counts & Status Filter Chips */}
      {activeTab === "Leads" && (
        <View style={{ marginBottom: 10 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.kpiStrip}
          >
            {[
              { label: "Total", value: leadCounts.total, color: "#7A131A" },
              { label: "Call Done", value: leadCounts.CALL_DONE, color: "#0369A1" },
              { label: "Follow-Up", value: leadCounts.FOLLOW_UP, color: "#B45309" },
              { label: "Closed", value: leadCounts.CLIENT_CLOSED, color: "#15803D" },
              { label: "Pending", value: leadCounts.PENDING, color: "#6D28D9" },
              { label: "Rejected", value: leadCounts.REJECTED, color: "#B91C1C" },
            ].map((k) => (
              <View key={k.label} style={styles.kpiChip}>
                <Text style={[styles.kpiVal, { color: k.color }]}>{k.value}</Text>
                <Text style={styles.kpiLabel}>{k.label}</Text>
              </View>
            ))}
          </ScrollView>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterStrip}
          >
            {[{ value: "All", label: "All" }, ...LEAD_STATUS_OPTIONS].map((opt) => {
              const active = leadStatusFilter === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => {
                    setLeadStatusFilter(opt.value);
                    setLeadPage(1);
                  }}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* List */}
      {loading && !refreshing ? (
        <ActivityIndicator
          size="large"
          color={THEME.colors.primary}
          style={{ marginTop: 40 }}
        />
      ) : (
        <ScrollView
          style={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[THEME.colors.primary]}
            />
          }
        >
          {data.length === 0 ? (
            <Text
              style={{
                textAlign: "center",
                marginTop: 40,
                color: THEME.colors.textSecondary,
              }}
            >
              No {activeTab.toLowerCase()} found.
            </Text>
          ) : (
            <>
              {data.map(renderItem)}
              {activeTab === "Leads" && leadTotalPages > 1 && (
                <View style={styles.paginationRow}>
                  <TouchableOpacity
                    disabled={leadPage <= 1}
                    onPress={() => setLeadPage((p) => Math.max(1, p - 1))}
                    style={[styles.pageBtn, leadPage <= 1 && { opacity: 0.4 }]}
                  >
                    <Text style={styles.pageBtnText}>← Prev</Text>
                  </TouchableOpacity>
                  <Text style={styles.pageInfo}>
                    Page {leadPage} of {leadTotalPages}
                  </Text>
                  <TouchableOpacity
                    disabled={leadPage >= leadTotalPages}
                    onPress={() => setLeadPage((p) => Math.min(leadTotalPages, p + 1))}
                    style={[styles.pageBtn, leadPage >= leadTotalPages && { opacity: 0.4 }]}
                  >
                    <Text style={styles.pageBtnText}>Next →</Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
          <View style={{ height: 100 }} />
        </ScrollView>
      )}

      {/* FAB - Specifically adding Leads */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => setShowAddModal(true)}
      >
        <Ionicons name="add" size={30} color="#fff" />
      </TouchableOpacity>

      {/* Add Lead Modal */}
      <Modal visible={showAddModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add New Lead</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ marginTop: 16 }}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter lead name"
                value={leadForm.name}
                onChangeText={(val) => setLeadForm({ ...leadForm, name: val })}
              />

              <Text style={styles.label}>Phone *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter phone number"
                keyboardType="phone-pad"
                value={leadForm.phone}
                onChangeText={(val) => setLeadForm({ ...leadForm, phone: val })}
              />

              <Text style={styles.label}>Location / City</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter location"
                value={leadForm.location}
                onChangeText={(val) =>
                  setLeadForm({ ...leadForm, location: val })
                }
              />

              <Text style={styles.label}>Requirement</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Full Home Interior"
                value={leadForm.requirement}
                onChangeText={(val) =>
                  setLeadForm({ ...leadForm, requirement: val })
                }
              />

              <TouchableOpacity
                style={[styles.submitBtn, isSubmitting && { opacity: 0.7 }]}
                onPress={handleAddLead}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitBtnText}>Save Lead</Text>
                )}
              </TouchableOpacity>
              <View style={{ height: 40 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Update Lead Status Modal */}
      <Modal visible={Boolean(statusModalLead)} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Update Lead Status</Text>
              <TouchableOpacity onPress={() => setStatusModalLead(null)}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ marginTop: 12 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>Lead: {statusModalLead?.name}</Text>
              <View style={{ gap: 8, marginTop: 6 }}>
                {LEAD_STATUS_OPTIONS.map((opt) => {
                  const active = selectedLeadStatus === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      onPress={() => setSelectedLeadStatus(opt.value)}
                      style={[
                        styles.statusOptionBtn,
                        active && { borderColor: THEME.colors.primary, backgroundColor: "#FFF5F6" },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusOptionText,
                          active && { color: THEME.colors.primary, fontWeight: "700" },
                        ]}
                      >
                        {opt.label} ({opt.value})
                      </Text>
                      {active && <Ionicons name="checkmark-circle" size={20} color={THEME.colors.primary} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.label}>Optional Remark</Text>
              <TextInput
                style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
                multiline
                placeholder="Add a note for this status update..."
                value={statusModalRemark}
                onChangeText={setStatusModalRemark}
              />
              <TouchableOpacity
                style={[styles.submitBtn, savingLeadUpdate && { opacity: 0.7 }]}
                onPress={handleSaveStatusUpdate}
                disabled={savingLeadUpdate}
              >
                {savingLeadUpdate ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitBtnText}>Save Status</Text>
                )}
              </TouchableOpacity>
              <View style={{ height: 24 }} />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Edit Remark Modal */}
      <Modal visible={Boolean(remarkModalLead)} transparent animationType="slide">
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Lead Remarks</Text>
              <TouchableOpacity onPress={() => setRemarkModalLead(null)}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.label}>{remarkModalLead?.name}</Text>
            <TextInput
              style={[styles.input, { minHeight: 100, textAlignVertical: "top" }]}
              multiline
              placeholder="Enter lead remark..."
              value={remarkText}
              onChangeText={setRemarkText}
            />
            <TouchableOpacity
              style={[styles.submitBtn, savingLeadUpdate && { opacity: 0.7 }]}
              onPress={handleSaveRemark}
              disabled={savingLeadUpdate}
            >
              {savingLeadUpdate ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitBtnText}>Save Remark</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Lead Status & Remarks History Modal */}
      <Modal visible={historyModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: "85%" }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Lead Activity History</Text>
              <TouchableOpacity onPress={() => setHistoryModalVisible(false)}>
                <Ionicons name="close" size={24} color={THEME.colors.text} />
              </TouchableOpacity>
            </View>
            {historyLoading ? (
              <ActivityIndicator size="large" color={THEME.colors.primary} style={{ marginVertical: 30 }} />
            ) : (
              <ScrollView style={{ marginTop: 12 }} showsVerticalScrollIndicator={false}>
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#0F172A", marginBottom: 10 }}>
                  {historyData?.name} ({historyData?.leadNumber || "Lead"})
                </Text>

                <Text style={styles.historySectionTitle}>Status Changes</Text>
                {(!historyData?.stageHistory || historyData.stageHistory.length === 0) ? (
                  <Text style={styles.emptyHistoryText}>No status changes recorded yet.</Text>
                ) : (
                  historyData.stageHistory.map((h, i) => (
                    <View key={h._id || i} style={styles.historyCard}>
                      <Text style={styles.historyTitle}>
                        {h.previousStage ? `${h.previousStage} → ${h.stage}` : h.stage}
                      </Text>
                      {h.note ? <Text style={styles.historyNote}>{h.note}</Text> : null}
                      <Text style={styles.historyMeta}>
                        {h.updatedByName || "System"}
                        {h.updatedByEmployeeId ? ` (${h.updatedByEmployeeId})` : ""} •{" "}
                        {new Date(h.updatedAt).toLocaleString("en-IN")}
                      </Text>
                    </View>
                  ))
                )}

                <Text style={[styles.historySectionTitle, { marginTop: 16 }]}>Remarks History</Text>
                {(!historyData?.remarksHistory || historyData.remarksHistory.length === 0) ? (
                  <Text style={styles.emptyHistoryText}>No remarks history recorded yet.</Text>
                ) : (
                  historyData.remarksHistory.map((r, i) => (
                    <View key={r._id || i} style={styles.historyCard}>
                      <Text style={styles.historyNote}>{r.text}</Text>
                      <Text style={styles.historyMeta}>
                        {r.addedByName || "Admin"}
                        {r.addedByEmployeeId ? ` (${r.addedByEmployeeId})` : ""} •{" "}
                        {new Date(r.createdAt).toLocaleString("en-IN")}
                      </Text>
                    </View>
                  ))
                )}
                <View style={{ height: 24 }} />
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: THEME.colors.background },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    margin: 20,
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  searchIcon: { marginRight: 10 },
  searchInput: { flex: 1, fontSize: 14, color: THEME.colors.text },

  tabsContainer: {
    flexDirection: "row",
    paddingHorizontal: 20,
    marginBottom: 16,
    gap: 12,
  },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  tabActive: {
    backgroundColor: THEME.colors.primary,
    borderColor: THEME.colors.primary,
  },
  tabText: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    fontWeight: "500",
  },
  tabTextActive: {
    color: "#fff",
    fontWeight: "600",
  },

  list: {
    flex: 1,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(200,16,46,0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  avatarText: {
    fontSize: 20,
    fontWeight: "bold",
    color: THEME.colors.primary,
  },
  listInfo: {
    flex: 1,
  },
  listName: {
    fontSize: 15,
    fontWeight: "600",
    color: THEME.colors.text,
  },
  listSub: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  listDate: {
    fontSize: 11,
    color: "#999",
    marginTop: 4,
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: THEME.colors.primary,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "80%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: THEME.colors.text,
  },
  label: {
    fontSize: 14,
    fontWeight: "500",
    color: THEME.colors.textSecondary,
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: THEME.colors.text,
    backgroundColor: "#f8fafc",
  },
  submitBtn: {
    backgroundColor: THEME.colors.primary,
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 24,
  },
  submitBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  restrictedContainer: {
    flex: 1,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  restrictedTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1e293b",
    marginTop: 16,
    marginBottom: 8,
  },
  restrictedSubtitle: {
    fontSize: 14,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 20,
  },
  kpiStrip: {
    paddingHorizontal: 20,
    gap: 8,
    paddingBottom: 8,
  },
  kpiChip: {
    backgroundColor: "#fff",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    minWidth: 74,
    alignItems: "center",
  },
  kpiVal: { fontSize: 16, fontWeight: "800" },
  kpiLabel: { fontSize: 11, color: "#64748B", marginTop: 2 },
  filterStrip: { paddingHorizontal: 20, gap: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  filterPillActive: {
    backgroundColor: THEME.colors.primary,
    borderColor: THEME.colors.primary,
  },
  filterPillText: { fontSize: 12, fontWeight: "600", color: "#475569" },
  filterPillTextActive: { color: "#fff" },
  leadCard: {
    backgroundColor: "#fff",
    padding: 14,
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  leadTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  statusBadgeText: { fontSize: 11, fontWeight: "700" },
  remarkBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  remarkLabel: { fontSize: 10, fontWeight: "700", color: "#64748B", textTransform: "uppercase" },
  remarkValue: { fontSize: 12.5, color: "#1E293B", marginTop: 2 },
  leadActionRow: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  leadActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#FFF5F6",
    borderWidth: 1,
    borderColor: "#FECDD3",
  },
  leadActionText: { fontSize: 12, fontWeight: "600", color: THEME.colors.primary },
  paginationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  pageBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  pageBtnText: { fontSize: 12, fontWeight: "700", color: THEME.colors.primary },
  pageInfo: { fontSize: 12, fontWeight: "600", color: "#475569" },
  statusOptionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    backgroundColor: "#fff",
  },
  statusOptionText: { fontSize: 14, color: "#1E293B" },
  historySectionTitle: { fontSize: 13, fontWeight: "700", color: THEME.colors.primary, marginBottom: 8 },
  emptyHistoryText: { fontSize: 12.5, color: "#94A3B8", fontStyle: "italic", marginBottom: 8 },
  historyCard: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 8,
  },
  historyTitle: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  historyNote: { fontSize: 12.5, color: "#334155", marginTop: 2 },
  historyMeta: { fontSize: 11, color: "#64748B", marginTop: 4 },
});
