import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSignature,
  FileText,
  Loader2,
  Phone,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RESIDENT_HANDBOOK_V1_1_SECTIONS } from '../data/handbookContent';
import { apiFetch, downloadSignedPacket } from '../lib/api';
import {
  formatInitials,
  formatUsPhone,
  isValidInitials,
  isValidUsPhone,
  toTelHref,
} from '../utils/validation';

interface DocumentItem {
  id: number;
  slug: string;
  title: string;
  version: string;
  category: string;
  summary: string;
  contentMarkdown: string;
  status: string;
  requiresSignature: boolean;
  signerCount: number;
  myAcknowledgement: {
    id: number;
    typedName: string;
    signedAt: string;
    sha256Hash: string;
    includeIdInPacket: boolean;
  } | null;
  signers: Array<{
    id: number;
    userId: number;
    signerName: string;
    signedAt: string;
    sha256Hash: string;
  }>;
}

interface UploadItem {
  id: number;
  kind: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

interface IntakeItem {
  id: number;
  userId: number;
  preferredHouseId: number | null;
  preferredHouseName: string;
  fullName: string;
  phone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  employmentStatus: string;
  hasValidPhotoId: boolean;
  rulesSigned: boolean;
  drugScreenVerified: boolean;
  status: string;
  reviewNotes: string;
  createdAt: string;
}

function deriveInitialsFromName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return formatInitials(parts[0].slice(0, 2));
  return formatInitials(parts.map((p) => p[0]).join(''));
}

