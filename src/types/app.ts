import type { UserRole } from '../utils/recoveryLogic';

export type ThemeFamily = 'haven' | 'clearview' | 'wellness' | 'aurora' | 'waypoint' | 'solace';
export type ColorMode = 'light' | 'dark';
export type HomeViewStyle = 'haven' | 'focused' | 'wellness' | 'aurora';

export type ActiveView =
  | 'home'
  | 'meetings'
  | 'companion'
  | 'resources'
  | 'checkin'
  | 'milestones'
  | 'intake'
  | 'community'
  | 'chores'
  | 'house'
  | 'rent'
  | 'support'
  | 'workspace'
  | 'staff-overview'
  | 'staff-curfew-ua'
  | 'staff-roster'
  | 'staff-reports'
  | 'staff-audit'
  | 'settings';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: UserRole;
  houseId: number | null;
  phone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  moveInDate: string | null;
  cleanDate: string | null;
  showRecoveryCounter: boolean;
  directoryOptIn: boolean;
  aiCompanionOptIn: boolean;
  sponsorName: string;
  sponsorPhone: string;
  homeGroup: string;
  employmentStatus: string;
  bedLabel: string;
  status: string;
  themeFamily: ThemeFamily;
  colorMode: ColorMode;
  fontScale: number;
}

export interface HouseInfo {
  id: number;
  slug: string;
  name: string;
  address: string;
  cityStateZip: string;
  lat: number;
  lng: number;
  weeklyRentCents: number;
  managerName: string;
  managerPhone: string;
  quietHoursSummary: string;
  houseMeetingSchedule: string;
  bedCapacity: number;
  venmoHandle: string;
}

export interface NotificationItem {
  id: number;
  title: string;
  body: string;
  category: string;
  read: boolean;
  createdAt: string;
}
