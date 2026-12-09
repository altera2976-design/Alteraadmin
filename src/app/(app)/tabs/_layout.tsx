import { Ionicons } from "@expo/vector-icons";
import { Tabs, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Image, Platform, Text, TouchableOpacity, View } from "react-native";
import { io } from "socket.io-client";
import { THEME } from "../../../constants/theme";

import { API_URL } from "../../../constants/config";
import { useAuth } from "../../../context/AuthContext";
import { projectApi } from "../../../services/projectApi";

const SOCKET_URL = API_URL.replace(/\/api\/?$/, "");

function DrawerMenuButton() {
  const navigation = useNavigation<any>();
  return (
    <TouchableOpacity
      onPress={() => {
        try {
          if (navigation?.openDrawer) {
            navigation.openDrawer();
          } else if (navigation?.getParent) {
            navigation.getParent()?.openDrawer?.();
          }
        } catch {
          // safe fallback
        }
      }}
      style={{ marginLeft: 16 }}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    >
      <Ionicons name="menu-outline" size={28} color="#111" />
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  const { user } = useAuth();
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    try {
      const res = await projectApi.getMyNotifications();
      setUnreadCount(typeof res?.unreadCount === "number" ? res.unreadCount : 0);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    refreshUnread();
    let socket: ReturnType<typeof io> | null = null;
    try {
      socket = io(SOCKET_URL, { transports: ["websocket", "polling"], autoConnect: true });
      socket.on("notification:new", () => {
        refreshUnread();
      });
    } catch {
      // non-blocking
    }
    return () => {
      if (socket) socket.disconnect();
    };
  }, [refreshUnread]);

  const userRole = (user as any)?.role;
  const isAdmin =
    userRole === "ADMIN" ||
    userRole === "SUPER_ADMIN" ||
    userRole?.toUpperCase() === "ADMIN" ||
    userRole?.toUpperCase() === "SUPER_ADMIN" ||
    user?.email?.toLowerCase() === "alterakitcheninteriorr@gmail.com";

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: "#fff",
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: THEME.colors.border,
        },
        headerTitleStyle: {
          fontSize: 16,
          fontWeight: "700",
          color: "#111",
        },
        headerLeft: () => <DrawerMenuButton />,
        headerRight: () => (
          <TouchableOpacity
            onPress={() => router.push("/(app)/notifications" as any)}
            style={{ marginRight: 16 }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons
              name="notifications-outline"
              size={24}
              color={THEME.colors.primary}
            />
            {unreadCount > 0 && (
              <View
                style={{
                  position: "absolute",
                  top: -4,
                  right: -6,
                  minWidth: 16,
                  height: 16,
                  borderRadius: 8,
                  paddingHorizontal: 3,
                  backgroundColor: THEME.colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#fff", fontSize: 9, fontWeight: "700" }}>
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        ),
        tabBarActiveTintColor: THEME.colors.primary,
        tabBarInactiveTintColor: THEME.colors.textSecondary,
        tabBarStyle: {
          backgroundColor: "#fff",
          borderTopWidth: 1,
          borderTopColor: THEME.colors.border,
          height: Platform.OS === "ios" ? 88 : 68,
          paddingBottom: Platform.OS === "ios" ? 28 : 12,
          paddingTop: 12,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "500",
          marginTop: 4,
        },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: "Dashboard",
          headerTitleAlign: "center",
          headerTitle: () => (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Image
                source={require("../../../../assets/images/logo-transparent.png")}
                style={{ width: 140, height: 40 }}
                resizeMode="contain"
              />
            </View>
          ),
          href:
            isAdmin || (user?.employeeAppPermissions?.dashboard ?? true)
              ? undefined
              : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="home-outline"
              size={size || 24}
              color={typeof color === "string" ? color : THEME.colors.primary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="crm"
        options={{
          title: "CRM",
          headerTitle: "CRM",
          href:
            isAdmin || user?.employeeAppPermissions?.crm === true
              ? undefined
              : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="people-outline"
              size={size || 24}
              color={typeof color === "string" ? color : THEME.colors.primary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="projects"
        options={{
          title: "Projects",
          headerTitle: "Projects",
          href:
            isAdmin || (user?.employeeAppPermissions?.projects ?? true)
              ? undefined
              : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="briefcase-outline"
              size={size || 24}
              color={typeof color === "string" ? color : THEME.colors.primary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="bike"
        options={{
          title: "Bike",
          headerTitle: "Bike Tracking",
          href:
            isAdmin || user?.employeeAppPermissions?.bikeTracking === true
              ? undefined
              : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="bicycle-outline"
              size={size || 24}
              color={typeof color === "string" ? color : THEME.colors.primary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: "Reports",
          headerTitle: "Reports",
          href:
            isAdmin || user?.employeeAppPermissions?.reports === true
              ? undefined
              : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="pie-chart-outline"
              size={size || 24}
              color={typeof color === "string" ? color : THEME.colors.primary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            e.preventDefault();
            try {
              (navigation as any)?.getParent?.()?.openDrawer?.() ??
                (navigation as any)?.openDrawer?.();
            } catch {
              // safe fallback
            }
          },
        })}
        options={{
          title: "More",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="ellipsis-horizontal-outline"
              size={size || 24}
              color={typeof color === "string" ? color : THEME.colors.primary}
            />
          ),
        }}
      />
      {/* Hide the original profile screen from the tabs, it's accessible via drawer */}
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
          title: "Profile",
        }}
      />
      <Tabs.Screen
        name="modules"
        options={{
          href: null,
          title: "Modules",
        }}
      />
    </Tabs>
  );
}
