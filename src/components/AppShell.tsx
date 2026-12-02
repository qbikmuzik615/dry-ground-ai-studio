import React, { useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck,
  CheckSquare,
  ClipboardList,
  Cloud,
  Compass,
  FileSignature,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ActiveView } from '../types/app';
import type { UserRole } from '../utils/recoveryLogic';
import {
  getNotificationPermissionState as getNotificationPermission,
  sendServerOrDeviceTestPush,
  subscribeCurrentDeviceToPush,
} from '../lib/notifications';
import { BrandMark, PWAInstallButton } from './PWAControls';

interface NavItem {
  id: ActiveView;
  label: string;
  icon: React.ReactNode;
}

const RESIDENT_NAV: NavItem[] = [
  { id: 'home', label: 'Today', icon: <Home className="w-4 h-4" /> },
  { id: 'meetings', label: 'Meetings & Map', icon: <MapPin className="w-4 h-4" /> },
  { id: 'checkin', label: 'Weekly Check-In', icon: <CalendarCheck className="w-4 h-4" /> },
  { id: 'companion', label: 'AI Companion', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'workspace', label: 'Google Workspace', icon: <Cloud className="w-4 h-4" /> },
  { id: 'milestones', label: '12-Step & Chips', icon: <Award className="w-4 h-4" /> },
  { id: 'resources', label: '10-Step Guide', icon: <Compass className="w-4 h-4" /> },
  { id: 'intake', label: 'Intake & Signing', icon: <FileSignature className="w-4 h-4" /> },
  { id: 'community', label: 'Community & Rides', icon: <MessageCircle className="w-4 h-4" /> },
  { id: 'chores', label: 'Responsibilities', icon: <CheckSquare className="w-4 h-4" /> },
  { id: 'house', label: 'My House & Rules', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'rent', label: 'Rent & Payments', icon: <Wallet className="w-4 h-4" /> },
  { id: 'support', label: 'Support & Grievance', icon: <LifeBuoy className="w-4 h-4" /> },
  { id: 'settings', label: 'Display & Privacy', icon: <Settings className="w-4 h-4" /> },
];

