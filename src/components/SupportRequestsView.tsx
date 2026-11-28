import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  LifeBuoy,
  Lock,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { getCurfewForTenure } from '../utils/recoveryLogic';
import { formatUsPhone, isValidUsPhone } from '../utils/validation';

interface RequestItem {
  id: number;
  userId: number;
  houseId: number | null;
  residentName: string;
  kind: 'maintenance' | 'overnight_pass' | 'support' | 'feedback' | 'grievance';
  confidential: boolean;
  subject: string;
  details: string;
  metadataJson: Record<string, string> | null;
  status: string;
  staffResponse: string;
  createdAt: string;
}

const KIND_LABELS: Record<RequestItem['kind'], string> = {
  maintenance: 'Maintenance / Repair',
  overnight_pass: 'Overnight Pass Request',
  support: 'Recovery / Housing Support',
  feedback: 'Suggestion / Feedback',
  grievance: 'Confidential Grievance (Admin Only)',
};

export const SupportRequestsView: React.FC = () => {
  const { user, showToast } = useApp();
  const isStaff = user?.role === 'admin' || user?.role === 'manager';
  const curfew = getCurfewForTenure(user?.moveInDate);

  const [items, setItems] = useState<RequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [kind, setKind] = useState<RequestItem['kind']>('maintenance');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [passDestination, setPassDestination] = useState('');
  const [passContactName, setPassContactName] = useState('');
  const [passContactPhone, setPassContactPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [responseDrafts, setResponseDrafts] = useState<Record<number, string>>({});

  const loadRequests = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ requests: RequestItem[] }>('/api/requests');
      setItems(res.requests || []);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load requests.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRequests();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const metadata: Record<string, string> = {};
      if (kind === 'overnight_pass') {
        if (passContactPhone.trim() && !isValidUsPhone(passContactPhone)) {
          showToast('Please enter a valid 10-digit emergency phone number for your overnight pass.', 'error');
          setSubmitting(false);
          return;
        }
        if (passDestination.trim()) metadata.destination = passDestination.trim();
        if (passContactName.trim()) metadata.emergencyContact = passContactName.trim();
        if (passContactPhone.trim()) metadata.emergencyPhone = formatUsPhone(passContactPhone);
      }
      await apiFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          subject,
          details,
          metadata: Object.keys(metadata).length ? metadata : undefined,
        }),
      });
      setSubject('');
      setDetails('');
      setPassDestination('');
      setPassContactName('');
      setPassContactPhone('');
      showToast(
        kind === 'grievance'
          ? 'Confidential grievance routed directly to Central Administration.'
          : 'Request submitted.',
        'success'
      );
      await loadRequests();
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStaffUpdate = async (
    id: number,
    status: 'in_review' | 'approved' | 'resolved' | 'declined'
  ) => {
    try {
      await apiFetch(`/api/requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          staffResponse: responseDrafts[id] || undefined,
        }),
      });
      showToast(`Request #${id} updated to ${status.replace('_', ' ')}.`, 'success');
      await loadRequests();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update request.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow-label">Support, Passes & Protected Grievance Channel</div>
        <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
          {isStaff ? 'Requests & Grievance Triage.' : 'Support, Passes & Grievances.'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
          {user?.role === 'manager'
            ? 'Review maintenance, support, feedback, and overnight pass requests for your assigned residence. Confidential grievances bypass House Managers and route directly to Central Administration.'
            : user?.role === 'admin'
            ? 'Manage all house requests across Creekside, Whitaker, and Benzing, plus protected Confidential Grievances.'
            : 'Submit maintenance requests, overnight passes, feedback, or file a confidential grievance directly with Central Administration.'}
        </p>
      </div>

      {/* TN-ARR External Grievance Banner */}
      <div className="surface-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--tint-lavender)]">
        <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <Lock className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[var(--text-primary)]">Confidentiality Guarantee:</strong>{' '}
            Grievances filed here are hidden from House Managers and visible only to Central
            Administrators. You may also file an independent external grievance with TN-ARR at any
            time.
          </div>
        </div>
        <a
          href="https://www.tnarr.org/file-a-grievance"
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
        >
          <span>TN-ARR Grievance Portal</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Resident Submit Form (Strictly walled off from Staff Triage Queue) */}
        {!isStaff && (
        <form onSubmit={handleSubmit} className="lg:col-span-5 surface-card p-6 space-y-4">
          <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
            <LifeBuoy className="w-5 h-5 text-[var(--accent-primary)]" />
            <span>Submit a Request</span>
          </h2>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Category</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as RequestItem['kind'])}
              className="input-field"
            >
              {(Object.keys(KIND_LABELS) as Array<RequestItem['kind']>).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          {kind === 'overnight_pass' && (
            <div className="rounded-xl bg-[var(--tint-amber)] p-3.5 text-xs text-[var(--text-secondary)] space-y-2.5">
              <div className="font-semibold text-[var(--text-primary)]">
                Overnight Pass Policy · Your status:{' '}
                {curfew.overnightPassEligible ? 'Eligible (30+ days)' : 'First 30 days (restricted)'}
              </div>
              <p>
                Submit at least 24 hours in advance (by Thursday for weekend passes). Drug/alcohol
                testing is required upon return.
              </p>
              <input
                type="text"
                value={passDestination}
                onChange={(e) => setPassDestination(e.target.value)}
                placeholder="Destination city & address"
                className="input-field"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={passContactName}
                  onChange={(e) => setPassContactName(e.target.value)}
                  placeholder="Emergency contact name"
                  className="input-field"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  value={passContactPhone}
                  onChange={(e) => setPassContactPhone(formatUsPhone(e.target.value))}
                  placeholder="(615) 555-0144"
                  className="input-field font-mono-num"
                />
              </div>
            </div>
          )}

          {kind === 'grievance' && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3.5 text-xs flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <span>
                This grievance is marked <strong>Confidential</strong> and will be hidden from House
                Managers. Only Central Administration can view and respond.
              </span>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-semibold">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Short summary..."
              className="input-field"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold">Details</label>
            <textarea
              rows={4}
              required
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide clear dates, details, or location..."
              className="input-field resize-y"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Submitting...' : 'Submit'}</span>
          </button>
        </form>
        )}

        {/* Queue / Submissions */}
        <div className={`${isStaff ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-3`}>
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif-display text-xl font-semibold">
              {isStaff ? 'Active Triage Queue' : 'Your Requests & Status'}
            </h2>
            <span className="text-xs text-[var(--text-muted)] font-mono-num">
              {items.length} visible
            </span>
          </div>

          {loading ? (
            <div className="surface-card p-6 text-sm text-[var(--text-muted)]">Loading...</div>
          ) : items.length === 0 ? (
            <div className="surface-card p-6 text-sm text-[var(--text-muted)]">
              No requests in this queue right now.
            </div>
          ) : (
            items.map((req) => (
              <div
                key={req.id}
                className={`surface-card p-5 space-y-3 ${
                  req.confidential ? 'ring-1 ring-red-500/35 bg-red-500/[0.03]' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-warm)] flex items-center gap-1.5">
                      {req.confidential && <AlertTriangle className="w-3.5 h-3.5 text-red-600" />}
                      <span>{KIND_LABELS[req.kind]}</span>
                    </div>
                    <h3 className="font-semibold text-base mt-0.5">{req.subject}</h3>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {req.residentName} · {new Date(req.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                    {req.status.replace('_', ' ')}
                  </span>
                </div>

                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{req.details}</p>

                {req.metadataJson && (
                  <div className="text-xs text-[var(--text-muted)] bg-[var(--bg-subtle)] rounded-lg p-2.5 space-y-0.5">
                    {Object.entries(req.metadataJson).map(([k, v]) => (
                      <div key={k}>
                        <strong className="capitalize">{k}:</strong> {v}
                      </div>
                    ))}
                  </div>
                )}

                {req.staffResponse && (
                  <div className="rounded-lg bg-[var(--tint-sage)] p-3 text-xs">
                    <div className="font-semibold text-[var(--accent-primary)]">Staff Response</div>
                    <div className="mt-0.5 text-[var(--text-primary)]">{req.staffResponse}</div>
                  </div>
                )}

                {isStaff && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                    <input
                      type="text"
                      value={responseDrafts[req.id] || ''}
                      onChange={(e) =>
                        setResponseDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Write a staff response note..."
                      className="input-field text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleStaffUpdate(req.id, 'approved')}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffUpdate(req.id, 'in_review')}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Mark In Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffUpdate(req.id, 'resolved')}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStaffUpdate(req.id, 'declined')}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
