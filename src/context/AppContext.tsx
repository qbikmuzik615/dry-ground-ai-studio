import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
} from '../lib/firebase';
import { apiFetch, configureApiAuth } from '../lib/api';
import type {
  ActiveView,
  ColorMode,
  HomeViewStyle,
  HouseInfo,
  NotificationItem,
  ThemeFamily,
  UserProfile,
} from '../types/app';
import type { UserRole } from '../utils/recoveryLogic';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface AppContextValue {
  firebaseUser: FirebaseUser | null;
  demoRole: UserRole | null;
  authMode: 'firebase' | 'demo' | null;
  loadingAuth: boolean;
  user: UserProfile | null;
  house: HouseInfo | null;
  houses: HouseInfo[];
  notifications: NotificationItem[];
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;
  themeFamily: ThemeFamily;
  colorMode: ColorMode;
  fontScale: number;
  homeViewStyle: HomeViewStyle;
  setThemeFamily: (family: ThemeFamily) => void;
  setColorMode: (mode: ColorMode) => void;
  setFontScale: (scale: number) => void;
  setHomeViewStyle: (style: HomeViewStyle) => void;
  workspaceAccessToken: string | null;
  hasWorkspaceAccess: boolean;
  connectWorkspace: (forceConsent?: boolean) => Promise<void>;
  clearWorkspaceSession: () => void;
  signInWithGoogle: () => Promise<void>;
  enterDemoRole: (role: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  showToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  toasts: ToastMessage[];
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [demoRole, setDemoRole] = useState<UserRole | null>(null);
  const [authMode, setAuthMode] = useState<'firebase' | 'demo' | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [house, setHouse] = useState<HouseInfo | null>(null);
  const [houses, setHouses] = useState<HouseInfo[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [workspaceAccessToken, setWorkspaceAccessTokenState] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );

  const [themeFamily, setThemeFamilyState] = useState<ThemeFamily>('haven');
  const [colorMode, setColorModeState] = useState<ColorMode>('light');
  const [fontScale, setFontScaleState] = useState<number>(100);
  const [homeViewStyle, setHomeViewStyleState] = useState<HomeViewStyle>(() => {
    try {
      const saved = window.localStorage.getItem('dryground_home_view_style_v1') as HomeViewStyle | null;
      if (saved && ['haven', 'focused', 'wellness', 'aurora'].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'haven';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeq = useRef(1);

  const showToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const setHomeViewStyle = useCallback((style: HomeViewStyle) => {
    setHomeViewStyleState(style);
    try {
      window.localStorage.setItem('dryground_home_view_style_v1', style);
    } catch {
      // ignore
    }
  }, []);

  // Apply theme family, light/dark class, and font scale to document root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove(
      'theme-haven',
      'theme-clearview',
      'theme-wellness',
      'theme-aurora',
      'theme-waypoint',
      'theme-solace'
    );
    root.classList.add(`theme-${themeFamily}`);
    if (colorMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.fontSize = `${fontScale}%`;
  }, [themeFamily, colorMode, fontScale]);

  // Navigate when user clicks a background Web Push notification
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'DRYGROUND_PUSH_NAVIGATE') {
        const cat = String(event.data.category || '').toLowerCase();
        if (cat === 'rent') setActiveView('rent');
        else if (cat === 'meetings' || cat === 'attendance') setActiveView('meetings');
        else if (cat === 'rides' || cat === 'community' || cat === 'notice') setActiveView('community');
        else if (cat === 'intake' || cat === 'documents') setActiveView('intake');
        else if (cat === 'support' || cat === 'grievance') setActiveView('support');
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, []);

  const loadSessionData = useCallback(async (roleHint?: UserRole) => {
    const data = await apiFetch<{
      user: UserProfile;
      house: HouseInfo | null;
      houses: HouseInfo[];
      authMode: 'firebase' | 'demo';
    }>('/api/me');
    setUser(data.user);
    setHouse(data.house);
    setHouses(data.houses);
    setAuthMode(data.authMode);
    if (data.user.themeFamily) setThemeFamilyState(data.user.themeFamily);
    if (data.user.colorMode) setColorModeState(data.user.colorMode);
    if (data.user.fontScale) setFontScaleState(data.user.fontScale);

    const effectiveRole = roleHint || data.user.role;
    setActiveView((prev) => {
      if (effectiveRole === 'resident') {
        return prev.startsWith('staff-') ? 'home' : prev;
      }
      return prev === 'home' ? 'staff-overview' : prev;
    });

    try {
      const notifData = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(notifData.notifications || []);
    } catch {
      // ignore non-critical notification load error
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadSessionData();
  }, [loadSessionData]);

  const refreshNotifications = useCallback(async () => {
    try {
      const notifData = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(notifData.notifications || []);
    } catch {
      // ignore
    }
  }, []);

  const markNotificationsRead = useCallback(async () => {
    try {
      await apiFetch('/api/notifications/mark-read', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // ignore
    }
  }, []);

  const clearWorkspaceSession = useCallback(() => {
    clearWorkspaceAccessToken();
    setWorkspaceAccessTokenState(null);
  }, []);

  const enterDemoRole = useCallback(
    async (role: UserRole) => {
      setLoadingAuth(true);
      try {
        if (auth.currentUser) {
          await signOut(auth).catch(() => {});
        }
        clearWorkspaceAccessToken();
        setWorkspaceAccessTokenState(null);
        setFirebaseUser(null);
        setDemoRole(role);
        configureApiAuth(null, role);
        await loadSessionData(role);
        setActiveView(role === 'resident' ? 'home' : 'staff-overview');
        showToast(`Switched to ${role.charAt(0).toUpperCase() + role.slice(1)} workspace`, 'info');
      } catch (err: any) {
        showToast(err?.message || 'Unable to load workspace.', 'error');
      } finally {
        setLoadingAuth(false);
      }
    },
    [loadSessionData, showToast]
  );

  // Firebase Auth listener + ?autostart=1 support for seamless verification & onboarding
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const roleParam = (params.get('role') as UserRole | null) || 'resident';

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        setDemoRole(null);
        configureApiAuth(() => fbUser.getIdToken(), null);
        try {
          await loadSessionData();
        } catch (err) {
          console.error('Failed loading Firebase session profile:', err);
        } finally {
          setLoadingAuth(false);
        }
      } else {
        clearWorkspaceAccessToken();
        setWorkspaceAccessTokenState(null);
        if (autostart) {
          await enterDemoRole(roleParam);
        } else {
          setLoadingAuth(false);
        }
      }
    });

    return () => unsubscribe();
  }, [enterDemoRole, loadSessionData]);

  const connectWorkspace = useCallback(
    async (forceConsent = false) => {
      try {
        const { credential, accessToken } = await connectGoogleWorkspace(forceConsent);
        setFirebaseUser(credential.user);
        setDemoRole(null);
        setWorkspaceAccessTokenState(accessToken);
        configureApiAuth(() => credential.user.getIdToken(), null);
        await loadSessionData();
        showToast(
          accessToken
            ? 'Connected to Google Workspace & Firebase.'
            : 'Signed in with Google. Reconnect to grant Workspace permissions.',
          'success'
        );
      } catch (err: any) {
        if (err?.code !== 'auth/popup-closed-by-user') {
          showToast(err?.message || 'Google Workspace sign-in could not complete.', 'error');
        }
      }
    },
    [loadSessionData, showToast]
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      setLoadingAuth(true);
      const { credential, accessToken } = await connectGoogleWorkspace(false);
      setFirebaseUser(credential.user);
      setDemoRole(null);
      setWorkspaceAccessTokenState(accessToken);
      configureApiAuth(() => credential.user.getIdToken(), null);
      await loadSessionData();
      showToast('Signed in with Google.', 'success');
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        showToast(err?.message || 'Google Sign-In could not complete.', 'error');
      }
    } finally {
      setLoadingAuth(false);
    }
  }, [loadSessionData, showToast]);

  const logout = useCallback(async () => {
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // ignore
    }
    clearWorkspaceAccessToken();
    setWorkspaceAccessTokenState(null);
    configureApiAuth(null, null);
    setFirebaseUser(null);
    setDemoRole(null);
    setAuthMode(null);
    setUser(null);
    setNotifications([]);
    setActiveView('home');
  }, []);

  const persistDisplaySetting = useCallback(
    async (patch: Partial<{ themeFamily: ThemeFamily; colorMode: ColorMode; fontScale: number }>) => {
      if (!user) return;
      try {
        await apiFetch('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
      } catch {
        // local state already updated cleanly
      }
    },
    [user]
  );

  const setThemeFamily = useCallback(
    (family: ThemeFamily) => {
      setThemeFamilyState(family);
      void persistDisplaySetting({ themeFamily: family });
    },
    [persistDisplaySetting]
  );

  const setColorMode = useCallback(
    (mode: ColorMode) => {
      setColorModeState(mode);
      void persistDisplaySetting({ colorMode: mode });
    },
    [persistDisplaySetting]
  );

  const setFontScale = useCallback(
    (scale: number) => {
      setFontScaleState(scale);
      void persistDisplaySetting({ fontScale: scale });
    },
    [persistDisplaySetting]
  );

  return (
    <AppContext.Provider
      value={{
        firebaseUser,
        demoRole,
        authMode,
        loadingAuth,
        user,
        house,
        houses,
        notifications,
        activeView,
        setActiveView,
        themeFamily,
        colorMode,
        fontScale,
        homeViewStyle,
        setThemeFamily,
        setColorMode,
        setFontScale,
        setHomeViewStyle,
        workspaceAccessToken,
        hasWorkspaceAccess: Boolean(workspaceAccessToken),
        connectWorkspace,
        clearWorkspaceSession,
        signInWithGoogle,
        enterDemoRole,
        logout,
        refreshProfile,
        refreshNotifications,
        markNotificationsRead,
        showToast,
        toasts,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