const STAFF_NAV_ALL: Array<NavItem & { roles: UserRole[] }> = [
  {
    id: 'staff-overview',
    label: 'House Overview',
    icon: <LayoutDashboard className="w-4 h-4" />,
    roles: ['admin', 'manager', 'finance'],
  },
  {
    id: 'workspace',
    label: 'Google Workspace',
    icon: <Cloud className="w-4 h-4" />,
    roles: ['admin', 'manager', 'finance'],
  },
  {
    id: 'staff-curfew-ua',
    label: 'Curfew & 12-Panel UA',
    icon: <ShieldCheck className="w-4 h-4" />,
    roles: ['admin', 'manager'],
  },
  {
    id: 'staff-roster',
    label: 'Residents & Chores',
    icon: <Users className="w-4 h-4" />,
    roles: ['admin', 'manager', 'finance'],
  },
  {
    id: 'intake',
    label: 'Intake & Documents',
    icon: <FileSignature className="w-4 h-4" />,
    roles: ['admin', 'manager'],
  },
  {
    id: 'meetings',
    label: 'Meetings & Queue',
    icon: <MapPin className="w-4 h-4" />,
    roles: ['admin', 'manager'],
  },
  {
    id: 'support',
    label: 'Requests & Grievances',
    icon: <ShieldAlert className="w-4 h-4" />,
    roles: ['admin', 'manager'],
  },
  {
    id: 'rent',
    label: 'Rent Ledger',
    icon: <Wallet className="w-4 h-4" />,
    roles: ['admin', 'manager', 'finance'],
  },
  {
    id: 'community',
    label: 'Community & Notices',
    icon: <MessageCircle className="w-4 h-4" />,
    roles: ['admin', 'manager'],
  },
  {
    id: 'house',
    label: 'Homes & Handbook',
    icon: <Building2 className="w-4 h-4" />,
    roles: ['admin', 'manager'],
  },
  {
    id: 'staff-reports',
    label: 'Reports',
    icon: <ClipboardList className="w-4 h-4" />,
    roles: ['admin', 'manager', 'finance'],
  },
  {
    id: 'staff-audit',
    label: 'Audit Log',
    icon: <ScrollText className="w-4 h-4" />,
    roles: ['admin'],
  },
  {
    id: 'settings',
    label: 'Display Settings',
    icon: <Settings className="w-4 h-4" />,
    roles: ['admin', 'manager', 'finance'],
  },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    house,
    authMode,
    activeView,
    setActiveView,
    colorMode,
    setColorMode,
    notifications,
    markNotificationsRead,
    enterDemoRole,
    logout,
    toasts,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermission());

  if (!user) return null;

  const isResident = user.role === 'resident';
  const navItems: NavItem[] = isResident
    ? RESIDENT_NAV
    : STAFF_NAV_ALL.filter((n) => n.roles.includes(user.role));

  const currentNavLabel =
    navItems.find((n) => n.id === activeView)?.label || 'Dry Ground Recovery';
  const unreadCount = notifications.filter((n) => !n.read).length;

  const mobileTabs: Array<NavItem & { shortLabel?: string }> = isResident
    ? [
        { ...(RESIDENT_NAV.find((n) => n.id === 'home') || RESIDENT_NAV[0]), shortLabel: 'Today' },
        { ...(RESIDENT_NAV.find((n) => n.id === 'meetings') || RESIDENT_NAV[1]), shortLabel: 'Meetings' },
        { ...(RESIDENT_NAV.find((n) => n.id === 'companion') || RESIDENT_NAV[3]), shortLabel: 'Coach' },
        { ...(RESIDENT_NAV.find((n) => n.id === 'resources') || RESIDENT_NAV[6]), shortLabel: 'Guide' },
      ]
    : [
        { ...(navItems.find((n) => n.id === 'staff-overview') || navItems[0]), shortLabel: 'Overview' },
        { ...(navItems.find((n) => n.id === 'staff-roster') || navItems[1]), shortLabel: 'Roster' },
        { ...(navItems.find((n) => n.id === 'meetings') || navItems[2]), shortLabel: 'Meetings' },
        { ...(navItems.find((n) => n.id === 'rent') || navItems[3]), shortLabel: 'Ledger' },
      ].filter(Boolean);

  const navigate = (view: ActiveView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const roleBadgeLabel =
    user.role === 'admin'
      ? 'Administrator'
      : user.role === 'manager'
      ? 'House Manager'
      : user.role === 'finance'
      ? 'Finance'
      : 'Resident';

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-[272px] shrink-0 bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] border-r border-black/10 sticky top-0 h-screen overflow-y-auto">
        <div className="p-5 pb-4">
          <BrandMark light />
          <div className="mt-4 pt-3 border-t border-white/10 text-[11px] uppercase tracking-[0.16em] font-semibold text-[var(--text-sidebar-muted)]">
            {isResident ? 'Resident Portal' : `${roleBadgeLabel} Space`}
          </div>
        </div>

        <nav className="flex-1 px-3 space-y-0.5" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition text-left ${
                  active
                    ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)] font-semibold shadow-sm'
                    : 'text-[var(--text-sidebar)]/85 hover:bg-[var(--bg-sidebar-hover)] hover:text-white'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 space-y-3 border-t border-white/10 mt-3">
          <div className="rounded-xl bg-white/8 p-3.5">
            <div className="font-serif-display text-sm font-semibold text-[#f3f7f2]">
              One day at a time.
            </div>
            <div className="text-xs text-[var(--text-sidebar-muted)] mt-0.5">
              {house ? `${house.name} · ${house.cityStateZip}` : 'Nashville, TN'}
            </div>
          </div>

          {authMode === 'demo' && (
            <div className="space-y-1.5">
              <label
                htmlFor="sidebar-role-switch"
                className="block text-[10px] uppercase tracking-[0.14em] text-[var(--text-sidebar-muted)] font-semibold"
              >
                Preview Role
              </label>
              <select
                id="sidebar-role-switch"
                value={user.role}
                onChange={(e) => enterDemoRole(e.target.value as UserRole)}
                className="w-full rounded-lg bg-white/10 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              >
                <option value="resident" className="text-slate-900">
                  Resident (Jordan Hale)
                </option>
                <option value="manager" className="text-slate-900">
                  House Manager (Creekside)
                </option>
                <option value="admin" className="text-slate-900">
                  Administrator (All 3 Homes)
                </option>
                <option value="finance" className="text-slate-900">
                  Finance Ledger
                </option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-medium text-[var(--text-sidebar)] hover:bg-white/10 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[var(--bg-canvas)]/92 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden">
              <BrandMark compact />
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>{isResident ? 'Resident Portal' : `${roleBadgeLabel} Space`}</span>
              <span>›</span>
              <span className="font-semibold text-[var(--text-primary)]">{currentNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>

            <button
              type="button"
              onClick={() => setColorMode(colorMode === 'dark' ? 'light' : 'dark')}
              aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-10 h-10 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center hover:bg-[var(--bg-subtle)] transition"
            >
              {colorMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  if (!notifOpen && unreadCount > 0) void markNotificationsRead();
                }}
                aria-label="Notifications"
                className="w-10 h-10 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center hover:bg-[var(--bg-subtle)] transition relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[var(--accent-warm)]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] surface-card shadow-xl p-4 z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
                    <span className="text-sm font-semibold">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      aria-label="Close notifications"
                      className="p-1 rounded-md hover:bg-[var(--bg-subtle)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Phone / Device Notification Quick Control */}
                  <div className="mt-2.5 p-2.5 rounded-xl bg-[var(--bg-subtle)]/70 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-primary)]">Phone Alerts</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {notifPermission === 'granted'
                          ? 'Active for rides, rent & meetings'
                          : notifPermission === 'denied'
                          ? 'Blocked in browser settings'
                          : 'Enable push alerts on this device'}
                      </div>
                    </div>
                    {notifPermission !== 'granted' && notifPermission !== 'unsupported' ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await subscribeCurrentDeviceToPush();
                          setNotifPermission(getNotificationPermission());
                          if (res.ok) {
                            await sendServerOrDeviceTestPush();
                          }
                        }}
                        className="btn-primary px-2.5 py-1.5 text-[11px] shrink-0"
                      >
                        Enable Push
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('settings');
                        }}
                        className="btn-secondary px-2.5 py-1.5 text-[11px] shrink-0"
                      >
                        Manage
                      </button>
                    )}
                  </div>

                  <div className="mt-2 max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                        You’re all caught up.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            const cat = (n.category || '').toLowerCase();
                            const targetView: ActiveView =
                              cat === 'rent'
                                ? 'rent'
                                : cat === 'meetings' || cat === 'attendance'
                                ? 'meetings'
                                : cat === 'rides' || cat === 'community' || cat === 'notice'
                                ? 'community'
                                : cat === 'intake' || cat === 'documents'
                                ? 'intake'
                                : cat === 'support' || cat === 'grievance'
                                ? 'support'
                                : user.role === 'resident'
                                ? 'home'
                                : 'staff-overview';
                            navigate(targetView);
                          }}
                          className="w-full text-left py-2.5 hover:bg-[var(--bg-subtle)]/40 px-1 rounded-lg transition"
                        >
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            {n.title}
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                            {n.body}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('settings')}
              aria-label="Account and display settings"
              className="h-10 px-1.5 md:pl-1.5 md:pr-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-2 hover:bg-[var(--bg-subtle)] transition"
            >
              <span className="w-7 h-7 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold text-xs flex items-center justify-center">
                {user.displayName.charAt(0).toUpperCase()}
              </span>
              <span className="hidden md:inline text-xs font-semibold max-w-[120px] truncate">
                {user.displayName.split(' ')[0]}
              </span>
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile 5-Tab Bottom Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-1 py-1.5 grid grid-cols-5"
      >
        {mobileTabs.map((tab) => {
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[48px] rounded-xl text-[11px] font-medium transition ${
                active ? 'text-[var(--accent-primary)] font-semibold' : 'text-[var(--text-muted)]'
              }`}
            >
              {tab.icon}
              <span className="truncate max-w-full px-1">
                {tab.shortLabel || tab.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[48px] rounded-xl text-[11px] font-medium text-[var(--text-muted)]"
        >
          <Menu className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile Full Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/45 flex justify-end">
          <div className="w-80 max-w-[86vw] bg-[var(--bg-sidebar)] text-[var(--text-sidebar)] h-full flex flex-col p-5 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <BrandMark compact light />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-1 flex-1">
              {navItems.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium min-h-[44px] text-left ${
                      active
                        ? 'bg-[var(--bg-sidebar-active)] text-[var(--text-sidebar-active)] font-semibold'
                        : 'text-[var(--text-sidebar)] hover:bg-white/10'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {authMode === 'demo' && (
              <div className="mt-4 pt-4 border-t border-white/10 space-y-2">
                <label
                  htmlFor="mobile-role-switch"
                  className="block text-[10px] uppercase tracking-[0.14em] text-[var(--text-sidebar-muted)]"
                >
                  Switch Role Workspace
                </label>
                <select
                  id="mobile-role-switch"
                  value={user.role}
                  onChange={(e) => {
                    setMobileMenuOpen(false);
                    void enterDemoRole(e.target.value as UserRole);
                  }}
                  className="w-full rounded-lg bg-white/10 border border-white/15 px-3 py-2 text-xs text-white"
                >
                  <option value="resident" className="text-slate-900">
                    Resident
                  </option>
                  <option value="manager" className="text-slate-900">
                    House Manager
                  </option>
                  <option value="admin" className="text-slate-900">
                    Administrator
                  </option>
                  <option value="finance" className="text-slate-900">
                    Finance
                  </option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={logout}
              className="mt-4 w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 py-2.5 text-sm font-medium hover:bg-white/10"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 space-y-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium shadow-lg border ${
              t.tone === 'error'
                ? 'bg-red-900 text-white border-red-700'
                : t.tone === 'success'
                ? 'bg-[#193d35] text-white border-[#2e6357]'
                : 'bg-[var(--bg-sidebar)] text-white border-white/15'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};
