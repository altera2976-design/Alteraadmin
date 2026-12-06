import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import * as IntentLauncher from "expo-intent-launcher";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Image,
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
import DevotionalBanner from "../../../components/DevotionalBanner";
import { API_URL, STORAGE_KEYS } from "../../../constants/config";
import { THEME } from "../../../constants/theme";
import { useAuth } from "../../../context/AuthContext";
import { projectApi } from "../../../services/projectApi";
import { getSocket } from "../../../services/socket";

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const userRole = (user as any)?.role;
  const isSuperUser =
    user?.isSuperAdmin === true ||
    user?.originalRole === "SUPER_ADMIN" ||
    userRole?.toUpperCase() === "SUPER_ADMIN" ||
    user?.email?.toLowerCase() === "alterakitcheninteriorr@gmail.com" ||
    user?.employeeId === "EMP001";
  const isAdmin =
    isSuperUser ||
    userRole === "ADMIN" ||
    userRole?.toUpperCase() === "ADMIN";
  const attPerm = user?.permissions?.attendance;
  const canManualAttendance =
    isSuperUser ||
    (user?.isAdminPanelEnabled === true &&
      (attPerm === true || attPerm?.create === true));

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dashboardData, setDashboardData] = useState<any>(null);

  // Quick Task Update Modal for Employees
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [taskProgressInput, setTaskProgressInput] = useState("50");
  const [taskStatusInput, setTaskStatusInput] = useState("In Progress");
  const [taskCommentInput, setTaskCommentInput] = useState("");
  const [taskModalImages, setTaskModalImages] = useState<string[]>([]);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [updatingTask, setUpdatingTask] = useState(false);

  const fetchStats = useCallback(async () => {
    try {
      const res = await projectApi.getDashboardStats();
      if (res?.success) {
        setDashboardData(res.data);
      }
    } catch (err) {
      console.error("Error loading dashboard stats:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let idleHandle: any = null;

    if (Platform.OS !== "web" && typeof requestIdleCallback === "function") {
      idleHandle = requestIdleCallback(() => fetchStats());
    } else {
      fetchStats();
    }

    // Connect to Socket.io for live updates
    const socket = getSocket();

    const handleLiveUpdate = () => {
      fetchStats();
    };

    if (socket) {
      socket.on("project:created", handleLiveUpdate);
      socket.on("project:updated", handleLiveUpdate);
      socket.on("project:deleted", handleLiveUpdate);
      socket.on("task:created", handleLiveUpdate);
      socket.on("task:updated", handleLiveUpdate);
      socket.on("notification:new", handleLiveUpdate);
    }

    return () => {
      if (idleHandle !== null && typeof cancelIdleCallback === "function") {
        cancelIdleCallback(idleHandle);
      }
      if (socket) {
        socket.off("project:created", handleLiveUpdate);
        socket.off("project:updated", handleLiveUpdate);
        socket.off("project:deleted", handleLiveUpdate);
        socket.off("task:created", handleLiveUpdate);
        socket.off("task:updated", handleLiveUpdate);
        socket.off("notification:new", handleLiveUpdate);
      }
    };
  }, [fetchStats]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchStats();
  };

  const handlePickCamera = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Permission Required",
          "Camera permission is required to capture progress photos.",
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        quality: 0.7,
        allowsEditing: false,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        setTaskModalImages((prev) => [...prev, result.assets[0].uri]);
      }
    } catch {
      Alert.alert("Camera Error", "Could not open camera.");
    }
  };

  const handlePickGallery = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "Permission Required",
          "Gallery permission is required to select progress photos.",
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 0.7,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uris = result.assets.map((a) => a.uri);
        setTaskModalImages((prev) => [...prev, ...uris]);
      }
    } catch {
      Alert.alert("Gallery Error", "Could not select images.");
    }
  };

  const handleRemoveTaskImage = (indexToRemove: number) => {
    setTaskModalImages((prev) =>
      prev.filter((_, idx) => idx !== indexToRemove),
    );
  };

  const handleUpdateTaskSubmit = async () => {
    if (!selectedTask) return;
    try {
      setUpdatingTask(true);
      const taskId = selectedTask._id;

      // Convert local image URIs to base64 attachments for backend storage
      const preparedAttachments: any[] = [];
      for (let i = 0; i < taskModalImages.length; i++) {
        const uri = taskModalImages[i];
        try {
          const filename =
            uri.split("/").pop() || `proof_${Date.now()}_${i}.jpg`;
          const base64Data = await FileSystem.readAsStringAsync(uri, {
            encoding: "base64",
          });
          const mimeType = filename.toLowerCase().endsWith(".png")
            ? "image/png"
            : "image/jpeg";
          preparedAttachments.push({
            fileName: filename,
            originalName: filename,
            base64Data,
            fileType: mimeType,
            mimeType,
          });
        } catch (fileErr) {
          console.warn("Failed reading image file as base64:", fileErr);
        }
      }

      await projectApi.updateTaskProgress(taskId, {
        progress: Number(taskProgressInput),
        status: taskStatusInput as any,
        comment: taskCommentInput.trim() || undefined,
        attachments:
          preparedAttachments.length > 0 ? preparedAttachments : undefined,
      });

      setSelectedTask(null);
      setTaskCommentInput("");
      setTaskModalImages([]);
      fetchStats();
      Alert.alert(
        "Success",
        "Task progress and proof images updated successfully!",
      );
    } catch (err: any) {
      Alert.alert(
        "Error",
        err.response?.data?.message || "Failed to update task.",
      );
    } finally {
      setUpdatingTask(false);
    }
  };

  const [openingFileId, setOpeningFileId] = useState<string | null>(null);

  const getFullAttachmentUrl = (rawUrl?: string) => {
    if (!rawUrl) return "";
    if (rawUrl.startsWith("data:")) return rawUrl;
    const baseHost = API_URL.replace(/\/api\/?$/, "");
    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
      if (
        /http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?/i.test(
          rawUrl,
        )
      ) {
        const pathPart = rawUrl.replace(/^http:\/\/[^\/]+/, "");
        return `${baseHost}/${pathPart.replace(/^\/+/, "")}`;
      }
      return rawUrl;
    }
    return `${baseHost}/${rawUrl.replace(/^\/+/, "")}`;
  };

  const handleOpenAttachment = async (att: any) => {
    const rawUrl =
      att?.fileUrl ||
      att?.url ||
      (att?.driveFileId
        ? `/api/files/drive/${att.driveFileId}`
        : att?.driveUrl);
    const finalUrl = getFullAttachmentUrl(rawUrl);
    const rawName =
      att?.fileName || att?.originalName || att?.name || "attachment.pdf";
    const mimeType = (att?.mimeType || att?.fileType || "").toLowerCase();
    const attId = att?._id || att?.id || att?.driveFileId || rawName;

    if (!finalUrl) {
      Alert.alert("Invalid File", "This attachment has no valid file URL.");
      return;
    }

    try {
      setOpeningFileId(attId);
      const token = await SecureStore.getItemAsync(STORAGE_KEYS.TOKEN);

      let ext = ".pdf";
      const isPdf =
        mimeType.includes("pdf") ||
        /\.pdf$/i.test(rawName) ||
        finalUrl.toLowerCase().includes(".pdf");
      if (!isPdf && rawName.includes(".")) ext = `.${rawName.split(".").pop()}`;

      const safeBaseName = rawName.replace(/[^a-zA-Z0-9_-]/g, "_");
      const filenameWithExt = safeBaseName
        .toLowerCase()
        .endsWith(ext.toLowerCase())
        ? safeBaseName
        : `${safeBaseName}${ext}`;
      const localFileUri = `${FileSystem.cacheDirectory}${Date.now()}_${filenameWithExt}`;

      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const downloadRes = await FileSystem.downloadAsync(
        finalUrl,
        localFileUri,
        { headers },
      );

      if (downloadRes.status === 200) {
        if (Platform.OS === "android") {
          try {
            const contentUri = await FileSystem.getContentUriAsync(
              downloadRes.uri,
            );
            await IntentLauncher.startActivityAsync(
              "android.intent.action.VIEW",
              {
                data: contentUri,
                flags: 1,
                type: isPdf ? "application/pdf" : att?.mimeType || "*/*",
              },
            );
            return;
          } catch (e: any) {
            console.log("IntentLauncher failed, falling back to Sharing", e);
            if (e.message && e.message.includes("NoActivityFound")) {
              Alert.alert(
                "No PDF Viewer",
                "No app found to open PDFs. Please install a PDF viewer from the Play Store.",
              );
              return;
            }
          }
        }

        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          try {
            await Sharing.shareAsync(downloadRes.uri, {
              mimeType: isPdf
                ? "application/pdf"
                : att?.mimeType || "application/octet-stream",
              dialogTitle: `Open ${rawName}`,
              UTI: isPdf ? "com.adobe.pdf" : undefined,
            });
          } catch (shareErr) {
            Alert.alert(
              "Cannot Open File",
              "There was an error opening the file. You may need to install an app that supports this file format.",
            );
          }
        } else {
          await WebBrowser.openBrowserAsync(downloadRes.uri);
        }
      } else {
        Alert.alert("Download Failed", "Could not fetch the document.");
      }
    } catch (err) {
      console.error("File open error:", err);
      Alert.alert("Error", "Unable to open file.");
    } finally {
      setOpeningFileId(null);
    }
  };

  if (loading && !dashboardData) {
    return (
      <View style={styles.centerRoot}>
        <ActivityIndicator size="large" color={THEME.colors.primary} />
        <Text style={styles.loadingText}>Loading Dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[THEME.colors.primary]}
          />
        }
      >
        {/* Devotional God Image Header Banner (Lord Khatu Shyam Ji, Balaji Sarkar, Shiva Ji, Radha Krishna) */}
        <DevotionalBanner />

        {/* ========================================================================= */}
        {/* 1. ADMIN DASHBOARD VIEW */}
        {/* ========================================================================= */}
        {isAdmin ? (
          <>
            {/* Total Projects & Revenue Header Card */}
            <View style={styles.redCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.redCardSub}>ADMIN CONSOLE</Text>
                <Text style={styles.redCardTitle}>Total Projects</Text>
                <Text style={styles.redCardValue}>
                  {dashboardData?.totalProjects ?? 0}
                </Text>
                <Text style={styles.redCardFoot}>
                  Active: {dashboardData?.activeProjects ?? 0} | Done:{" "}
                  {dashboardData?.completedProjects ?? 0}
                </Text>
              </View>
              <View style={styles.revenueBox}>
                <Text style={styles.revenueBoxLabel}>Total Revenue</Text>
                <Text style={styles.revenueBoxVal}>
                  ₹
                  {Number(dashboardData?.totalRevenue ?? 0).toLocaleString(
                    "en-IN",
                  )}
                </Text>
                <Text style={styles.pendingPayLabel}>
                  Pending: ₹
                  {Number(dashboardData?.pendingPayments ?? 0).toLocaleString(
                    "en-IN",
                  )}
                </Text>
              </View>
            </View>

            {/* Quick Action Shortcuts */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.actionScroll}
              contentContainerStyle={styles.actionRowContainer}
            >
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => router.push("/(app)/tabs/projects")}
                activeOpacity={0.8}
              >
                <Ionicons name="add-circle" size={18} color="#fff" />
                <Text style={styles.actionBtnText}>Projects</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtnSecondary}
                onPress={() => router.push("/(app)/quotation")}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="document-text"
                  size={18}
                  color={THEME.colors.primary}
                />
                <Text style={styles.actionBtnSecondaryText}>Quotations</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtnSecondary}
                onPress={() => router.push("/(app)/attendance")}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="calendar"
                  size={18}
                  color={THEME.colors.primary}
                />
                <Text style={styles.actionBtnSecondaryText}>Attendance</Text>
              </TouchableOpacity>
              {canManualAttendance && (
                <TouchableOpacity
                  style={styles.actionBtnSecondary}
                  onPress={() =>
                    router.push({
                      pathname: "/(app)/attendance",
                      params: { tab: "admin", openManual: "1" },
                    })
                  }
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="create-outline"
                    size={18}
                    color={THEME.colors.primary}
                  />
                  <Text style={styles.actionBtnSecondaryText}>
                    Manual Attendance
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.actionBtnSecondary}
                onPress={() => router.push("/(app)/tabs/reports")}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="pie-chart"
                  size={18}
                  color={THEME.colors.primary}
                />
                <Text style={styles.actionBtnSecondaryText}>Reports</Text>
              </TouchableOpacity>
            </ScrollView>

            {/* 2x2 Operational Grid */}
            <View style={styles.grid}>
              <TouchableOpacity
                style={styles.gridItem}
                onPress={() => router.push("/(app)/tabs/crm")}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.gridIconWrap,
                    { backgroundColor: "rgba(30,144,255,0.1)" },
                  ]}
                >
                  <Ionicons name="people" size={22} color="#1E90FF" />
                </View>
                <Text style={styles.gridLabel}>Total Clients</Text>
                <Text style={styles.gridValue}>
                  {dashboardData?.totalClients ?? 0}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.gridItem}
                onPress={() => router.push("/(app)/tabs/profile")}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.gridIconWrap,
                    { backgroundColor: "rgba(46,204,113,0.1)" },
                  ]}
                >
                  <Ionicons name="person" size={22} color="#2ECC71" />
                </View>
                <Text style={styles.gridLabel}>Employees</Text>
                <Text style={styles.gridValue}>
                  {dashboardData?.activeEmployees ?? 0}
                  <Text style={styles.gridValueSub}>
                    {" "}
                    / {dashboardData?.totalEmployees ?? 0}
                  </Text>
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.gridItem}
                onPress={() => router.push("/(app)/attendance")}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.gridIconWrap,
                    { backgroundColor: "rgba(230,126,34,0.1)" },
                  ]}
                >
                  <Ionicons name="time" size={22} color="#E67E22" />
                </View>
                <Text style={styles.gridLabel}>Today's Attendance</Text>
                <Text style={styles.gridValue}>
                  {dashboardData?.todayAttendance?.totalCheckedIn ?? 0}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.gridItem}
                onPress={() => router.push("/(app)/quotation")}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.gridIconWrap,
                    { backgroundColor: "rgba(155,89,182,0.1)" },
                  ]}
                >
                  <Ionicons name="document-text" size={22} color="#9B59B6" />
                </View>
                <Text style={styles.gridLabel}>Quotations</Text>
                <Text style={styles.gridValue}>
                  {dashboardData?.pendingQuotations ?? 0}
                  <Text style={styles.gridValueSub}> pending</Text>
                </Text>
              </TouchableOpacity>
            </View>

            {/* Project Status Summary */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Project Pipeline</Text>
                <TouchableOpacity
                  onPress={() => router.push("/(app)/tabs/projects")}
                >
                  <Text style={styles.seeAllText}>View All</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.statusChipsContainer}>
                <View style={[styles.statusChip, { borderColor: "#3498DB" }]}>
                  <Text style={[styles.statusChipNum, { color: "#3498DB" }]}>
                    {dashboardData?.projectSummary?.inProgress ?? 0}
                  </Text>
                  <Text style={styles.statusChipLabel}>In Progress</Text>
                </View>
                <View style={[styles.statusChip, { borderColor: "#E67E22" }]}>
                  <Text style={[styles.statusChipNum, { color: "#E67E22" }]}>
                    {dashboardData?.projectSummary?.planning ?? 0}
                  </Text>
                  <Text style={styles.statusChipLabel}>Planning</Text>
                </View>
                <View style={[styles.statusChip, { borderColor: "#95A5A6" }]}>
                  <Text style={[styles.statusChipNum, { color: "#95A5A6" }]}>
                    {dashboardData?.projectSummary?.onHold ?? 0}
                  </Text>
                  <Text style={styles.statusChipLabel}>On Hold</Text>
                </View>
                <View style={[styles.statusChip, { borderColor: "#2ECC71" }]}>
                  <Text style={[styles.statusChipNum, { color: "#2ECC71" }]}>
                    {dashboardData?.projectSummary?.completed ?? 0}
                  </Text>
                  <Text style={styles.statusChipLabel}>Completed</Text>
                </View>
              </View>
            </View>

            {/* Recent Activities from Audit Log */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Live Activity Feed</Text>
              {dashboardData?.recentActivities &&
              dashboardData.recentActivities.length > 0 ? (
                dashboardData.recentActivities.map((item: any) => (
                  <View key={item.id} style={styles.activityItem}>
                    <View style={styles.activityIconWrap}>
                      <Ionicons
                        name={
                          item.icon === "briefcase"
                            ? "briefcase-outline"
                            : item.icon === "camera"
                              ? "camera-outline"
                              : "checkbox-outline"
                        }
                        size={16}
                        color={THEME.colors.primary}
                      />
                    </View>
                    <View style={styles.activityInfo}>
                      <Text style={styles.activityTitle}>{item.title}</Text>
                      <Text style={styles.activityTime}>
                        {new Date(item.date).toLocaleDateString("en-IN", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyText}>No recent activity yet.</Text>
              )}
            </View>
          </>
        ) : (
          /* ========================================================================= */
          /* 2. EMPLOYEE DASHBOARD VIEW */
          /* ========================================================================= */
          <>
            {/* Welcome Banner with Dynamic Time-Based Greeting */}
            <View style={styles.empWelcomeCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.empWelcomeGreet}>
                  {new Date().getHours() < 12
                    ? "Good Morning"
                    : new Date().getHours() < 17
                      ? "Good Afternoon"
                      : "Good Evening"}
                  ,
                </Text>
                <Text style={styles.empWelcomeName}>
                  {dashboardData?.welcomeName || user?.name || "Employee"}
                </Text>
                <View style={styles.empBadge}>
                  <Text style={styles.empBadgeText}>
                    {dashboardData?.designation ||
                      user?.designation ||
                      "Team Member"}
                  </Text>
                  {dashboardData?.employeeId ? (
                    <Text style={styles.empBadgeId}>
                      ID: {dashboardData.employeeId}
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={styles.empAvatarCircle}>
                <Text style={styles.empAvatarText}>
                  {(dashboardData?.welcomeName || user?.name || "E").charAt(0)}
                </Text>
              </View>
            </View>

            {/* My Salary & Overtime Card (Own Salary Only) */}
            <View style={styles.section}>
              <View style={styles.salaryCardContainer}>
                <View style={styles.salaryCardHeader}>
                  <View>
                    <Text style={styles.salaryCardTitle}>
                      My Salary &amp; Overtime
                    </Text>
                    <Text style={styles.salaryCardSub}>
                      Monthly Base + Overtime Earnings
                    </Text>
                  </View>
                  {user?.accessStatus === "APPROVED" &&
                    user?.salaryStatus !== "NOT_SET" && (
                      <TouchableOpacity
                        onPress={() => router.push("/(app)/salary")}
                      >
                        <Text style={styles.seeAllText}>View Payslips</Text>
                      </TouchableOpacity>
                    )}
                </View>

                {!user?.accessStatus ||
                user?.accessStatus === "PENDING" ||
                user?.salaryStatus === "NOT_SET" ? (
                  <View style={{ paddingVertical: 15, alignItems: "center" }}>
                    <Ionicons
                      name="time-outline"
                      size={32}
                      color="#9CA3AF"
                      style={{ marginBottom: 8 }}
                    />
                    <Text
                      style={{
                        color: "#4B5563",
                        fontSize: 14,
                        textAlign: "center",
                        fontWeight: "500",
                      }}
                    >
                      Pending Admin Approval
                    </Text>
                    <Text
                      style={{
                        color: "#6B7280",
                        fontSize: 12,
                        textAlign: "center",
                        marginTop: 4,
                      }}
                    >
                      Your salary details will appear here once the admin sets
                      them up.
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.salaryRow}>
                      <View style={styles.salaryItem}>
                        <Text style={styles.salaryItemLabel}>Base Salary</Text>
                        <Text style={styles.salaryItemVal}>
                          ₹
                          {Number(
                            dashboardData?.mySalary?.basicSalary ||
                              user?.salary ||
                              0,
                          ).toLocaleString("en-IN")}
                        </Text>
                      </View>
                      <View style={styles.salaryItem}>
                        <Text style={styles.salaryItemLabel}>Overtime</Text>
                        <Text
                          style={[styles.salaryItemVal, { color: "#D97706" }]}
                        >
                          {dashboardData?.mySalary?.overtimeHours || 0} hrs
                        </Text>
                      </View>
                      <View style={styles.salaryItem}>
                        <Text style={styles.salaryItemLabel}>OT Payment</Text>
                        <Text
                          style={[styles.salaryItemVal, { color: "#7A131A" }]}
                        >
                          +₹
                          {Number(
                            dashboardData?.mySalary?.overtimePayment || 0,
                          ).toLocaleString("en-IN")}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.salaryTotalDivider} />
                    <View style={styles.salaryTotalRow}>
                      <Text style={styles.salaryTotalLabel}>
                        Total Payable Salary
                      </Text>
                      <Text style={styles.salaryTotalVal}>
                        ₹
                        {Number(
                          dashboardData?.mySalary?.netSalary ||
                            user?.salary ||
                            0,
                        ).toLocaleString("en-IN")}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            </View>

            {/* Today's Attendance Widget */}
            <View style={styles.section}>
              <View style={styles.attWidget}>
                <View style={styles.attHeaderRow}>
                  <View>
                    <Text style={styles.attWidgetTitle}>
                      Today's Attendance
                    </Text>
                    <Text style={styles.attWidgetDate}>
                      {new Date().toLocaleDateString("en-IN", {
                        weekday: "long",
                        day: "numeric",
                        month: "short",
                      })}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.attStatusBadge,
                      dashboardData?.todayAttendance?.isCheckedIn
                        ? styles.attBadgePresent
                        : styles.attBadgePending,
                    ]}
                  >
                    <Text
                      style={[
                        styles.attStatusText,
                        dashboardData?.todayAttendance?.isCheckedIn
                          ? styles.attStatusTextPresent
                          : styles.attStatusTextPending,
                      ]}
                    >
                      {dashboardData?.todayAttendance?.isCheckedIn
                        ? "Checked In"
                        : "Not Checked In"}
                    </Text>
                  </View>
                </View>

                {dashboardData?.todayAttendance?.projectName ? (
                  <View style={styles.siteTag}>
                    <Ionicons name="location" size={14} color="#555" />
                    <Text style={styles.siteTagText}>
                      Site: {dashboardData.todayAttendance.projectName}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.attActionsRow}>
                  <TouchableOpacity
                    style={[
                      styles.attBtn,
                      dashboardData?.todayAttendance?.isCheckedIn
                        ? styles.attBtnCheckout
                        : styles.attBtnCheckin,
                    ]}
                    onPress={() => router.push("/(app)/attendance")}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={
                        dashboardData?.todayAttendance?.isCheckedIn
                          ? "log-out-outline"
                          : "camera-outline"
                      }
                      size={18}
                      color="#fff"
                    />
                    <Text style={styles.attBtnText}>
                      {dashboardData?.todayAttendance?.isCheckedIn
                        ? dashboardData?.todayAttendance?.isCheckedOut
                          ? "Completed Today"
                          : "Selfie Check Out"
                        : "Selfie Check In"}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.attDetailsBtn}
                    onPress={() => router.push("/(app)/attendance")}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.attDetailsBtnText}>View Logs</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* My Projects Summary */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Text style={styles.sectionTitle}>My Projects</Text>
                  <View style={styles.countPill}>
                    <Text style={styles.countPillText}>
                      {dashboardData?.myProjects?.total ?? 0}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => router.push("/(app)/tabs/projects")}
                >
                  <Text style={styles.seeAllText}>See All</Text>
                </TouchableOpacity>
              </View>

              {dashboardData?.myProjects?.list &&
              dashboardData.myProjects.list.length > 0 ? (
                dashboardData.myProjects.list.map((proj: any) => (
                  <TouchableOpacity
                    key={proj._id}
                    style={styles.empProjectCard}
                    onPress={() =>
                      router.push({
                        pathname: "/(app)/project-detail",
                        params: { id: proj._id },
                      } as any)
                    }
                    activeOpacity={0.8}
                  >
                    <View style={styles.empProjTopRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.empProjTitle} numberOfLines={1}>
                          {proj.name}
                        </Text>
                        <Text style={styles.empProjClient}>
                          Client: {proj.client}
                        </Text>
                      </View>
                      <View style={styles.roleTag}>
                        <Text style={styles.roleTagText}>
                          {proj.myRole || "Team Member"}
                        </Text>
                      </View>
                    </View>

                    {proj.projectAddress ? (
                      <View style={styles.locRow}>
                        <Ionicons
                          name="location-outline"
                          size={14}
                          color="#777"
                        />
                        <Text style={styles.locText} numberOfLines={1}>
                          {proj.projectAddress}
                        </Text>
                      </View>
                    ) : null}

                    {/* Progress Bar */}
                    <View style={styles.progressRow}>
                      <View style={styles.progressBarBg}>
                        <View
                          style={[
                            styles.progressBarFill,
                            { width: `${proj.progress || 0}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.progressVal}>
                        {proj.progress || 0}%
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons name="briefcase-outline" size={36} color="#bbb" />
                  <Text style={styles.emptyCardTitle}>
                    No Projects Assigned
                  </Text>
                  <Text style={styles.emptyCardSub}>
                    When an Admin assigns you to a project, it will appear here.
                  </Text>
                </View>
              )}
            </View>

            {/* My Tasks Section */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Text style={styles.sectionTitle}>My Tasks</Text>
                  <View
                    style={[styles.countPill, { backgroundColor: "#E67E22" }]}
                  >
                    <Text style={styles.countPillText}>
                      {dashboardData?.myTasks?.pending ?? 0} Pending
                    </Text>
                  </View>
                </View>
              </View>

              {dashboardData?.myTasks?.topTasks &&
              dashboardData.myTasks.topTasks.length > 0 ? (
                dashboardData.myTasks.topTasks.map((task: any) => (
                  <View key={task._id} style={styles.empTaskCard}>
                    <View style={styles.empTaskHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.empTaskTitle}>{task.name}</Text>
                        <Text style={styles.empTaskProj}>
                          {task.projectName}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.priorityBadge,
                          task.priority === "Urgent" || task.priority === "High"
                            ? styles.priorityHigh
                            : styles.priorityMedium,
                        ]}
                      >
                        <Text style={styles.priorityText}>{task.priority}</Text>
                      </View>
                    </View>

                    <View style={styles.empTaskFooter}>
                      <Text style={styles.taskStatusText}>
                        Status:{" "}
                        <Text
                          style={{
                            fontWeight: "700",
                            color: THEME.colors.primary,
                          }}
                        >
                          {task.status === "Blocked"
                            ? "On Hold"
                            : task.status === "To Do"
                              ? "Pending"
                              : task.status}
                        </Text>{" "}
                        ({task.progress || 0}%)
                      </Text>
                      <TouchableOpacity
                        style={styles.updateTaskBtn}
                        onPress={() => {
                          setSelectedTask(task);
                          setTaskProgressInput(String(task.progress || 0));
                          const initialStatus =
                            task.status === "Blocked" ||
                            task.status === "On Hold"
                              ? "On Hold"
                              : task.status === "To Do" ||
                                  task.status === "Pending"
                                ? "Pending"
                                : task.status || "In Progress";
                          setTaskStatusInput(initialStatus);
                          setTaskCommentInput("");
                          setTaskModalImages([]);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.updateTaskBtnText}>Update</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons name="checkbox-outline" size={32} color="#2ECC71" />
                  <Text style={styles.emptyCardTitle}>All Caught Up!</Text>
                  <Text style={styles.emptyCardSub}>
                    You have no pending tasks right now.
                  </Text>
                </View>
              )}
            </View>

            {/* My Leave & Payroll Summary */}
            <View style={styles.grid}>
              <TouchableOpacity
                style={styles.gridItem}
                onPress={() => router.push("/(app)/attendance")}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.gridIconWrap,
                    { backgroundColor: "rgba(52,152,219,0.1)" },
                  ]}
                >
                  <Ionicons name="calendar-outline" size={22} color="#3498DB" />
                </View>
                <Text style={styles.gridLabel}>Available Leave</Text>
                <Text style={styles.gridValue}>
                  {dashboardData?.myLeave?.available ?? 18}
                  <Text style={styles.gridValueSub}> days</Text>
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.gridItem}
                onPress={() => router.push("/(app)/salary")}
                activeOpacity={0.8}
              >
                <View
                  style={[
                    styles.gridIconWrap,
                    { backgroundColor: "rgba(46,204,113,0.1)" },
                  ]}
                >
                  <Ionicons name="cash-outline" size={22} color="#2ECC71" />
                </View>
                <Text style={styles.gridLabel}>My Payslips</Text>
                <Text style={styles.gridValue}>
                  {dashboardData?.myPayroll?.payslipsCount ?? 0}
                  <Text style={styles.gridValueSub}> files</Text>
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>

      {/* Task Update Modal */}
      <Modal visible={!!selectedTask} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Update Task Progress</Text>
              <TouchableOpacity onPress={() => setSelectedTask(null)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {selectedTask ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ maxHeight: 560 }}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.modalBody}>
                  <Text style={styles.modalTaskName}>{selectedTask.name}</Text>
                  <Text style={styles.modalTaskProject}>
                    {selectedTask.projectName || "General Operations"}
                  </Text>

                  {/* Super Admin / Admin Assigned Attachments & Documents */}
                  {((selectedTask.attachments &&
                    selectedTask.attachments.length > 0) ||
                    selectedTask.pdfUrl) && (
                    <View style={styles.adminAttachmentsBox}>
                      <View style={styles.adminAttachmentsHeader}>
                        <Ionicons
                          name="document-attach-outline"
                          size={16}
                          color={THEME.colors.primary}
                        />
                        <Text style={styles.adminAttachmentsTitle}>
                          Assigned by Superadmin / Admin:
                        </Text>
                      </View>

                      {selectedTask.pdfUrl && (
                        <TouchableOpacity
                          style={styles.attachedDocBtn}
                          onPress={() =>
                            handleOpenAttachment({
                              fileUrl: selectedTask.pdfUrl,
                              mimeType: "application/pdf",
                              originalName: "Task_Document.pdf",
                            })
                          }
                          disabled={!!openingFileId}
                        >
                          {openingFileId ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Ionicons
                              name="document-text"
                              size={16}
                              color="#fff"
                            />
                          )}
                          <Text style={styles.attachedDocBtnText}>
                            {openingFileId
                              ? "Opening PDF..."
                              : "View Attached Document (PDF)"}
                          </Text>
                        </TouchableOpacity>
                      )}

                      {selectedTask.attachments &&
                        selectedTask.attachments.length > 0 && (
                          <View style={{ gap: 6, marginTop: 6 }}>
                            {selectedTask.attachments.map(
                              (att: any, idx: number) => {
                                const isImg =
                                  (
                                    att.fileType ||
                                    att.mimeType ||
                                    ""
                                  ).startsWith("image/") ||
                                  /\.(jpg|jpeg|png|webp|gif)$/i.test(
                                    att.originalName || att.fileName || "",
                                  );
                                const fullUrl = getFullAttachmentUrl(
                                  att.url || att.fileUrl || att.driveUrl,
                                );
                                return (
                                  <View
                                    key={att._id || idx}
                                    style={styles.attachmentItemRow}
                                  >
                                    {isImg && fullUrl ? (
                                      <TouchableOpacity
                                        onPress={() =>
                                          setPreviewImageUrl(fullUrl)
                                        }
                                      >
                                        <Image
                                          source={{ uri: fullUrl }}
                                          style={styles.attachmentThumbSmall}
                                        />
                                      </TouchableOpacity>
                                    ) : (
                                      <Ionicons
                                        name="document-outline"
                                        size={20}
                                        color="#555"
                                      />
                                    )}
                                    <Text
                                      style={styles.attachmentItemName}
                                      numberOfLines={1}
                                    >
                                      {att.originalName ||
                                        att.fileName ||
                                        `Attachment #${idx + 1}`}
                                    </Text>
                                    {fullUrl ? (
                                      <TouchableOpacity
                                        style={styles.viewFileBtn}
                                        onPress={() =>
                                          isImg
                                            ? setPreviewImageUrl(fullUrl)
                                            : handleOpenAttachment(att)
                                        }
                                      >
                                        <Text style={styles.viewFileBtnText}>
                                          {isImg ? "View" : "Open"}
                                        </Text>
                                      </TouchableOpacity>
                                    ) : null}
                                  </View>
                                );
                              },
                            )}
                          </View>
                        )}
                    </View>
                  )}

                  <Text style={styles.inputLabel}>
                    Progress Percentage (0 - 100%):
                  </Text>
                  <TextInput
                    style={styles.textInput}
                    keyboardType="number-pad"
                    value={taskProgressInput}
                    onChangeText={setTaskProgressInput}
                    placeholder="e.g. 75"
                  />

                  <Text style={styles.inputLabel}>Status:</Text>
                  <View style={styles.modalStatusRow}>
                    {["Pending", "In Progress", "On Hold", "Completed"].map(
                      (st) => (
                        <TouchableOpacity
                          key={st}
                          style={[
                            styles.modalStatusChip,
                            taskStatusInput === st &&
                              styles.modalStatusChipActive,
                          ]}
                          onPress={() => {
                            setTaskStatusInput(st);
                            if (st === "Completed") setTaskProgressInput("100");
                          }}
                        >
                          <Text
                            style={[
                              styles.modalStatusChipText,
                              taskStatusInput === st &&
                                styles.modalStatusChipTextActive,
                            ]}
                          >
                            {st}
                          </Text>
                        </TouchableOpacity>
                      ),
                    )}
                  </View>

                  <Text style={styles.inputLabel}>Comment / Work Done:</Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      { height: 70, textAlignVertical: "top" },
                    ]}
                    multiline
                    value={taskCommentInput}
                    onChangeText={setTaskCommentInput}
                    placeholder="e.g. Completed kitchen base cabinet framing..."
                  />

                  {/* Upload Images / Camera Proof Option */}
                  <View style={styles.uploadSectionBox}>
                    <Text style={styles.inputLabel}>
                      📸 Upload Images / Proof of Work:
                    </Text>
                    <View style={styles.uploadBtnRow}>
                      <TouchableOpacity
                        style={styles.uploadProofBtn}
                        onPress={handlePickCamera}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="camera" size={18} color="#fff" />
                        <Text style={styles.uploadProofBtnText}>
                          Take Photo
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.uploadProofBtn,
                          { backgroundColor: "#374151" },
                        ]}
                        onPress={handlePickGallery}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="images" size={18} color="#fff" />
                        <Text style={styles.uploadProofBtnText}>
                          From Gallery
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Horizontal preview strip of selected photos */}
                    {taskModalImages.length > 0 && (
                      <View style={styles.previewStripContainer}>
                        <Text style={styles.previewCountText}>
                          {taskModalImages.length} photo
                          {taskModalImages.length > 1 ? "s" : ""} attached:
                        </Text>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          style={styles.previewScroll}
                        >
                          {taskModalImages.map((uri, idx) => (
                            <View
                              key={uri + idx}
                              style={styles.previewThumbWrap}
                            >
                              <TouchableOpacity
                                onPress={() => setPreviewImageUrl(uri)}
                              >
                                <Image
                                  source={{ uri }}
                                  style={styles.previewThumbImg}
                                />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.removeThumbBadge}
                                onPress={() => handleRemoveTaskImage(idx)}
                                hitSlop={{
                                  top: 8,
                                  bottom: 8,
                                  left: 8,
                                  right: 8,
                                }}
                              >
                                <Ionicons
                                  name="close-circle"
                                  size={20}
                                  color="#DC2626"
                                />
                              </TouchableOpacity>
                            </View>
                          ))}
                        </ScrollView>
                      </View>
                    )}
                  </View>

                  <TouchableOpacity
                    style={styles.modalSubmitBtn}
                    onPress={handleUpdateTaskSubmit}
                    disabled={updatingTask}
                  >
                    {updatingTask ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.modalSubmitBtnText}>Save Update</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Full Size Image Preview Modal */}
      <Modal visible={!!previewImageUrl} transparent animationType="fade">
        <View style={styles.previewFullOverlay}>
          <TouchableOpacity
            style={styles.previewFullCloseBtn}
            onPress={() => setPreviewImageUrl(null)}
          >
            <Ionicons name="close" size={28} color="#fff" />
          </TouchableOpacity>
          {previewImageUrl && (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.previewFullImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: THEME.colors.background },
  centerRoot: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: "#666",
    fontWeight: "500",
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },

  // Salary Card Styles
  salaryCardContainer: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 2,
  },
  salaryCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  salaryCardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
  },
  salaryCardSub: {
    fontSize: 11,
    color: "#64748B",
    marginTop: 2,
  },
  salaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 12,
  },
  salaryItem: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#F1F5F9",
  },
  salaryItemLabel: {
    fontSize: 10,
    fontWeight: "600",
    color: "#64748B",
    textTransform: "uppercase",
  },
  salaryItemVal: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F172A",
    marginTop: 4,
  },
  salaryTotalDivider: {
    height: 1,
    backgroundColor: "#E2E8F0",
    marginVertical: 8,
  },
  salaryTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  salaryTotalLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0F172A",
  },
  salaryTotalVal: {
    fontSize: 16,
    fontWeight: "800",
    color: THEME.colors.primary,
  },

  // Admin Header Card
  redCard: {
    backgroundColor: THEME.colors.primary,
    borderRadius: 18,
    padding: 18,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  redCardSub: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
    marginBottom: 4,
  },
  redCardTitle: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  redCardValue: {
    color: "#fff",
    fontSize: 34,
    fontWeight: "800",
    marginVertical: 4,
  },
  redCardFoot: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12,
  },
  revenueBox: {
    backgroundColor: "rgba(255,255,255,0.15)",
    padding: 12,
    borderRadius: 12,
    alignItems: "flex-end",
  },
  revenueBoxLabel: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "600",
  },
  revenueBoxVal: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
    marginTop: 2,
  },
  pendingPayLabel: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
    marginTop: 4,
  },

  // Action Buttons
  actionScroll: {
    marginBottom: 16,
    marginHorizontal: -16,
  },
  actionRowContainer: {
    paddingHorizontal: 16,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
  },
  actionBtn: {
    backgroundColor: THEME.colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 24,
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  actionBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  actionBtnSecondary: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  actionBtnSecondaryText: { color: "#1E293B", fontSize: 13, fontWeight: "700" },

  // Grid
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 16,
  },
  gridItem: {
    backgroundColor: "#fff",
    width: "48%",
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#eee",
  },
  gridIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  gridLabel: {
    fontSize: 12,
    color: "#666",
    fontWeight: "500",
  },
  gridValue: {
    fontSize: 20,
    fontWeight: "800",
    color: "#111",
    marginTop: 4,
  },
  gridValueSub: {
    fontSize: 12,
    fontWeight: "500",
    color: "#888",
  },

  // Sections
  section: {
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#eee",
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111",
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: "600",
    color: THEME.colors.primary,
  },

  // Status Chips
  statusChipsContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  statusChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: "center",
    backgroundColor: "#FAF9F6",
  },
  statusChipNum: { fontSize: 18, fontWeight: "800" },
  statusChipLabel: {
    fontSize: 10,
    color: "#555",
    marginTop: 2,
    fontWeight: "600",
  },

  // Activity feed
  activityItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f4f4f4",
    gap: 12,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(200,16,46,0.08)",
    justifyContent: "center",
    alignItems: "center",
  },
  activityInfo: { flex: 1 },
  activityTitle: { fontSize: 13, color: "#222", fontWeight: "600" },
  activityTime: { fontSize: 11, color: "#888", marginTop: 2 },
  emptyText: {
    fontSize: 13,
    color: "#999",
    textAlign: "center",
    paddingVertical: 16,
  },

  // Employee Welcome
  empWelcomeCard: {
    backgroundColor: "#1C1C1E",
    borderRadius: 18,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  empWelcomeGreet: { color: "#999", fontSize: 12, fontWeight: "600" },
  empWelcomeName: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
    marginTop: 2,
  },
  empBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  empBadgeText: {
    backgroundColor: THEME.colors.primary,
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  empBadgeId: { color: "#bbb", fontSize: 11, fontWeight: "500" },
  empAvatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: THEME.colors.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  empAvatarText: { color: "#fff", fontSize: 22, fontWeight: "bold" },

  // Attendance Widget
  attWidget: { gap: 10 },
  attHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  attWidgetTitle: { fontSize: 15, fontWeight: "700", color: "#111" },
  attWidgetDate: { fontSize: 12, color: "#666", marginTop: 2 },
  attStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  attBadgePresent: { backgroundColor: "rgba(46,204,113,0.15)" },
  attBadgePending: { backgroundColor: "rgba(230,126,34,0.15)" },
  attStatusText: { fontSize: 11, fontWeight: "700" },
  attStatusTextPresent: { color: "#2ECC71" },
  attStatusTextPending: { color: "#E67E22" },
  siteTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#f5f5f5",
    padding: 6,
    borderRadius: 6,
  },
  siteTagText: { fontSize: 12, color: "#444", fontWeight: "500" },
  attActionsRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  attBtn: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  attBtnCheckin: { backgroundColor: THEME.colors.primary },
  attBtnCheckout: { backgroundColor: "#333" },
  attBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  attDetailsBtn: {
    paddingHorizontal: 14,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#ddd",
  },
  attDetailsBtnText: { fontSize: 12, color: "#444", fontWeight: "600" },

  // Employee Project Card
  countPill: {
    backgroundColor: THEME.colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  countPillText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  empProjectCard: {
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  empProjTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  empProjTitle: { fontSize: 15, fontWeight: "700", color: "#111" },
  empProjClient: { fontSize: 12, color: "#666", marginTop: 2 },
  roleTag: {
    backgroundColor: "#EBF5FB",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleTagText: { color: "#2980B9", fontSize: 10, fontWeight: "700" },
  locRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 },
  locText: { fontSize: 12, color: "#666" },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  progressBarBg: {
    flex: 1,
    height: 6,
    backgroundColor: "#E0E0E0",
    borderRadius: 3,
    overflow: "hidden",
  },
  progressBarFill: {
    height: 6,
    backgroundColor: THEME.colors.primary,
    borderRadius: 3,
  },
  progressVal: { fontSize: 11, fontWeight: "700", color: "#333", minWidth: 32 },

  // Employee Task Card
  empTaskCard: {
    backgroundColor: "#FAFAFA",
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  empTaskHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  empTaskTitle: { fontSize: 14, fontWeight: "700", color: "#222" },
  empTaskProj: { fontSize: 11, color: "#666", marginTop: 2 },
  priorityBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  priorityHigh: { backgroundColor: "rgba(231,76,60,0.15)" },
  priorityMedium: { backgroundColor: "rgba(241,196,15,0.2)" },
  priorityText: { fontSize: 10, fontWeight: "700", color: "#333" },
  empTaskFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#f0f0f0",
    paddingTop: 6,
  },
  taskStatusText: { fontSize: 12, color: "#555" },
  updateTaskBtn: {
    backgroundColor: THEME.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
  },
  updateTaskBtnText: { color: "#fff", fontSize: 11, fontWeight: "700" },

  // Empty state
  emptyCard: { alignItems: "center", paddingVertical: 24, gap: 4 },
  emptyCardTitle: { fontSize: 14, fontWeight: "700", color: "#444" },
  emptyCardSub: { fontSize: 12, color: "#888", textAlign: "center" },

  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 16, fontWeight: "700", color: "#111" },
  modalBody: { gap: 10 },
  modalTaskName: {
    fontSize: 15,
    fontWeight: "700",
    color: THEME.colors.primary,
  },
  modalTaskProject: { fontSize: 12, color: "#666", marginBottom: 6 },
  inputLabel: { fontSize: 12, fontWeight: "600", color: "#444", marginTop: 4 },
  textInput: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    padding: 10,
    fontSize: 14,
    backgroundColor: "#fafafa",
  },
  modalStatusRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  modalStatusChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#f8f8f8",
  },
  modalStatusChipActive: {
    backgroundColor: THEME.colors.primary,
    borderColor: THEME.colors.primary,
  },
  modalStatusChipText: { fontSize: 12, color: "#444", fontWeight: "500" },
  modalStatusChipTextActive: { color: "#fff", fontWeight: "700" },
  modalSubmitBtn: {
    backgroundColor: THEME.colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 10,
  },
  modalSubmitBtnText: { color: "#fff", fontSize: 14, fontWeight: "700" },

  // Superadmin / Admin attachments
  adminAttachmentsBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginVertical: 4,
  },
  adminAttachmentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  adminAttachmentsTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.primary,
  },
  attachedDocBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginVertical: 6,
    padding: 10,
    backgroundColor: THEME.colors.primary,
    borderRadius: 8,
  },
  attachedDocBtnText: {
    fontSize: 13,
    color: "#fff",
    fontWeight: "700",
  },
  attachmentItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#EDF2F7",
  },
  attachmentThumbSmall: {
    width: 32,
    height: 32,
    borderRadius: 4,
    backgroundColor: "#eee",
  },
  attachmentItemName: {
    flex: 1,
    fontSize: 11,
    color: "#334155",
    fontWeight: "500",
  },
  viewFileBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: "#F1F5F9",
  },
  viewFileBtnText: {
    fontSize: 10,
    color: THEME.colors.primary,
    fontWeight: "700",
  },

  // Upload Images / Camera Proof Box
  uploadSectionBox: {
    marginTop: 6,
    backgroundColor: "#FAFAFA",
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  uploadBtnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  uploadProofBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    backgroundColor: THEME.colors.primary,
    borderRadius: 8,
  },
  uploadProofBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  previewStripContainer: {
    marginTop: 10,
  },
  previewCountText: {
    fontSize: 11,
    color: "#4B5563",
    fontWeight: "600",
    marginBottom: 6,
  },
  previewScroll: {
    flexDirection: "row",
  },
  previewThumbWrap: {
    position: "relative",
    marginRight: 10,
  },
  previewThumbImg: {
    width: 68,
    height: 68,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  removeThumbBadge: {
    position: "absolute",
    top: -6,
    right: -6,
    backgroundColor: "#fff",
    borderRadius: 10,
  },

  // Full Screen Preview Modal
  previewFullOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    justifyContent: "center",
    alignItems: "center",
  },
  previewFullCloseBtn: {
    position: "absolute",
    top: 50,
    right: 20,
    zIndex: 99,
    padding: 8,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 20,
  },
  previewFullImage: {
    width: "95%",
    height: "80%",
  },
});
