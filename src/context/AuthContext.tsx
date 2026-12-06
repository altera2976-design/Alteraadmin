import * as SecureStore from "expo-secure-store";
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import { AppState, AppStateStatus } from "react-native";
import { STORAGE_KEYS } from "../constants/config";
import { setOnSessionExpired } from "../services/api";
import { authService, User, EmployeeAppPermissions } from "../services/authService";
import { getSocket } from "../services/socket";

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  googleLogin: (idToken: string) => Promise<void>;
  register: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  setSession: (token: string, user: User) => Promise<void>;
  updateProfile: (data: {
    name?: string;
    phone?: string;
    email?: string;
    department?: string;
    designation?: string;
  }) => Promise<User>;
  refreshPermissions: () => Promise<EmployeeAppPermissions | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeUser(u: User | null): User | null {
  if (!u) return null;
  const isSuper =
    u.email?.toLowerCase() === "alterakitcheninteriorr@gmail.com" ||
    (u as any).role === "SUPER_ADMIN" ||
    u.employeeId === "EMP001" ||
    (u as any).isSuperAdmin === true;
  if (isSuper) {
    return {
      ...u,
      originalRole: (u as any).originalRole || (u as any).role || "SUPER_ADMIN",
      isSuperAdmin: true,
      role: "ADMIN",
    };
  }
  return u;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setLoading] = useState(true);

  const refreshPermissions = useCallback(async (): Promise<EmployeeAppPermissions | null> => {
    try {
      const res = await authService.getMyAppPermissions();
      if (res?.success && res.permissions) {
        setUser((prevUser) => {
          if (!prevUser) return null;
          const updatedUser: User = {
            ...prevUser,
            employeeAppPermissions: res.permissions,
            accessStatus: (res.accessStatus as User['accessStatus']) || prevUser.accessStatus,
            status: (res.status as User['status']) || prevUser.status,
          };
          SecureStore.setItemAsync(
            STORAGE_KEYS.USER,
            JSON.stringify(updatedUser)
          ).catch(() => {});
          return updatedUser;
        });
        return res.permissions;
      }
    } catch (err: any) {
      console.warn("⚠️ Failed to refresh employee app permissions:", err?.message || err);
      if (err?.response?.status === 401) {
        // Only clear React state if api interceptor exhausted refresh and cleared SecureStore
        const remainingToken = await SecureStore.getItemAsync(STORAGE_KEYS.TOKEN).catch(() => null);
        if (!remainingToken) {
          console.warn("⚠️ [SECURITY] Session expired. Logging out.");
          setToken(null);
          setUser(null);
        } else if (remainingToken !== token) {
          setToken(remainingToken);
        }
      }
    }
    return null;
  }, [token]);

  // Keep AuthContext state synchronized if api interceptor clears an unrecoverable expired session
  useEffect(() => {
    setOnSessionExpired(() => {
      setToken(null);
      setUser(null);
    });
    return () => setOnSessionExpired(null);
  }, []);

  // Securely restore session from SecureStore on app launch
  useEffect(() => {
    const restore = async () => {
      try {
        const [storedToken, storedUser] = await Promise.all([
          SecureStore.getItemAsync(STORAGE_KEYS.TOKEN),
          SecureStore.getItemAsync(STORAGE_KEYS.USER),
        ]);
        if (storedToken && storedUser) {
          const parsed = JSON.parse(storedUser);
          if (parsed && typeof parsed === 'object') {
            setToken(storedToken);
            setUser(normalizeUser(parsed));
          } else {
            throw new Error("Invalid stored user structure");
          }
        }
      } catch (err) {
        console.warn("⚠️ [SECURITY] Clearing corrupted auth session:", err);
        await SecureStore.deleteItemAsync(STORAGE_KEYS.TOKEN).catch(() => {});
        await SecureStore.deleteItemAsync(STORAGE_KEYS.USER).catch(() => {});
        setToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    restore();
  }, []);

  // Auto-refresh permissions when app returns to foreground and listen for live socket events
  useEffect(() => {
    if (!token) return;
    refreshPermissions();

    const subscription = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
      if (nextAppState === "active") {
        refreshPermissions();
      }
    });

    const socket = getSocket();
    const handlePermissionsUpdated = (data: { employeeId: string; customId: string; employeeAppPermissions: EmployeeAppPermissions }) => {
      setUser((prevUser) => {
        if (!prevUser || (prevUser._id !== data.employeeId && prevUser.employeeId !== data.customId)) {
          return prevUser;
        }
        console.log("⚡ Live Update: App Permissions changed by Admin. Syncing...");
        const updatedUser: User = {
          ...prevUser,
          employeeAppPermissions: data.employeeAppPermissions,
        };
        SecureStore.setItemAsync(
          STORAGE_KEYS.USER,
          JSON.stringify(updatedUser)
        ).catch(() => {});
        return updatedUser;
      });
    };

    socket.on("employee_permissions_updated", handlePermissionsUpdated);

    return () => {
      subscription.remove();
      socket.off("employee_permissions_updated", handlePermissionsUpdated);
    };
  }, [token, refreshPermissions]);

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const response = await authService.login(cleanEmail, password);
    const normalized = normalizeUser(response.user)!;
    await SecureStore.setItemAsync(STORAGE_KEYS.TOKEN, response.token);
    if (response.refreshToken) {
      await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, response.refreshToken);
    }
    await SecureStore.setItemAsync(
      STORAGE_KEYS.USER,
      JSON.stringify(normalized)
    );
    setToken(response.token);
    setUser(normalized);
  };

  const googleLogin = async (idToken: string) => {
    const response = await authService.googleLogin(idToken);
    if (response.token && response.user) {
      const normalized = normalizeUser(response.user)!;
      await SecureStore.setItemAsync(STORAGE_KEYS.TOKEN, response.token);
      if (response.refreshToken) {
        await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, response.refreshToken);
      }
      await SecureStore.setItemAsync(
        STORAGE_KEYS.USER,
        JSON.stringify(normalized)
      );
      setToken(response.token);
      setUser(normalized);
    }
  };

  const register = async (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => {
    const cleanData = { ...data, email: data.email.trim().toLowerCase() };
    const response = await authService.register(cleanData);
    if (response.token && response.user) {
      const normalized = normalizeUser(response.user)!;
      await SecureStore.setItemAsync(STORAGE_KEYS.TOKEN, response.token);
      if (response.refreshToken) {
        await SecureStore.setItemAsync(STORAGE_KEYS.REFRESH_TOKEN, response.refreshToken);
      }
      await SecureStore.setItemAsync(
        STORAGE_KEYS.USER,
        JSON.stringify(normalized)
      );
      setToken(response.token);
      setUser(normalized);
    }
  };

  const updateProfile = async (data: {
    name?: string;
    phone?: string;
    email?: string;
    department?: string;
    designation?: string;
  }) => {
    const updatedUser = await authService.updateProfile(data);
    const normalized = normalizeUser(updatedUser)!;
    await SecureStore.setItemAsync(
      STORAGE_KEYS.USER,
      JSON.stringify(normalized)
    );
    setUser(normalized);
    return normalized;
  };

  const setSession = async (newToken: string, newUser: User) => {
    const normalized = normalizeUser(newUser)!;
    await SecureStore.setItemAsync(STORAGE_KEYS.TOKEN, newToken);
    await SecureStore.setItemAsync(
      STORAGE_KEYS.USER,
      JSON.stringify(normalized)
    );
    setToken(newToken);
    setUser(normalized);
  };

  const logout = async () => {
    try {
      const rt = await SecureStore.getItemAsync(STORAGE_KEYS.REFRESH_TOKEN).catch(() => null);
      if (rt) {
        authService.logoutSession(rt).catch(() => {});
      }
      await SecureStore.deleteItemAsync(STORAGE_KEYS.TOKEN);
      await SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
      await SecureStore.deleteItemAsync(STORAGE_KEYS.USER);
    } catch (err) {
      console.error("Error clearing SecureStore on logout:", err);
    } finally {
      setToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token,
        isLoading,
        login,
        googleLogin,
        register,
        logout,
        setSession,
        updateProfile,
        refreshPermissions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

