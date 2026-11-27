import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSignature,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, downloadSignedPacket } from '../lib/api';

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

export const IntakeDocumentsView: React.FC = () => {
  const { user, houses, showToast } = useApp();
  const isStaff = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState<'signing' | 'intake' | 'documents-admin'>('signing');
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [intakes, setIntakes] = useState<IntakeItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Signing modal / inline state
  const [activeDocId, setActiveDocId] = useState<number | null>(null);
  const [typedName, setTypedName] = useState(user?.displayName || '');
  const [consentChecked, setConsentChecked] = useState(false);
  const [includeIdInPacket, setIncludeIdInPacket] = useState(false);
  const [signing, setSigning] = useState(false);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  // Intake Form State
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [emergencyContactName, setEmergencyContactName] = useState(user?.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    user?.emergencyContactPhone || ''
  );
  const [employmentStatus, setEmploymentStatus] = useState(
    user?.employmentStatus || 'Seeking employment within 7 business days'
  );
  const [preferredHouseId, setPreferredHouseId] = useState<number>(user?.houseId || houses[0]?.id || 1);
  const [hasValidPhotoId, setHasValidPhotoId] = useState(true);
  const [submittingIntake, setSubmittingIntake] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Admin Draft Document state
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

  const activeDoc = docs.find((d) => d.id === activeDocId) || docs.find((d) => d.status === 'published') || null;
  const photoIdUploads = uploads.filter((u) => u.kind === 'photo_id');

  // Canvas drawing handlers (mouse & touch via pointer events)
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

  const handleSignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;
    if (!hasDrawnStroke) {
      showToast('Please draw your signature in the pad before submitting.', 'error');
      return;
    }
    if (!consentChecked || typedName.trim().length < 2) {
      showToast('Please type your full name and check the agreement box.', 'error');
      return;
    }

    const dataUrl = canvasRef.current?.toDataURL('image/png') || '';
    setSigning(true);
    try {
      await apiFetch(`/api/documents/${activeDoc.id}/ack`, {
        method: 'POST',
        body: JSON.stringify({
          typedName: typedName.trim(),
          signatureDataUrl: dataUrl,
          consentChecked: true,
          includeIdInPacket: includeIdInPacket && photoIdUploads.length > 0,
        }),
      });
      showToast('Handbook e-signature recorded with SHA-256 certificate.', 'success');
      clearCanvas();
      setConsentChecked(false);
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit signature.', 'error');
    } finally {
      setSigning(false);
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

  const handleIntakeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingIntake(true);
    try {
      await apiFetch('/api/intake', {
        method: 'POST',
        body: JSON.stringify({
          preferredHouseId,
          fullName: fullName.trim(),
          phone: phone.trim(),
          emergencyContactName: emergencyContactName.trim(),
          emergencyContactPhone: emergencyContactPhone.trim(),
          employmentStatus: employmentStatus.trim(),
          hasValidPhotoId,
          idUploadId: photoIdUploads[0]?.id ?? null,
        }),
      });
      showToast('Intake application submitted for house review.', 'success');
      await loadAll();
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit intake.', 'error');
    } finally {
      setSubmittingIntake(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="eyebrow-label">Onboarding · E-Signature & Signed PDF Packets</div>
          <h1 className="font-serif-display text-3xl sm:text-4xl font-semibold tracking-tight mt-1">
            Intake & Handbook Signing.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Complete guided resident intake (no SSN required), upload a private Photo ID, e-sign
            the Resident Handbook, and download your combined signed PDF packet.
          </p>
        </div>

        <div className="flex gap-1.5 bg-[var(--bg-subtle)] p-1 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('signing')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'signing'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            E-Sign & Packets
          </button>
          <button
            type="button"
            onClick={() => setTab('intake')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              tab === 'intake'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {isStaff ? `Intake Queue (${intakes.length})` : 'Intake & Photo ID'}
          </button>
          {isStaff && (
            <button
              type="button"
              onClick={() => setTab('documents-admin')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                tab === 'documents-admin'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Document Center
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="surface-card p-8 text-center text-sm text-[var(--text-muted)]">
          Loading documents and intake records...
        </div>
      ) : tab === 'signing' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Published Documents List */}
          <div className="lg:col-span-4 space-y-3">
            {docs
              .filter((d) => d.status === 'published')
              .map((doc) => {
                const selected = activeDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setActiveDocId(doc.id)}
                    className={`w-full text-left surface-card p-4 transition ${
                      selected ? 'ring-2 ring-[var(--accent-primary)]' : 'hover:bg-[var(--bg-subtle)]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm">{doc.title}</div>
                      {doc.myAcknowledgement && (
                        <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5" />
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1">
                      {doc.version} · {doc.myAcknowledgement ? 'Signed' : 'Signature required'}
                    </div>
                  </button>
                );
              })}

            <div className="surface-card p-4 space-y-2.5">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                Private Photo ID Upload
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                PDF, PNG, or JPG up to 8 MB. Stored privately and only merged into your signed PDF
                packet if you check explicit consent below.
              </p>
              <label className="btn-secondary w-full py-2 px-3 text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                {uploadingFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{uploadingFile ? 'Uploading...' : 'Upload Photo ID'}</span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  onChange={handlePhotoIdUpload}
                  className="hidden"
                />
              </label>
              {photoIdUploads.length > 0 && (
                <div className="text-[11px] text-[var(--accent-primary)] font-medium">
                  On file: {photoIdUploads[0].fileName} (
                  {Math.max(1, Math.round(photoIdUploads[0].sizeBytes / 1024))} KB)
                </div>
              )}
            </div>
          </div>

          {/* Active Document Viewer + Signature Pad */}
          <div className="lg:col-span-8 space-y-5">
            {activeDoc ? (
              <>
                <div className="surface-card p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="eyebrow-label">{activeDoc.version} · Active Version</div>
                      <h2 className="font-serif-display text-2xl font-semibold mt-1">
                        {activeDoc.title}
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-1">
                        {activeDoc.summary}
                      </p>
                    </div>
                    {activeDoc.myAcknowledgement && (
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(activeDoc.id)}
                        className="btn-primary px-4 py-2.5 text-xs flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download Signed PDF</span>
                      </button>
                    )}
                  </div>

                  {activeDoc.myAcknowledgement && (
                    <div className="rounded-xl bg-[var(--tint-sage)] border border-[var(--border-subtle)] p-4 text-xs space-y-1">
                      <div className="font-semibold text-[var(--accent-primary)] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        Signed by {activeDoc.myAcknowledgement.typedName} on{' '}
                        {new Date(activeDoc.myAcknowledgement.signedAt).toLocaleString()}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)] break-all">
                        SHA-256: {activeDoc.myAcknowledgement.sha256Hash}
                      </div>
                    </div>
                  )}

                  <div className="max-h-72 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 text-xs sm:text-sm text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                    {activeDoc.contentMarkdown}
                  </div>
                </div>

                {/* E-Signature Form */}
                <form onSubmit={handleSignSubmit} className="surface-card p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif-display text-lg font-semibold flex items-center gap-2">
                      <FileSignature className="w-5 h-5 text-[var(--accent-primary)]" />
                      <span>
                        {activeDoc.myAcknowledgement ? 'Re-Sign / Update Signature' : 'Electronic Signature'}
                      </span>
                    </h3>
                    <button
                      type="button"
                      onClick={clearCanvas}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear pad</span>
                    </button>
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
                      placeholder="Type your full name"
                      className="input-field"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold">Draw Your Signature</div>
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
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentChecked}
                      onChange={(e) => setConsentChecked(e.target.checked)}
                      className="mt-0.5 rounded"
                    />
                    <span>
                      I have read and agree to abide by the Dry Ground Recovery Resident Handbook,
                      program rules, drug testing policy, and non-tenancy agreement.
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

                  <button
                    type="submit"
                    disabled={signing}
                    className="btn-primary px-5 py-3 text-sm flex items-center justify-center gap-2"
                  >
                    {signing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileSignature className="w-4 h-4" />
                    )}
                    <span>Sign & Generate Audit Certificate</span>
                  </button>
                </form>
              </>
            ) : (
              <div className="surface-card p-6 text-sm text-[var(--text-muted)]">
                No published documents available yet.
              </div>
            )}
          </div>
        </div>
      ) : tab === 'intake' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Guided Intake Form */}
          <form onSubmit={handleIntakeSubmit} className="lg:col-span-6 surface-card p-6 space-y-4">
            <div>
              <div className="eyebrow-label">Guided Move-In Application</div>
              <h2 className="font-serif-display text-xl font-semibold mt-1">
                Resident Intake Information
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                For your privacy, never enter a Social Security Number in this application.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="input-field"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Mobile Phone</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="615-555-0199"
                  className="input-field"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Preferred Dry Ground Residence</label>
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Emergency Contact Name</label>
                <input
                  type="text"
                  required
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  className="input-field"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Emergency Contact Phone</label>
                <input
                  type="tel"
                  required
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">Employment Status / Plan</label>
              <input
                type="text"
                required
                value={employmentStatus}
                onChange={(e) => setEmploymentStatus(e.target.value)}
                className="input-field"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={hasValidPhotoId}
                onChange={(e) => setHasValidPhotoId(e.target.checked)}
              />
              <span>I currently have a valid government Photo ID (or am following Step 1 to obtain one)</span>
            </label>

            <button
              type="submit"
              disabled={submittingIntake}
              className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2"
            >
              {submittingIntake ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ClipboardCheck className="w-4 h-4" />
              )}
              <span>Submit Intake Application</span>
            </button>
          </form>

          {/* Intake Queue / Status */}
          <div className="lg:col-span-6 space-y-3">
            <h2 className="font-serif-display text-xl font-semibold">
              {isStaff ? 'House Intake Review Queue' : 'Your Intake Submissions'}
            </h2>
            {intakes.length === 0 ? (
              <div className="surface-card p-6 text-sm text-[var(--text-muted)]">
                No intake records on file yet.
              </div>
            ) : (
              intakes.map((item) => (
                <div key={item.id} className="surface-card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm">{item.fullName}</div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {item.preferredHouseName} · {item.phone}
                      </div>
                    </div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="text-xs text-[var(--text-secondary)] space-y-1">
                    <div>Employment: {item.employmentStatus}</div>
                    <div>
                      Emergency contact: {item.emergencyContactName} ({item.emergencyContactPhone})
                    </div>
                    <div>
                      Checklist: Photo ID {item.hasValidPhotoId ? 'Yes' : 'Pending'} · Handbook{' '}
                      {item.rulesSigned ? 'Signed' : 'Unsigned'} · Intake Screen{' '}
                      {item.drugScreenVerified ? 'Verified' : 'Pending'}
                    </div>
                  </div>

                  {isStaff && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      <button
                        type="button"
                        onClick={() => handleReviewIntake(item.id, 'approved', true)}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        Approve & Verify Screen
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewIntake(item.id, 'under_review')}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Mark Under Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewIntake(item.id, 'needs_followup')}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        Needs Follow-Up
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* Staff / Admin Document Center */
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
              Version Registry & Signed Packets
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
                      className="btn-primary px-3.5 py-1.5 text-xs"
                    >
                      Publish Active Version
                    </button>
                  )}
                </div>

                {doc.signers.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                      Verified Signers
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
};