export const IntakeDocumentsView: React.FC = () => {
  const { user, houses, showToast } = useApp();
  const isStaff = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  // Staff tabs vs Resident tabs (strict RBAC separation)
  const [staffTab, setStaffTab] = useState<'intake-queue' | 'documents-admin'>('intake-queue');
  const [residentTab, setResidentTab] = useState<'wizard' | 'records'>('wizard');

  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [intakes, setIntakes] = useState<IntakeItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Resident Card-by-Card Wizard state:
  // 0 = Contact & Emergency Intake, 1 = Photo ID Upload, 2..(2+N-1) = Handbook Sections, 2+N = Final Signature
  const handbookSections = RESIDENT_HANDBOOK_V1_1_SECTIONS;
  const totalWizardSteps = 2 + handbookSections.length + 1;
  const finalStepIndex = totalWizardSteps - 1;
  const [wizardStep, setWizardStep] = useState(0);

  // Active published doc for signing
  const [activeDocId, setActiveDocId] = useState<number | null>(null);
  const [typedName, setTypedName] = useState(user?.displayName || '');
  const [defaultInitials, setDefaultInitials] = useState(() =>
    deriveInitialsFromName(user?.displayName || '')
  );
  const [sectionInitials, setSectionInitials] = useState<Record<string, string>>({});
  const [consentChecked, setConsentChecked] = useState(false);
  const [includeIdInPacket, setIncludeIdInPacket] = useState(false);
  const [signing, setSigning] = useState(false);
  const [sigMode, setSigMode] = useState<'draw' | 'type'>('draw');
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  // Intake Form State (with forced phone formatting)
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(formatUsPhone(user?.phone || ''));
  const [emergencyContactName, setEmergencyContactName] = useState(user?.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    formatUsPhone(user?.emergencyContactPhone || '')
  );
  const [employmentStatus, setEmploymentStatus] = useState(
    user?.employmentStatus || 'Seeking employment within 7 business days'
  );
  const [preferredHouseId, setPreferredHouseId] = useState<number>(user?.houseId || houses[0]?.id || 1);
  const [hasValidPhotoId, setHasValidPhotoId] = useState(true);
  const [submittingIntake, setSubmittingIntake] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Staff Draft Document state
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocVersion, setNewDocVersion] = useState('v1.2');
  const [newDocSummary, setNewDocSummary] = useState('');
  const [newDocMarkdown, setNewDocMarkdown] = useState('');
  const [creatingDoc, setCreatingDoc] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [docsRes, upRes, intakeRes] = await Promise.all([
        apiFetch<{ documents: DocumentItem[] }>('/api/documents'),
        apiFetch<{ uploads: UploadItem[] }>('/api/uploads'),
        apiFetch<{ intakes: IntakeItem[] }>('/api/intake'),
      ]);
      setDocs(docsRes.documents || []);
      setUploads(upRes.uploads || []);
      setIntakes(intakeRes.intakes || []);
      if (!activeDocId && docsRes.documents?.length) {
        const published = docsRes.documents.find((d) => d.status === 'published');
        if (published) setActiveDocId(published.id);
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to load intake and documents.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const activeDoc =
    docs.find((d) => d.id === activeDocId) ||
    docs.find((d) => d.status === 'published') ||
    null;
  const photoIdUploads = uploads.filter((u) => u.kind === 'photo_id');

  // Canvas drawing handlers
  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.strokeStyle = '#16362e';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
    setHasDrawnStroke(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  };

  const completedSectionCount = handbookSections.filter((sec) =>
    isValidInitials(sectionInitials[sec.number] || '')
  ).length;
  const allSectionsInitialed = completedSectionCount === handbookSections.length;

  const handleSaveIntakeStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidUsPhone(phone)) {
      showToast('Enter a valid 10-digit mobile phone number, e.g. (615) 555-0199.', 'error');
      return;
    }
    if (!isValidUsPhone(emergencyContactPhone)) {
      showToast('Enter a valid 10-digit emergency contact phone number.', 'error');
      return;
    }
    setSubmittingIntake(true);
    try {
      await apiFetch('/api/intake', {
        method: 'POST',
        body: JSON.stringify({
          preferredHouseId,
          fullName: fullName.trim(),
          phone: formatUsPhone(phone),
          emergencyContactName: emergencyContactName.trim(),
          emergencyContactPhone: formatUsPhone(emergencyContactPhone),
          employmentStatus: employmentStatus.trim(),
          hasValidPhotoId,
          idUploadId: photoIdUploads[0]?.id ?? null,
        }),
      });
      showToast('Step 1 saved! Moving to Photo ID upload.', 'success');
      if (!defaultInitials) {
        setDefaultInitials(deriveInitialsFromName(fullName));
      }
      if (!typedName) {
        setTypedName(fullName.trim());
      }
      await loadAll();
      setWizardStep(1);
    } catch (err: any) {
      showToast(err?.message || 'Unable to save intake details.', 'error');
    } finally {
      setSubmittingIntake(false);
    }
  };

  const handlePhotoIdUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast('File must be 8 MB or smaller (PDF, PNG, or JPG).', 'error');
      return;
    }
    setUploadingFile(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await apiFetch('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'photo_id',
          fileName: file.name,
          mimeType: file.type || 'image/png',
          dataBase64,
        }),
      });
      showToast('Private Photo ID uploaded securely.', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Unable to upload file.', 'error');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;
    if (!allSectionsInitialed) {
      const firstMissingIdx = handbookSections.findIndex(
        (sec) => !isValidInitials(sectionInitials[sec.number] || '')
      );
      showToast(
        `Please initial all ${handbookSections.length} handbook sections before final signature.`,
        'error'
      );
      if (firstMissingIdx >= 0) {
        setWizardStep(2 + firstMissingIdx);
      }
      return;
    }
    if (sigMode === 'draw' && !hasDrawnStroke) {
      showToast('Please draw your signature in the pad (or switch to Type Signature) before submitting.', 'error');
      return;
    }
    if (!consentChecked || typedName.trim().length < 2) {
      showToast('Please type your full legal name and check the agreement box.', 'error');
      return;
    }

    let dataUrl = '';
    if (sigMode === 'type') {
      const offscreen = document.createElement('canvas');
      offscreen.width = 640;
      offscreen.height = 180;
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 640, 180);
        ctx.fillStyle = '#16362e';
        ctx.font = 'italic 48px Georgia, "Times New Roman", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(typedName.trim(), 320, 92);
      }
      dataUrl = offscreen.toDataURL('image/png');
    } else {
      dataUrl = canvasRef.current?.toDataURL('image/png') || '';
    }
    const formattedInitialsMap: Record<string, string> = {};
    for (const sec of handbookSections) {
      formattedInitialsMap[`SEC ${sec.number.padStart(2, '0')} — ${sec.title}`] = formatInitials(
        sectionInitials[sec.number] || ''
      );
    }

    setSigning(true);
    try {
      await apiFetch(`/api/documents/${activeDoc.id}/ack`, {
        method: 'POST',
        body: JSON.stringify({
          typedName: typedName.trim(),
          signatureDataUrl: dataUrl,
          consentChecked: true,
          includeIdInPacket: includeIdInPacket && photoIdUploads.length > 0,
          sectionInitials: formattedInitialsMap,
        }),
      });
      showToast('Handbook initialed, signed & sealed with SHA-256 certificate!', 'success');
      clearCanvas();
      setConsentChecked(false);
      await loadAll();
      setResidentTab('records');
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit signature.', 'error');
    } finally {
      setSigning(false);
    }
  };

  const handleReviewIntake = async (
    intakeId: number,
    status: 'under_review' | 'approved' | 'needs_followup',
    drugScreenVerified?: boolean
  ) => {
    try {
      await apiFetch(`/api/intake/${intakeId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status, drugScreenVerified }),
      });
      showToast(`Intake updated to ${status.replace('_', ' ')}.`, 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update intake status.', 'error');
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingDoc(true);
    try {
      await apiFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          title: newDocTitle,
          version: newDocVersion,
          category: 'policy',
          summary: newDocSummary,
          contentMarkdown: newDocMarkdown,
          requiresSignature: true,
        }),
      });
      showToast('Draft document created. An Administrator can now publish it.', 'success');
      setNewDocTitle('');
      setNewDocSummary('');
      setNewDocMarkdown('');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Unable to create document draft.', 'error');
    } finally {
      setCreatingDoc(false);
    }
  };

  const handlePublishDoc = async (docId: number) => {
    try {
      await apiFetch(`/api/documents/${docId}/publish`, { method: 'POST' });
      showToast('Document published as the active version.', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Unable to publish document.', 'error');
    }
  };

  const handleDownloadPdf = async (docId: number, userId?: number) => {
    try {
      await downloadSignedPacket(docId, userId);
      showToast('Signed PDF packet downloaded.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Unable to download signed PDF packet.', 'error');
    }
  };

  // =========================================================================
  // STAFF / ADMIN PORTAL VIEW (STRICTLY WALLED OFF FROM RESIDENT WIZARD)
  // =========================================================================
  if (isStaff) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="eyebrow-label">Staff Onboarding Operations · Restricted</div>
            <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
              Intake Queue & Document Center.
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
              Review resident move-in applications, verify drug screens, publish versioned
              handbooks, and download initialed & e-signed PDF packets.
            </p>
          </div>

          <div className="flex gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setStaffTab('intake-queue')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                staffTab === 'intake-queue'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Intake Review Queue ({intakes.length})
            </button>
            <button
              type="button"
              onClick={() => setStaffTab('documents-admin')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                staffTab === 'documents-admin'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Documents & Signed Packets
            </button>
          </div>
        </div>

        {loading ? (
          <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
            Loading staff intake records and documents...
          </div>
        ) : staffTab === 'intake-queue' ? (
          <div className="space-y-3">
            {intakes.length === 0 ? (
              <div className="surface-card p-6 text-sm text-[var(--text-muted)]">
                No resident intake submissions on file yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {intakes.map((item) => (
                  <div key={item.id} className="surface-card p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-base">{item.fullName}</div>
                        <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-2 mt-0.5">
                          <span>{item.preferredHouseName}</span>
                          <span>·</span>
                          <a
                            href={toTelHref(item.phone)}
                            className="inline-flex items-center gap-1 text-[var(--accent-primary)] font-semibold hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{formatUsPhone(item.phone) || item.phone}</span>
                          </a>
                        </div>
                      </div>
                      <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-[var(--tint-sage)] text-[var(--accent-primary)] shrink-0">
                        {item.status.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="text-xs text-[var(--text-secondary)] space-y-1.5 bg-[var(--bg-canvas)]/70 rounded-xl p-3">
                      <div>
                        <strong>Employment:</strong> {item.employmentStatus}
                      </div>
                      <div>
                        <strong>Emergency Contact:</strong> {item.emergencyContactName} ·{' '}
                        <a
                          href={toTelHref(item.emergencyContactPhone)}
                          className="text-[var(--accent-primary)] hover:underline font-medium"
                        >
                          {formatUsPhone(item.emergencyContactPhone) || item.emergencyContactPhone}
                        </a>
                      </div>
                      <div className="flex flex-wrap gap-3 pt-1">
                        <span>
                          Photo ID: <strong>{item.hasValidPhotoId ? 'Yes' : 'Pending'}</strong>
                        </span>
                        <span>
                          Handbook: <strong>{item.rulesSigned ? 'Signed' : 'Unsigned'}</strong>
                        </span>
                        <span>
                          Drug Screen:{' '}
                          <strong>{item.drugScreenVerified ? 'Verified' : 'Pending'}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => handleReviewIntake(item.id, 'approved', true)}
                        className="btn-primary px-3 py-2 text-xs"
                      >
                        Approve & Verify Screen
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewIntake(item.id, 'under_review')}
                        className="btn-secondary px-3 py-2 text-xs"
                      >
                        Under Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewIntake(item.id, 'needs_followup')}
                        className="btn-secondary px-3 py-2 text-xs"
                      >
                        Needs Follow-Up
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleCreateDraft} className="lg:col-span-5 surface-card p-6 space-y-4">
              <h2 className="font-serif-display text-xl font-semibold flex items-center gap-2">
                <Plus className="w-5 h-5 text-[var(--accent-primary)]" />
                New Policy / Handbook Draft
              </h2>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Document Title</label>
                <input
                  type="text"
                  required
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Dry Ground Resident Handbook"
                  className="input-field"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Version Label</label>
                <input
                  type="text"
                  required
                  value={newDocVersion}
                  onChange={(e) => setNewDocVersion(e.target.value)}
                  placeholder="v1.2"
                  className="input-field"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Summary</label>
                <input
                  type="text"
                  required
                  value={newDocSummary}
                  onChange={(e) => setNewDocSummary(e.target.value)}
                  placeholder="Brief summary of changes..."
                  className="input-field"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Policy Content</label>
                <textarea
                  rows={5}
                  required
                  value={newDocMarkdown}
                  onChange={(e) => setNewDocMarkdown(e.target.value)}
                  placeholder="Enter full document text..."
                  className="input-field resize-y"
                />
              </div>
              <button type="submit" disabled={creatingDoc} className="btn-primary w-full py-2.5 text-sm">
                {creatingDoc ? 'Saving Draft...' : 'Save Draft'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              <h2 className="font-serif-display text-xl font-semibold">
                Version Registry & Verified Signed Packets
              </h2>
              {docs.map((doc) => (
                <div key={doc.id} className="surface-card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[var(--accent-primary)]" />
                        <span>
                          {doc.title} ({doc.version})
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        Status: <strong className="uppercase">{doc.status}</strong> · {doc.signerCount}{' '}
                        signed
                      </div>
                    </div>
                    {doc.status === 'draft' && isAdmin && (
                      <button
                        type="button"
                        onClick={() => handlePublishDoc(doc.id)}
                        className="btn-primary px-3.5 py-2 text-xs"
                      >
                        Publish Active Version
                      </button>
                    )}
                  </div>

                  {doc.signers.length > 0 && (
                    <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                      <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                        Verified Signers (Includes Initials + SHA-256 Certificate)
                      </div>
                      {doc.signers.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[var(--bg-canvas)] rounded-lg px-3 py-2"
                        >
                          <div>
                            <span className="font-semibold">{s.signerName}</span>
                            <span className="text-[var(--text-muted)] ml-2">
                              {new Date(s.signedAt).toLocaleDateString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(doc.id, s.userId)}
                            className="text-[var(--accent-primary)] font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF Packet</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RESIDENT GUIDED CARD-BY-CARD INTAKE & HANDBOOK SIGNING WIZARD
  // =========================================================================
  const progressPercent = Math.round(((wizardStep + 1) / totalWizardSteps) * 100);
  const currentHandbookSection =
    wizardStep >= 2 && wizardStep < finalStepIndex ? handbookSections[wizardStep - 2] : null;
  const currentSectionVal = currentHandbookSection
    ? sectionInitials[currentHandbookSection.number] || ''
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Guided Move-In Wizard · Section Initials & E-Sign</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Intake & Handbook Signing.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Step card-by-card through your contact details, private Photo ID, each Resident Handbook
            section with your initials, and final drawn e-signature to generate your sealed PDF packet.
          </p>
        </div>

        <div className="flex gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setResidentTab('wizard')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              residentTab === 'wizard'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Guided Signing Wizard
          </button>
          <button
            type="button"
            onClick={() => setResidentTab('records')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              residentTab === 'records'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            My Signed Packets ({activeDoc?.myAcknowledgement ? 'Signed' : 'Pending'})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
          Loading your intake wizard...
        </div>
      ) : residentTab === 'records' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-serif-display text-xl font-semibold">
              Signed Documents & Audit Certificates
            </h2>
            {docs
              .filter((d) => d.status === 'published')
              .map((doc) => (
                <div key={doc.id} className="surface-card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-base">{doc.title}</div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        {doc.version} ·{' '}
                        {doc.myAcknowledgement ? 'Verified & E-Signed' : 'Awaiting completion'}
                      </div>
                    </div>
                    {doc.myAcknowledgement ? (
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(doc.id)}
                        className="btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Signed PDF</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDocId(doc.id);
                          setResidentTab('wizard');
                        }}
                        className="btn-secondary px-3.5 py-2 text-xs"
                      >
                        Start Signing Wizard
                      </button>
                    )}
                  </div>
                  {doc.myAcknowledgement && (
                    <div className="rounded-xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] p-3.5 text-xs space-y-1">
                      <div className="font-semibold text-[var(--accent-primary)] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>
                          Signed by {doc.myAcknowledgement.typedName} on{' '}
                          {new Date(doc.myAcknowledgement.signedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)] break-all">
                        SHA-256: {doc.myAcknowledgement.sha256Hash}
                      </div>
                    </div>
                  )}
                </div>
              ))}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <h2 className="font-serif-display text-xl font-semibold">Your Intake Submissions</h2>
            {intakes.length === 0 ? (
              <div className="surface-card p-5 text-sm text-[var(--text-muted)]">
                No intake submission yet. Complete Step 1 in the Guided Signing Wizard.
              </div>
            ) : (
              intakes.map((item) => (
                <div key={item.id} className="surface-card p-5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{item.fullName}</span>
                    <span className="font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[var(--text-secondary)]">
                    {item.preferredHouseName} · {formatUsPhone(item.phone) || item.phone}
                  </div>
                  <div className="text-[var(--text-muted)]">
                    Emergency: {item.emergencyContactName} ({formatUsPhone(item.emergencyContactPhone) || item.emergencyContactPhone})
                  </div>
                  <div className="text-[var(--text-muted)]">
                    Photo ID: {item.hasValidPhotoId ? 'Yes' : 'Pending'} · Handbook:{' '}
                    {item.rulesSigned ? 'Signed' : 'Pending'} · Intake Screen:{' '}
                    {item.drugScreenVerified ? 'Verified' : 'Pending'}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* GUIDED CARD-BY-CARD WIZARD */
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Progress Header Card */}
          <div className="surface-card p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Card <span className="font-mono-num">{wizardStep + 1}</span> of{' '}
                <span className="font-mono-num">{totalWizardSteps}</span>:{' '}
                <span className="text-[var(--accent-primary)]">
                  {wizardStep === 0
                    ? 'Resident Contact & Emergency Info'
                    : wizardStep === 1
                    ? 'Private Photo ID Upload'
                    : currentHandbookSection
                    ? `Handbook Sec ${currentHandbookSection.number.padStart(2, '0')}: ${currentHandbookSection.title}`
                    : 'Final Signature & SHA-256 Certificate'}
                </span>
              </div>
              <span className="font-mono-num text-xs font-semibold text-[var(--text-muted)]">
                {completedSectionCount}/{handbookSections.length} sections initialed
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-primary)] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Interactive Stepper Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setWizardStep(0)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition ${
                  wizardStep === 0
                    ? 'bg-[var(--accent-primary)] text-white'
                    : intakes.length > 0
                    ? 'bg-[var(--tint-sage)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                1. Info {intakes.length > 0 ? '✓' : ''}
              </button>
              <button
                type="button"
                onClick={() => setWizardStep(1)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition ${
                  wizardStep === 1
                    ? 'bg-[var(--accent-primary)] text-white'
                    : photoIdUploads.length > 0
                    ? 'bg-[var(--tint-sage)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                2. ID {photoIdUploads.length > 0 ? '✓' : ''}
              </button>
              {handbookSections.map((sec, idx) => {
                const stepIdx = 2 + idx;
                const done = isValidInitials(sectionInitials[sec.number] || '');
                return (
                  <button
                    key={sec.number}
                    type="button"
                    onClick={() => setWizardStep(stepIdx)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num font-semibold shrink-0 transition ${
                      wizardStep === stepIdx
                        ? 'bg-[var(--accent-primary)] text-white'
                        : done
                        ? 'bg-[var(--tint-sage)] text-[var(--accent-primary)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    §{sec.number.padStart(2, '0')}
                    {done ? ' ✓' : ''}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setWizardStep(finalStepIndex)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition ${
                  wizardStep === finalStepIndex
                    ? 'bg-[var(--accent-primary)] text-white'
                    : activeDoc?.myAcknowledgement
                    ? 'bg-[var(--tint-sage)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                Sign {activeDoc?.myAcknowledgement ? '✓' : ''}
              </button>
            </div>
          </div>

          {/* CARD 0: CONTACT & EMERGENCY INTAKE */}
          {wizardStep === 0 && (
            <form onSubmit={handleSaveIntakeStep} className="surface-card p-6 sm:p-7 space-y-5">
              <div>
                <div className="eyebrow-label">Step 1 · Move-In Application (No SSN Required)</div>
                <h2 className="font-serif-display text-2xl font-semibold mt-1">
                  Resident Contact & Emergency Information
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Phone numbers automatically format to (XXX) XXX-XXXX. Never enter a Social
                  Security Number in this form.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Full Legal Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Vance"
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Mobile Phone (10-digit US)</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(formatUsPhone(e.target.value))}
                    placeholder="(615) 555-0199"
                    className="input-field font-mono-num"
                  />
                  {phone && !isValidUsPhone(phone) && (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400">
                      Enter all 10 digits: (615) 555-0199
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">Assigned / Preferred Residence</label>
                <select
                  value={preferredHouseId}
                  onChange={(e) => setPreferredHouseId(Number(e.target.value))}
                  className="input-field"
                >
                  {houses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} — {h.address}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Emergency Contact Name</label>
                  <input
                    type="text"
                    required
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    placeholder="Parent, sibling, or sponsor"
                    className="input-field"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-semibold">Emergency Contact Phone</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    required
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(formatUsPhone(e.target.value))}
                    placeholder="(615) 555-0144"
                    className="input-field font-mono-num"
                  />
                  {emergencyContactPhone && !isValidUsPhone(emergencyContactPhone) && (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400">
                      Enter all 10 digits
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">Employment Status / 7-Day Plan</label>
                <input
                  type="text"
                  required
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value)}
                  className="input-field"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasValidPhotoId}
                  onChange={(e) => setHasValidPhotoId(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I currently have a valid government Photo ID (or am actively following Step 1 of
                  the Re-Entry Guide to obtain one).
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                {intakes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setWizardStep(1)}
                    className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <span>Skip (Already Submitted)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submittingIntake}
                  className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2 ml-auto"
                >
                  {submittingIntake ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ClipboardCheck className="w-4 h-4" />
                  )}
                  <span>Save & Continue to Photo ID</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* CARD 1: PRIVATE PHOTO ID UPLOAD */}
          {wizardStep === 1 && (
            <div className="surface-card p-6 sm:p-7 space-y-5">
              <div>
                <div className="eyebrow-label">Step 2 · Private Identity Verification</div>
                <h2 className="font-serif-display text-2xl font-semibold mt-1">
                  Upload Private Photo ID
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Upload a clear photo or PDF of your State ID, Driver License, or Jail/DOC release
                  ID (max 8 MB). Stored privately and only merged into your signed PDF packet if you
                  explicitly opt in on the final card.
                </p>
              </div>

              <div className="rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-6 text-center space-y-3">
                <Upload className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
                <div className="text-sm font-semibold">
                  {photoIdUploads.length > 0
                    ? `ID On File: ${photoIdUploads[0].fileName}`
                    : 'Choose Photo ID (JPG, PNG, or PDF)'}
                </div>
                {photoIdUploads.length > 0 && (
                  <div className="text-xs text-[var(--accent-primary)] font-medium">
                    Uploaded securely ({Math.max(1, Math.round(photoIdUploads[0].sizeBytes / 1024))}{' '}
                    KB) · Encrypted at rest
                  </div>
                )}
                <label className="btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer">
                  {uploadingFile ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>
                    {uploadingFile
                      ? 'Uploading...'
                      : photoIdUploads.length > 0
                      ? 'Replace Photo ID'
                      : 'Select Photo ID File'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    onChange={handlePhotoIdUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Required Intake ID & Reentry Doc Status Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3">
                  <div className="font-semibold text-[var(--text-primary)]">Government Photo ID</div>
                  <div className="text-[11px] text-[var(--accent-primary)] font-semibold mt-0.5">
                    {photoIdUploads.length > 0 ? 'Uploaded & Encrypted' : 'Required at move-in'}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3">
                  <div className="font-semibold text-[var(--text-primary)]">Social Security Card</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Never uploaded here — verified in person for work
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3">
                  <div className="font-semibold text-[var(--text-primary)]">Birth Certificate / DOC</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Use 10-Step Guide Step 1 if replacement is needed
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setWizardStep(0)}
                  className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWizardStep(2)}
                  className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
                >
                  <span>Begin Handbook Sections ({handbookSections.length} Cards)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* CARDS 2..(2+N-1): INDIVIDUAL HANDBOOK SECTION CARDS WITH REQUIRED INITIALS */}
          {currentHandbookSection && (
            <div className="surface-card p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="eyebrow-label">
                    Resident Handbook v1.1 · Section {currentHandbookSection.number.padStart(2, '0')}{' '}
                    of {handbookSections.length}
                  </div>
                  <h2 className="font-serif-display text-2xl font-semibold mt-1">
                    {currentHandbookSection.title}
                  </h2>
                </div>
                {isValidInitials(currentSectionVal) && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] bg-[var(--tint-sage)] px-3 py-1.5 rounded-xl">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Initialed: {currentSectionVal}</span>
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-4 sm:p-5 space-y-2.5 text-sm text-[var(--text-secondary)] leading-relaxed">
                {currentHandbookSection.body.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
                {currentHandbookSection.policyNote && (
                  <p className="text-xs font-medium text-[var(--accent-primary)] bg-[var(--accent-soft)] rounded-lg p-3 mt-2">
                    {currentHandbookSection.policyNote}
                  </p>
                )}
              </div>

              {/* Per-Section Initials Capture */}
              <div className="rounded-xl bg-[var(--tint-sage)]/55 border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`sec-initials-${currentHandbookSection.number}`}
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Type Your Initials to Acknowledge Section{' '}
                    {currentHandbookSection.number.padStart(2, '0')} (2–4 letters)
                  </label>
                  {isValidInitials(defaultInitials) && !currentSectionVal && (
                    <button
                      type="button"
                      onClick={() =>
                        setSectionInitials((prev) => ({
                          ...prev,
                          [currentHandbookSection.number]: defaultInitials,
                        }))
                      }
                      className="text-xs font-semibold text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Use my initials ({defaultInitials})</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <input
                    id={`sec-initials-${currentHandbookSection.number}`}
                    type="text"
                    maxLength={4}
                    value={currentSectionVal}
                    onChange={(e) => {
                      const clean = formatInitials(e.target.value);
                      setSectionInitials((prev) => ({
                        ...prev,
                        [currentHandbookSection.number]: clean,
                      }));
                      if (isValidInitials(clean)) {
                        setDefaultInitials(clean);
                      }
                    }}
                    placeholder="e.g., JV"
                    className="input-field !w-28 shrink-0 text-center font-mono-num text-base font-bold tracking-widest uppercase"
                  />
                  <span className="text-xs text-[var(--text-secondary)]">
                    By entering my initials, I confirm I have read and understand Section{' '}
                    {currentHandbookSection.number.padStart(2, '0')}.
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => Math.max(0, s - 1))}
                  className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Previous Card</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isValidInitials(currentSectionVal)) {
                      showToast(
                        'Please enter your 2–4 letter initials before advancing to the next section.',
                        'error'
                      );
                      return;
                    }
                    setWizardStep((s) => Math.min(finalStepIndex, s + 1));
                  }}
                  className="btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
                >
                  <span>
                    {wizardStep === finalStepIndex - 1
                      ? 'Proceed to Final Signature'
                      : 'Initial & Next Section'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* FINAL CARD: DRAWN E-SIGNATURE + SHA-256 CERTIFICATE */}
          {wizardStep === finalStepIndex && (
            <form onSubmit={handleSignSubmit} className="surface-card p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="eyebrow-label">Final Step · Legally Timestamped E-Signature</div>
                  <h2 className="font-serif-display text-2xl font-semibold mt-1">
                    Sign & Seal Your Resident Handbook
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Pad</span>
                </button>
              </div>

              {/* Section Initials Summary Strip */}
              <div
                className={`rounded-xl p-4 border text-xs space-y-2 ${
                  allSectionsInitialed
                    ? 'bg-[var(--tint-sage)] border-[var(--border-subtle)]'
                    : 'bg-[var(--tint-amber)] border-amber-500/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>
                    Handbook Section Initials Recorded: {completedSectionCount} /{' '}
                    {handbookSections.length}
                  </span>
                  {!allSectionsInitialed && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstMissing = handbookSections.findIndex(
                          (s) => !isValidInitials(sectionInitials[s.number] || '')
                        );
                        if (firstMissing >= 0) setWizardStep(2 + firstMissing);
                      }}
                      className="text-[var(--accent-primary)] underline"
                    >
                      Jump to missing section
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {handbookSections.map((sec) => {
                    const val = sectionInitials[sec.number] || '';
                    const ok = isValidInitials(val);
                    return (
                      <span
                        key={sec.number}
                        className={`px-2 py-0.5 rounded font-mono-num text-[11px] ${
                          ok
                            ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] font-semibold'
                            : 'bg-black/10 text-[var(--text-muted)]'
                        }`}
                      >
                        §{sec.number.padStart(2, '0')}: {ok ? val : '—'}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sig-typed-name" className="block text-xs font-semibold">
                  Full Legal Name
                </label>
                <input
                  id="sig-typed-name"
                  type="text"
                  required
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder="Type your full legal name"
                  className="input-field"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold">Signature Capture Method</div>
                  <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 border border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => setSigMode('draw')}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold transition ${
                        sigMode === 'draw'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      Draw Pad
                    </button>
                    <button
                      type="button"
                      onClick={() => setSigMode('type')}
                      className={`px-3 py-1 rounded-md text-[11px] font-semibold transition ${
                        sigMode === 'type'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      Type Script
                    </button>
                  </div>
                </div>

                {sigMode === 'draw' ? (
                  <div className="rounded-xl border-2 border-dashed border-[var(--border-subtle)] bg-white overflow-hidden">
                    <canvas
                      ref={canvasRef}
                      width={640}
                      height={180}
                      onPointerDown={startDraw}
                      onPointerMove={moveDraw}
                      onPointerUp={endDraw}
                      onPointerLeave={endDraw}
                      className="w-full h-36 sm:h-40 touch-none cursor-crosshair block"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border-2 border-dashed border-[var(--border-subtle)] bg-white px-6 py-8 text-center">
                    <div className="font-serif-display italic text-3xl sm:text-4xl text-[#16362e] tracking-tight">
                      {typedName.trim() || 'Your Legal Name'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-2">
                      Electronic script signature rendered to PDF upon submission
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-[var(--text-muted)]">
                  <span>FORENSIC SEAL: SHA-256 + UTC TIMESTAMP</span>
                  <span>{new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  I have read, initialed each section, and agree to abide by the Dry Ground Recovery
                  Resident Handbook, program rules, drug testing policy, and non-tenancy agreement.
                </span>
              </label>

              {photoIdUploads.length > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeIdInPacket}
                    onChange={(e) => setIncludeIdInPacket(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    Explicit consent: include my uploaded Photo ID ({photoIdUploads[0].fileName})
                    inside the generated signed PDF packet for Dry Ground intake records.
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setWizardStep(finalStepIndex - 1)}
                  className="btn-secondary px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Previous Card</span>
                </button>
                <button
                  type="submit"
                  disabled={signing || !activeDoc}
                  className="btn-primary px-5 py-3 text-sm inline-flex items-center justify-center gap-2"
                >
                  {signing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileSignature className="w-4 h-4" />
                  )}
                  <span>Sign & Generate SHA-256 PDF Packet</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
