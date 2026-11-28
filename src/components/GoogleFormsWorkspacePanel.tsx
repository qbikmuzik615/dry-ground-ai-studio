import React, { useState } from 'react';
import {
  Bookmark,
  ClipboardList,
  ExternalLink,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  addQuestionToGoogleForm,
  createGoogleForm,
  listGoogleFormResponses,
  listGoogleForms,
  readGoogleForm,
  type GoogleFormDetail,
  type GoogleFormQuestionDraft,
  type GoogleFormSummary,
  type ParsedFormResponse,
  type WorkspaceServiceKey,
} from '../lib/workspaceApi';
import type { GoogleFormQuestionKind } from '../utils/googleFormsHelpers';

export interface WorkspaceConfirmRequest {
  title: string;
  description: string;
  serviceLabel: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface GoogleFormsWorkspacePanelProps {
  hasWorkspaceAccess: boolean;
  workspaceAccessToken: string | null;
  houseName: string;
  busy: boolean;
  setBusy: (val: boolean) => void;
  formsList: GoogleFormSummary[];
  setFormsList: React.Dispatch<React.SetStateAction<GoogleFormSummary[]>>;
  selectedForm: GoogleFormDetail | null;
  setSelectedForm: React.Dispatch<React.SetStateAction<GoogleFormDetail | null>>;
  formResponses: ParsedFormResponse[];
  setFormResponses: React.Dispatch<React.SetStateAction<ParsedFormResponse[]>>;
  onApiError: (err: unknown) => void;
  onPinItem: (
    workspaceApp: WorkspaceServiceKey,
    externalId: string,
    title: string,
    url?: string,
    note?: string
  ) => Promise<void>;
  onRequestConfirm: (req: WorkspaceConfirmRequest) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const QUESTION_KIND_OPTIONS: Array<{ value: GoogleFormQuestionKind; label: string }> = [
  { value: 'short_text', label: 'Short Answer' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
];

export const GoogleFormsWorkspacePanel: React.FC<GoogleFormsWorkspacePanelProps> = ({
  hasWorkspaceAccess,
  workspaceAccessToken,
  houseName,
  busy,
  setBusy,
  formsList,
  setFormsList,
  selectedForm,
  setSelectedForm,
  formResponses,
  setFormResponses,
  onApiError,
  onPinItem,
  onRequestConfirm,
  showToast,
}) => {
  const [formLookupInput, setFormLookupInput] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'questions' | 'responses'>('questions');

  // Add question to selected form state
  const [addQTitle, setAddQTitle] = useState('');
  const [addQKind, setAddQKind] = useState<GoogleFormQuestionKind>('short_text');
  const [addQRequired, setAddQRequired] = useState(false);
  const [addQOptionsText, setAddQOptionsText] = useState('Yes, No');

  // Create new Google Form builder state
  const [newFormTitle, setNewFormTitle] = useState('');
  const [newFormDescription, setNewFormDescription] = useState('');
  const [draftQuestions, setDraftQuestions] = useState<
    Array<{
      id: string;
      title: string;
      kind: GoogleFormQuestionKind;
      required: boolean;
      optionsText: string;
    }>
  >([
    {
      id: 'q-1',
      title: '',
      kind: 'short_text',
      required: true,
      optionsText: 'Yes, No',
    },
  ]);

  const handleOpenForm = async (formIdOrUrl: string) => {
    if (!workspaceAccessToken || !formIdOrUrl.trim()) return;
    setBusy(true);
    try {
      const detail = await readGoogleForm(workspaceAccessToken, formIdOrUrl);
      setSelectedForm(detail);
      const responses = await listGoogleFormResponses(
        workspaceAccessToken,
        detail.formId,
        detail.questions
      );
      setFormResponses(responses);
    } catch (err) {
      onApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const applyWeeklyCheckInTemplate = () => {
    const today = new Date().toISOString().slice(0, 10);
    setNewFormTitle(`Dry Ground Sunday House Check-In — ${houseName} (${today})`);
    setNewFormDescription(
      `Weekly resident accountability check-in for ${houseName}. Please submit before Sunday house meeting at 6:00 PM.`
    );
    setDraftQuestions([
      {
        id: 'tpl-1',
        title: 'How many recovery meetings (AA/NA/CA) did you attend this week?',
        kind: 'short_text',
        required: true,
        optionsText: '',
      },
      {
        id: 'tpl-2',
        title: 'Did you connect with your sponsor this week?',
        kind: 'multiple_choice',
        required: true,
        optionsText: 'Yes — in person, Yes — by phone, Scheduled this week, Still looking for sponsor',
      },
      {
        id: 'tpl-3',
        title: 'Are your weekly house chores and rent current?',
        kind: 'checkboxes',
        required: true,
        optionsText: 'Chores completed, Weekly rent submitted, Need to speak with house manager',
      },
      {
        id: 'tpl-4',
        title: 'One win or gratitude note from this week',
        kind: 'paragraph',
        required: false,
        optionsText: '',
      },
    ]);
  };

  const applyMaintenanceFeedbackTemplate = () => {
    setNewFormTitle(`Dry Ground House Maintenance & Feedback — ${houseName}`);
    setNewFormDescription(
      `Submit maintenance items, supply restock needs, or constructive suggestions for ${houseName}.`
    );
    setDraftQuestions([
      {
        id: 'mnt-1',
        title: 'Category of request',
        kind: 'multiple_choice',
        required: true,
        optionsText: 'Maintenance / Repair, House Supplies, Ride / Transit Support, Suggestion',
      },
      {
        id: 'mnt-2',
        title: 'Location in the house (e.g., Kitchen, Upstairs Bath, Room 2)',
        kind: 'short_text',
        required: true,
        optionsText: '',
      },
      {
        id: 'mnt-3',
        title: 'Please describe the issue or idea',
        kind: 'paragraph',
        required: true,
        optionsText: '',
      },
    ]);
  };

  const addDraftQuestionRow = () => {
    setDraftQuestions((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}-${prev.length + 1}`,
        title: '',
        kind: 'short_text',
        required: false,
        optionsText: 'Option 1, Option 2',
      },
    ]);
  };

  const updateDraftQuestion = (
    id: string,
    patch: Partial<{
      title: string;
      kind: GoogleFormQuestionKind;
      required: boolean;
      optionsText: string;
    }>
  ) => {
    setDraftQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const removeDraftQuestion = (id: string) => {
    setDraftQuestions((prev) => (prev.length > 1 ? prev.filter((q) => q.id !== id) : prev));
  };

  const validQuestionDrafts: GoogleFormQuestionDraft[] = draftQuestions
    .filter((q) => q.title.trim().length > 0)
    .map((q) => ({
      title: q.title.trim(),
      kind: q.kind,
      required: q.required,
      options:
        q.kind === 'multiple_choice' || q.kind === 'checkboxes'
          ? q.optionsText
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean)
          : undefined,
    }));

  return (
    <div className="space-y-4">
      {/* 1. Browse & Open Existing Google Forms */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Google Forms &amp; Responses
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Browse your Google Forms, inspect questions, review live submissions, or open any form
              by ID or link.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleOpenForm(formLookupInput);
            }}
            className="flex gap-2"
          >
            <label htmlFor="google-form-lookup" className="sr-only">
              Google Form ID or URL
            </label>
            <input
              id="google-form-lookup"
              type="text"
              value={formLookupInput}
              onChange={(e) => setFormLookupInput(e.target.value)}
              placeholder="Paste Form ID or URL..."
              className="input-field text-xs py-2 px-3 min-w-[185px]"
            />
            <button
              type="submit"
              disabled={!hasWorkspaceAccess || busy || !formLookupInput.trim()}
              className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Open</span>
            </button>
          </form>
        </div>

        {!hasWorkspaceAccess ? (
          <p className="text-xs text-[var(--text-muted)] py-6 text-center">
            Sign in with Google above to browse your Google Forms, build recovery check-in forms,
            and inspect live responses.
          </p>
        ) : formsList.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-5 text-center">
            {busy
              ? 'Loading your Google Forms...'
              : 'No Google Forms found in your Drive yet. Create one below or paste a Form ID above.'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {formsList.map((form) => {
              const isSelected = selectedForm?.formId === form.id;
              return (
                <button
                  key={form.id}
                  type="button"
                  onClick={() => void handleOpenForm(form.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    isSelected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/40'
                  }`}
                >
                  {form.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Selected Form Inspector */}
        {selectedForm && (
          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {selectedForm.title}
                </h3>
                {selectedForm.description && (
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {selectedForm.description}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleOpenForm(selectedForm.formId)}
                  disabled={busy}
                  className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                  <span>Reload</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onPinItem(
                      'forms',
                      selectedForm.formId,
                      selectedForm.title,
                      selectedForm.responderUri || selectedForm.editUrl,
                      `${selectedForm.questions.length} question(s) · ${formResponses.length} response(s)`
                    )
                  }
                  className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <Bookmark className="w-3 h-3" />
                  <span>Pin Form</span>
                </button>
                {selectedForm.responderUri && (
                  <a
                    href={selectedForm.responderUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                  >
                    <span>Fill Form</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <a
                  href={selectedForm.editUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                >
                  <span>Edit in Forms</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Sub-tabs: Questions vs Responses */}
            <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
              <button
                type="button"
                onClick={() => setInspectorTab('questions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  inspectorTab === 'questions'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Questions ({selectedForm.questions.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('responses')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  inspectorTab === 'responses'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Responses ({formResponses.length})</span>
              </button>
            </div>

            {inspectorTab === 'questions' ? (
              <div className="space-y-4">
                {selectedForm.questions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-2">
                    This form currently has no questions. Add one below.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedForm.questions.map((q, index) => (
                      <div
                        key={q.itemId || q.questionId || index}
                        className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {index + 1}. {q.title}
                            {q.required && <span className="text-red-600 ml-1">*</span>}
                          </span>
                          <span className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">
                            {q.kindLabel}
                          </span>
                        </div>
                        {q.options.length > 0 && (
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            Options: {q.options.join(' · ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Add Question to Existing Form (with mandatory confirmation dialog) */}
                <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 space-y-2.5">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Add Question to “{selectedForm.title}”
                  </div>
                  <div className="grid sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={addQTitle}
                      onChange={(e) => setAddQTitle(e.target.value)}
                      placeholder="Question prompt..."
                      className="input-field sm:col-span-6 text-xs"
                    />
                    <select
                      aria-label="New question type"
                      value={addQKind}
                      onChange={(e) => setAddQKind(e.target.value as GoogleFormQuestionKind)}
                      className="input-field sm:col-span-4 text-xs"
                    >
                      {QUESTION_KIND_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] px-1">
                      <input
                        type="checkbox"
                        checked={addQRequired}
                        onChange={(e) => setAddQRequired(e.target.checked)}
                      />
                      <span>Required</span>
                    </label>
                  </div>
                  {(addQKind === 'multiple_choice' || addQKind === 'checkboxes') && (
                    <input
                      type="text"
                      value={addQOptionsText}
                      onChange={(e) => setAddQOptionsText(e.target.value)}
                      placeholder="Comma-separated choices (e.g., Yes, No, Needs Follow-Up)"
                      className="input-field w-full text-xs"
                    />
                  )}
                  <button
                    type="button"
                    disabled={!hasWorkspaceAccess || !addQTitle.trim()}
                    onClick={() => {
                      const draft: GoogleFormQuestionDraft = {
                        title: addQTitle.trim(),
                        kind: addQKind,
                        required: addQRequired,
                        options:
                          addQKind === 'multiple_choice' || addQKind === 'checkboxes'
                            ? addQOptionsText
                                .split(',')
                                .map((o) => o.trim())
                                .filter(Boolean)
                            : undefined,
                      };
                      onRequestConfirm({
                        title: 'Add question to Google Form?',
                        serviceLabel: 'Google Forms',
                        description: `Append the ${
                          QUESTION_KIND_OPTIONS.find((o) => o.value === draft.kind)?.label ||
                          'question'
                        } "${draft.title}" to "${selectedForm.title}".`,
                        confirmLabel: 'Add Question',
                        onConfirm: async () => {
                          if (!workspaceAccessToken) return;
                          const updated = await addQuestionToGoogleForm(
                            workspaceAccessToken,
                            selectedForm.formId,
                            draft,
                            selectedForm.questions.length
                          );
                          setSelectedForm(updated);
                          setAddQTitle('');
                          setAddQRequired(false);
                          showToast('Question added to your Google Form.', 'success');
                        },
                      });
                    }}
                    className="btn-secondary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Review &amp; Add Question</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {formResponses.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">
                    No responses submitted to this form yet. Share the “Fill Form” link to collect
                    submissions.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {formResponses.map((resp, idx) => (
                      <div
                        key={resp.responseId || idx}
                        className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Submission #{formResponses.length - idx}
                            {resp.respondentEmail ? ` · ${resp.respondentEmail}` : ''}
                          </span>
                          {resp.lastSubmittedTime && (
                            <span>{new Date(resp.lastSubmittedTime).toLocaleString()}</span>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {resp.answers.map((ans) => (
                            <div key={ans.questionId} className="text-xs">
                              <span className="font-medium text-[var(--text-secondary)]">
                                {ans.questionTitle}:{' '}
                              </span>
                              <span className="text-[var(--text-primary)]">
                                {ans.values.length > 0 ? ans.values.join(', ') : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Create New Google Form */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Create a New Google Form
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Build a custom recovery check-in, survey, or feedback form directly in your Google
              Drive.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyWeeklyCheckInTemplate}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              Weekly Check-In Template
            </button>
            <button
              type="button"
              onClick={applyMaintenanceFeedbackTemplate}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              Maintenance &amp; Feedback Template
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="new-google-form-title"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Form Title
            </label>
            <input
              id="new-google-form-title"
              type="text"
              value={newFormTitle}
              onChange={(e) => setNewFormTitle(e.target.value)}
              placeholder="e.g., Dry Ground Sunday House Check-In"
              className="input-field w-full text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="new-google-form-desc"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Description (optional)
            </label>
            <textarea
              id="new-google-form-desc"
              rows={2}
              value={newFormDescription}
              onChange={(e) => setNewFormDescription(e.target.value)}
              placeholder="Instructions shown at the top of the Google Form..."
              className="input-field w-full text-xs"
            />
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Questions ({draftQuestions.length})
              </span>
              <button
                type="button"
                onClick={addDraftQuestionRow}
                className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Add Question Row</span>
              </button>
            </div>

            {draftQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 space-y-2"
              >
                <div className="grid sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    aria-label={`Question ${idx + 1} title`}
                    value={q.title}
                    onChange={(e) => updateDraftQuestion(q.id, { title: e.target.value })}
                    placeholder={`Question ${idx + 1}...`}
                    className="input-field sm:col-span-6 text-xs"
                  />
                  <select
                    aria-label={`Question ${idx + 1} type`}
                    value={q.kind}
                    onChange={(e) =>
                      updateDraftQuestion(q.id, {
                        kind: e.target.value as GoogleFormQuestionKind,
                      })
                    }
                    className="input-field sm:col-span-3 text-xs"
                  >
                    {QUESTION_KIND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <label className="sm:col-span-2 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={q.required}
                      onChange={(e) => updateDraftQuestion(q.id, { required: e.target.checked })}
                    />
                    <span>Req</span>
                  </label>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeDraftQuestion(q.id)}
                      disabled={draftQuestions.length <= 1}
                      aria-label={`Remove question ${idx + 1}`}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10 disabled:opacity-35"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {(q.kind === 'multiple_choice' || q.kind === 'checkboxes') && (
                  <input
                    type="text"
                    aria-label={`Question ${idx + 1} options`}
                    value={q.optionsText}
                    onChange={(e) => updateDraftQuestion(q.id, { optionsText: e.target.value })}
                    placeholder="Comma-separated options (e.g., Yes, No, Unsure)"
                    className="input-field w-full text-xs"
                  />
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={!hasWorkspaceAccess || !newFormTitle.trim()}
            onClick={() =>
              onRequestConfirm({
                title: 'Create new Google Form?',
                serviceLabel: 'Google Forms',
                description: `Create "${newFormTitle.trim()}" in your Google Drive with ${
                  validQuestionDrafts.length
                } question(s).`,
                confirmLabel: 'Create Google Form',
                onConfirm: async () => {
                  if (!workspaceAccessToken) return;
                  const created = await createGoogleForm(workspaceAccessToken, {
                    title: newFormTitle.trim(),
                    description: newFormDescription.trim() || undefined,
                    questions: validQuestionDrafts,
                  });
                  setSelectedForm(created);
                  setFormResponses([]);
                  setNewFormTitle('');
                  setNewFormDescription('');
                  const refreshed = await listGoogleForms(workspaceAccessToken);
                  setFormsList(refreshed);
                  showToast(`Created Google Form "${created.title}".`, 'success');
                },
              })
            }
            className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Review &amp; Create Google Form</span>
          </button>
        </div>
      </div>
    </div>
  );
};
