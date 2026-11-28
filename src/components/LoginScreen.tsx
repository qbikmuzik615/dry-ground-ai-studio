import React from 'react';
import {
  ArrowRight,
  Building2,
  MapPin,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark, PWAInstallButton } from './PWAControls';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { UserRole } from '../utils/recoveryLogic';

const PREVIEW_ROLES: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  {
    role: 'resident',
    title: 'Resident Portal',
    subtitle: 'Jordan Hale · Creekside House (meetings, check-ins, AI coach, rent)',
    icon: <UserCheck className="w-4 h-4" />,
  },
  {
    role: 'manager',
    title: 'House Manager',
    subtitle: 'Marcus Vance · Creekside-scoped roster, meeting verification & chores',
    icon: <Building2 className="w-4 h-4" />,
  },
  {
    role: 'admin',
    title: 'Administrator',
    subtitle: 'Jon Boucher · All 3 Nashville homes, grievances, publishing & audit log',
    icon: <ShieldCheck className="w-4 h-4" />,
  },
  {
    role: 'finance',
    title: 'Finance Ledger',
    subtitle: 'Charley Moore · Rent invoices & external Venmo reconciliation',
    icon: <Wallet className="w-4 h-4" />,
  },
];

export const LoginScreen: React.FC = () => {
  const { signInWithGoogle, enterDemoRole, loadingAuth } = useApp();

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[var(--bg-canvas)]">
      {/* Left editorial Haven panel */}
      <div className="lg:col-span-6 xl:col-span-7 bg-[#16362e] text-[#f3f6f2] p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 w-96 h-96 rounded-full opacity-20"
          style={{
            background:
              'radial-gradient(circle, rgba(217,232,203,0.75) 0%, rgba(22,54,46,0) 70%)',
          }}
        />
        <div className="flex items-center justify-between gap-4 relative z-10">
          <BrandMark light />
          <span className="text-xs font-medium text-[#b5cdc3]">Greater Nashville, TN</span>
        </div>

        <div className="my-12 lg:my-0 max-w-xl relative z-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#d6a36e]">
            Structured Sober Living · Creekside · Whitaker · Benzing
          </p>
          <h1 className="mt-4 font-serif-display text-3xl sm:text-5xl font-semibold leading-[1.08] tracking-tight text-[#f7f9f5]">
            A calm home base for standing on dry ground.
          </h1>
          <blockquote className="mt-5 rounded-2xl bg-white/8 border border-white/12 p-4 text-sm sm:text-base text-[#dcebe3] italic leading-relaxed">
            “By God’s grace and through the healing power of recovery, we have risen above the
            flood of addiction and now stand firmly on Dry Ground.”
          </blockquote>
          <p className="mt-4 text-sm sm:text-base text-[#c7dad2] leading-relaxed">
            Built for Dry Ground Recovery Housing LLC — uniting card-by-card intake & e-signatures,
            live AA/NA/CA meeting maps & routing, Nashville reentry guides, Sunday house check-ins,
            private AI voice & text support, and house operations.
          </p>

          <div className="mt-8 grid sm:grid-cols-3 gap-4 pt-6 border-t border-white/15 text-sm">
            <div>
              <div className="font-semibold text-[#f7f9f5]">Creekside</div>
              <div className="text-xs text-[#a8c2b7] mt-0.5">3913 Creekside Dr, 37211</div>
            </div>
            <div>
              <div className="font-semibold text-[#f7f9f5]">Whitaker</div>
              <div className="text-xs text-[#a8c2b7] mt-0.5">5169 Whitaker Dr, 37211</div>
            </div>
            <div>
              <div className="font-semibold text-[#f7f9f5]">Benzing</div>
              <div className="text-xs text-[#a8c2b7] mt-0.5">83 Benzing Rd, Antioch</div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#9cb8ad] relative z-10">
          <div className="flex flex-wrap items-center gap-3">
            <a href="tel:+16157073969" className="underline hover:text-white font-medium">
              (615) 707-3969
            </a>
            <span>·</span>
            <a href="mailto:info@drygroundrecovery.com" className="underline hover:text-white">
              info@drygroundrecovery.com
            </a>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="https://www.drygroundrecovery.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white"
            >
              drygroundrecovery.com
            </a>
            <span>·</span>
            <a
              href="https://www.facebook.com/search/top?q=Dry%20Ground%20Recovery%20Nashville"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-white"
            >
              Facebook Community
            </a>
          </div>
        </div>
      </div>

      {/* Right auth & workspace selector */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow-label">Welcome Home</p>
              <h2 className="mt-1 font-serif-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)]">
                Sign in to Dry Ground
              </h2>
            </div>
            <PWAInstallButton variant="compact" />
          </div>

          <div className="surface-card p-6 space-y-4">
            <GoogleSignInButton
              fullWidth
              disabled={loadingAuth}
              onClick={signInWithGoogle}
              label="Sign in with Google"
            />
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Residents and staff sign in securely with Google to unlock real-time Firestore cloud
              sync and Google Workspace tools (Drive, Sheets, Calendar, Docs, Tasks, Chat, and
              Classroom).
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-warm)]" />
              <span>Interactive Role Workspaces</span>
            </div>
            <div className="grid gap-2.5">
              {PREVIEW_ROLES.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  disabled={loadingAuth}
                  onClick={() => enterDemoRole(item.role)}
                  className="surface-card w-full p-3.5 text-left hover:border-[var(--accent-primary)] transition flex items-center justify-between gap-3 group min-h-[56px]"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0 mt-0.5">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)] group-hover:translate-x-0.5 transition shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] pt-2">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>Need immediate crisis support? Call or text 988 anytime (24/7).</span>
          </div>
        </div>
      </div>
    </div>
  );
};
