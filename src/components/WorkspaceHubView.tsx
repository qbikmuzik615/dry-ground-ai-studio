import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Bookmark,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Cloud,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { CHAT_CONFIG_CONSOLE_URL } from '../lib/firebase';
import {
  appendSpreadsheetRow,
  createCalendarEvent,
  createClassroomAnnouncement,
  createGoogleDocWithText,
  createGoogleTask,
  createRecoverySpreadsheet,
  deleteCalendarEvent,
  deleteGoogleTask,
  listChatMessages,
  listChatSpaces,
  listClassroomAnnouncements,
  listClassroomCourses,
  listDriveFiles,
  listGoogleDocs,
  listGoogleFormResponses,
  listGoogleForms,
  listSpreadsheets,
  listTaskLists,
  listTasksInList,
  listUpcomingCalendarEvents,
  readGoogleDoc,
  readGoogleForm,
  readSpreadsheet,
  sendChatMessage,
  trashDriveFile,
  updateGoogleTaskStatus,
  uploadTextFileToDrive,
  WorkspaceApiError,
  type CalendarEventItem,
  type ClassroomAnnouncement,
  type ClassroomCourse,
  type DriveFileItem,
  type GoogleChatMessage,
  type GoogleChatSpace,
  type GoogleDocContent,
  type GoogleDocSummary,
  type GoogleFormDetail,
  type GoogleFormSummary,
  type GoogleTaskItem,
  type GoogleTaskList,
  type ParsedFormResponse,
  type SpreadsheetDetail,
  type SpreadsheetSummary,
  type WorkspaceServiceKey,
} from '../lib/workspaceApi';
import {
  archiveWorkspacePin,
  completeRecoveryNote,
  createRecoveryNote,
  createWorkspacePin,
  deleteRecoveryNote,
  deleteWorkspacePin,
  ensureUserWorkspaceProfile,
  subscribeRecoveryNotes,
  subscribeWorkspacePins,
  type SyncedRecoveryNote,
  type SyncedWorkspacePin,
} from '../lib/firestoreSync';
import { GoogleSignInButton } from './GoogleSignInButton';
import { GoogleFormsWorkspacePanel } from './GoogleFormsWorkspacePanel';

interface PendingConfirmation {
  title: string;
  description: string;
  serviceLabel: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

const SERVICE_TABS: Array<{
  key: WorkspaceServiceKey;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  { key: 'drive', label: 'Google Drive', shortLabel: 'Drive', icon: <FolderOpen className="w-4 h-4" /> },
  { key: 'sheets', label: 'Google Sheets', shortLabel: 'Sheets', icon: <FileSpreadsheet className="w-4 h-4" /> },
  { key: 'calendar', label: 'Google Calendar', shortLabel: 'Calendar', icon: <Calendar className="w-4 h-4" /> },
  { key: 'docs', label: 'Google Docs', shortLabel: 'Docs', icon: <FileText className="w-4 h-4" /> },
  { key: 'forms', label: 'Google Forms', shortLabel: 'Forms', icon: <ClipboardList className="w-4 h-4" /> },
  { key: 'tasks', label: 'Google Tasks', shortLabel: 'Tasks', icon: <CheckSquare className="w-4 h-4" /> },
  { key: 'chat', label: 'Google Chat', shortLabel: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
  { key: 'classroom', label: 'Google Classroom', shortLabel: 'Classroom', icon: <GraduationCap className="w-4 h-4" /> },
];

export const WorkspaceHubView: React.FC = () => {
  const {
    user,
    house,
    firebaseUser,
    workspaceAccessToken,
    hasWorkspaceAccess,
    connectWorkspace,
    clearWorkspaceSession,
    showToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<WorkspaceServiceKey>('drive');
  const [busy, setBusy] = useState(false);
  const [serviceError, setServiceError] = useState<WorkspaceApiError | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [confirmRunning, setConfirmRunning] = useState(false);

  // Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [uploadBody, setUploadBody] = useState('');

  // Sheets state
  const [spreadsheets, setSpreadsheets] = useState<SpreadsheetSummary[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<SpreadsheetDetail | null>(null);
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [appendCol1, setAppendCol1] = useState(new Date().toISOString().slice(0, 10));
  const [appendCol2, setAppendCol2] = useState('');
  const [appendCol3, setAppendCol3] = useState('');

  // Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [evSummary, setEvSummary] = useState('');
  const [evLocation, setEvLocation] = useState('');
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evStartTime, setEvStartTime] = useState('18:00');
  const [evEndTime, setEvEndTime] = useState('19:00');

  // Docs state
  const [docsList, setDocsList] = useState<GoogleDocSummary[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<GoogleDocContent | null>(null);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocBody, setNewDocBody] = useState('');

  // Tasks state
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [activeTaskListId, setActiveTaskListId] = useState('@default');
  const [tasks, setTasks] = useState<GoogleTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');

  // Chat state
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [activeSpaceName, setActiveSpaceName] = useState('');
  const [chatMessages, setChatMessages] = useState<GoogleChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');

  // Classroom state
  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [activeCourseId, setActiveCourseId] = useState('');
  const [announcements, setAnnouncements] = useState<ClassroomAnnouncement[]>([]);
  const [announcementDraft, setAnnouncementDraft] = useState('');

  // Forms state
  const [formsList, setFormsList] = useState<GoogleFormSummary[]>([]);
  const [selectedForm, setSelectedForm] = useState<GoogleFormDetail | null>(null);
  const [formResponses, setFormResponses] = useState<ParsedFormResponse[]>([]);

  // Firestore real-time state
  const [pins, setPins] = useState<SyncedWorkspacePin[]>([]);
  const [notes, setNotes] = useState<SyncedRecoveryNote[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof WorkspaceApiError) {
        setServiceError(err);
        if (err.isAuthExpired) {
          clearWorkspaceSession();
          showToast('Your Google Workspace session expired. Please sign in again.', 'error');
        } else {
          showToast(err.message, 'error');
        }
      } else {
        const msg = err instanceof Error ? err.message : 'Google Workspace request failed.';
        showToast(msg, 'error');
      }
    },
    [clearWorkspaceSession, showToast]
  );

  // Real-time Firebase Firestore subscriptions for authenticated Firebase users
  useEffect(() => {
    if (!firebaseUser) {
      setPins([]);
      setNotes([]);
      setFirestoreError(null);
      return;
    }

    const displayName = user?.displayName || firebaseUser.displayName || 'Dry Ground Member';
    void ensureUserWorkspaceProfile(firebaseUser.uid, displayName, [
      'drive',
      'sheets',
      'calendar',
      'docs',
      'chat',
      'tasks',
      'classroom',
      'forms',
    ]).catch((err) => {
      setFirestoreError(err instanceof Error ? err.message : 'Unable to initialize cloud profile.');
    });

    const unsubPins = subscribeWorkspacePins(
      firebaseUser.uid,
      (data) => {
        setPins(data);
        setFirestoreError(null);
      },
      (err) => setFirestoreError(err.message)
    );

    const unsubNotes = subscribeRecoveryNotes(
      firebaseUser.uid,
      (data) => {
        setNotes(data);
        setFirestoreError(null);
      },
      (err) => setFirestoreError(err.message)
    );

    return () => {
      unsubPins();
      unsubNotes();
    };
  }, [firebaseUser, user?.displayName]);

  // Load current Workspace tab data when access token is available
  const loadTabData = useCallback(
    async (tab: WorkspaceServiceKey) => {
      if (!workspaceAccessToken) return;
      setBusy(true);
      setServiceError(null);
      try {
        if (tab === 'drive') {
          const files = await listDriveFiles(workspaceAccessToken, driveQuery);
          setDriveFiles(files);
        } else if (tab === 'sheets') {
          const list = await listSpreadsheets(workspaceAccessToken);
          setSpreadsheets(list);
          if (list.length > 0 && !selectedSheet) {
            const detail = await readSpreadsheet(workspaceAccessToken, list[0].id);
            setSelectedSheet(detail);
          }
        } else if (tab === 'calendar') {
          const items = await listUpcomingCalendarEvents(workspaceAccessToken);
          setEvents(items);
        } else if (tab === 'docs') {
          const list = await listGoogleDocs(workspaceAccessToken);
          setDocsList(list);
        } else if (tab === 'tasks') {
          const lists = await listTaskLists(workspaceAccessToken);
          setTaskLists(lists);
          const targetList = lists[0]?.id || '@default';
          setActiveTaskListId(targetList);
          const listTasks = await listTasksInList(workspaceAccessToken, targetList);
          setTasks(listTasks);
        } else if (tab === 'chat') {
          const spaces = await listChatSpaces(workspaceAccessToken);
          setChatSpaces(spaces);
          if (spaces.length > 0) {
            const targetSpace = activeSpaceName || spaces[0].name;
            setActiveSpaceName(targetSpace);
            const msgs = await listChatMessages(workspaceAccessToken, targetSpace);
            setChatMessages(msgs);
          }
        } else if (tab === 'classroom') {
          const list = await listClassroomCourses(workspaceAccessToken);
          setCourses(list);
          if (list.length > 0) {
            const targetCourse = activeCourseId || list[0].id;
            setActiveCourseId(targetCourse);
            const anns = await listClassroomAnnouncements(workspaceAccessToken, targetCourse);
            setAnnouncements(anns);
          }
        } else if (tab === 'forms') {
          const list = await listGoogleForms(workspaceAccessToken);
          setFormsList(list);
          if (list.length > 0 && !selectedForm) {
            const detail = await readGoogleForm(workspaceAccessToken, list[0].id);
            setSelectedForm(detail);
            const responses = await listGoogleFormResponses(
              workspaceAccessToken,
              detail.formId,
              detail.questions
            );
            setFormResponses(responses);
          }
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setBusy(false);
      }
    },
    [
      workspaceAccessToken,
      driveQuery,
      selectedSheet,
      selectedForm,
      activeSpaceName,
      activeCourseId,
      handleApiError,
    ]
  );

  useEffect(() => {
    if (workspaceAccessToken) {
      void loadTabData(activeTab);
    }
  }, [activeTab, workspaceAccessToken]);

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setConfirmRunning(true);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err);
      setPendingConfirm(null);
    } finally {
      setConfirmRunning(false);
    }
  };

  const handlePinItem = async (
    workspaceApp: WorkspaceServiceKey,
    externalId: string,
    title: string,
    url?: string,
    note?: string
  ) => {
    if (!firebaseUser) {
      showToast('Sign in with Google to save pins to real-time Firestore sync.', 'info');
      return;
    }
    try {
      await createWorkspacePin(
        firebaseUser.uid,
        user?.displayName || firebaseUser.displayName || 'Member',
        { workspaceApp, externalId, title, url, note }
      );
      showToast('Pinned to your real-time Firestore cloud list.', 'success');
    } catch {
      showToast('Could not save pin to Firestore.', 'error');
    }
  };

  const handleSaveRecoveryNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      showToast('Sign in with Google to save real-time Firestore notes.', 'info');
      return;
    }
    if (!noteTitle.trim() || !noteBody.trim()) {
      showToast('Please enter both a title and note body.', 'error');
      return;
    }
    setSavingNote(true);
    try {
      await createRecoveryNote(
        firebaseUser.uid,
        user?.displayName || firebaseUser.displayName || 'Member',
        { title: noteTitle, body: noteBody }
      );
      setNoteTitle('');
      setNoteBody('');
      showToast('Private recovery note synced to Firestore.', 'success');
    } catch {
      showToast('Unable to save recovery note.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  // Pre-filled Dry Ground templates
  const fillHouseSummaryDriveUpload = () => {
    const houseName = house?.name || 'Dry Ground Recovery';
    const today = new Date().toISOString().slice(0, 10);
    setUploadName(`Dry_Ground_Summary_${today}.txt`);
    setUploadBody(
      [
        `Dry Ground Recovery — Member Summary (${today})`,
        `Member: ${user?.displayName || 'Resident'}`,
        `House: ${houseName} (${house?.address || 'Nashville, TN'})`,
        `Weekly House Meeting: ${house?.houseMeetingSchedule || 'Sundays at 6:00 PM'}`,
        `Sponsor: ${user?.sponsorName || 'In progress'}`,
        `Home Group: ${user?.homeGroup || 'Last Stop Club / Greater Nashville'}`,
      ].join('\n')
    );
  };

  const fillMeetingCalendarTemplate = () => {
    const houseName = house?.name || 'Creekside House';
    setEvSummary(`Sunday House Meeting — ${houseName}`);
    setEvLocation(house ? `${house.address}, ${house.cityStateZip}` : 'Nashville, TN');
    setEvStartTime('18:00');
    setEvEndTime('19:00');
  };

  const fillReflectionDocTemplate = () => {
    const today = new Date().toISOString().slice(0, 10);
    setNewDocTitle(`Dry Ground Weekly Step Reflection — ${today}`);
    setNewDocBody(
      [
        `Weekly Recovery Reflection (${today})`,
        '',
        '1. Gratitude this week:',
        '- ',
        '',
        '2. Meetings attended & key takeaway:',
        '- ',
        '',
        '3. Next step to discuss with sponsor:',
        '- ',
      ].join('\n')
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="eyebrow-label">Connected Tools & Cloud Sync</p>
          <h1 className="mt-1 font-serif-display text-3xl sm:text-4xl font-semibold text-[var(--text-primary)] tracking-tight">
            Google Workspace &amp; Cloud Sync
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl">
            Connect Drive, Sheets, Calendar, Docs, Forms, Tasks, Chat, and Classroom directly from
            your browser, and keep pinned recovery files and private notes synced in real time with
            Firebase Firestore.
          </p>
        </div>

        {hasWorkspaceAccess && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTabData(activeTab)}
              disabled={busy}
              className="btn-secondary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 min-h-[40px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void connectWorkspace(true)}
              className="btn-secondary px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            >
              Reconnect Google
            </button>
          </div>
        )}
      </div>

      {/* Connection Banner when Workspace token is not yet active */}
      {!hasWorkspaceAccess && (
        <div className="surface-card p-5 sm:p-6 bg-[var(--tint-sage)]/45 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Cloud className="w-4 h-4 text-[var(--accent-primary)]" />
              <span>Authorize Google Workspace for this session</span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-2xl">
              Click <strong>Sign in with Google</strong> to grant temporary in-memory access to your
              Google Drive, Sheets, Calendar, Docs, Forms, Tasks, Chat, and Classroom. Tokens stay
              strictly in memory (never saved to browser storage), and every create, edit, send, or
              delete action asks for your confirmation first.
            </p>
          </div>
          <div className="shrink-0">
            <GoogleSignInButton
              onClick={() => void connectWorkspace(false)}
              label="Sign in with Google"
            />
          </div>
        </div>
      )}

      {/* Main Responsive Grid: Workspace Services (left 8 cols) + Firestore Real-Time Sync (right 4 cols) */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: 7 Google Workspace Services */}
        <div className="lg:col-span-8 space-y-4">
          {/* 7-Service Tab Bar */}
          <div
            role="tablist"
            aria-label="Google Workspace services"
            className="surface-card p-1.5 flex flex-wrap gap-1"
          >
            {SERVICE_TABS.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab.key);
                    setServiceError(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition min-h-[40px] ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Service Error Banner (including explicit Google Chat 404 Console Setup Link) */}
          {serviceError && (
            <div
              role="alert"
              className="surface-card p-4 border border-amber-500/40 bg-amber-500/8 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-[var(--text-primary)] space-y-1.5">
                  <div className="font-semibold">
                    {serviceError.isChatAppNotConfigured
                      ? 'Google Chat App Not Yet Configured in Google Cloud Console'
                      : serviceError.isAuthExpired
                      ? 'Google Workspace Access Token Expired'
                      : 'Google Workspace Request Notice'}
                  </div>
                  <p className="text-[var(--text-secondary)]">{serviceError.message}</p>
                  {serviceError.isChatAppNotConfigured && (
                    <a
                      href={serviceError.consoleUrl || CHAT_CONFIG_CONSOLE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-primary)] underline"
                    >
                      <span>Configure Google Chat App in Google Cloud Console</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {serviceError.isAuthExpired && (
                    <div className="pt-1">
                      <GoogleSignInButton
                        onClick={() => void connectWorkspace(true)}
                        label="Sign in again with Google"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: GOOGLE DRIVE */}
          {activeTab === 'drive' && (
            <div className="space-y-4">
              <div className="surface-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Google Drive Files
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Search recovery documents, intake packets, and house handouts stored in Drive.
                    </p>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadTabData('drive');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      placeholder="Filter by file name..."
                      className="input-field text-xs py-2 px-3 min-w-[180px]"
                    />
                    <button
                      type="submit"
                      disabled={!hasWorkspaceAccess || busy}
                      className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Search</span>
                    </button>
                  </form>
                </div>

                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with Google above to browse and manage your Google Drive files.
                  </p>
                ) : driveFiles.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    {busy ? 'Loading Google Drive files...' : 'No matching files found in Drive.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {driveFiles.map((file) => (
                      <div
                        key={file.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {file.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {file.modifiedTime
                              ? `Updated ${new Date(file.modifiedTime).toLocaleDateString()}`
                              : 'Drive file'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handlePinItem('drive', file.id, file.name, file.webViewLink)
                            }
                            className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <Bookmark className="w-3 h-3" />
                            <span>Pin</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingConfirm({
                                title: 'Move Drive file to Trash?',
                                serviceLabel: 'Google Drive',
                                description: `This will move "${file.name}" to your Google Drive Trash.`,
                                confirmLabel: 'Move to Trash',
                                destructive: true,
                                onConfirm: async () => {
                                  if (!workspaceAccessToken) return;
                                  await trashDriveFile(workspaceAccessToken, file.id);
                                  showToast(`Moved "${file.name}" to Trash.`, 'success');
                                  await loadTabData('drive');
                                },
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 hover:bg-red-500/10 text-xs inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Trash</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Upload text summary to Google Drive */}
              <div className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Upload Recovery Summary to Drive
                  </h3>
                  <button
                    type="button"
                    onClick={fillHouseSummaryDriveUpload}
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    Fill house summary template
                  </button>
                </div>
                <input
                  type="text"
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  placeholder="File name (e.g. Dry_Ground_Summary.txt)"
                  className="input-field w-full text-sm"
                />
                <textarea
                  rows={4}
                  value={uploadBody}
                  onChange={(e) => setUploadBody(e.target.value)}
                  placeholder="Enter file contents to save to Google Drive..."
                  className="input-field w-full text-sm"
                />
                <button
                  type="button"
                  disabled={!hasWorkspaceAccess || !uploadName.trim() || !uploadBody.trim()}
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Upload file to Google Drive?',
                      serviceLabel: 'Google Drive',
                      description: `Create "${uploadName.trim()}" in your Google Drive with the text entered above.`,
                      confirmLabel: 'Upload File',
                      onConfirm: async () => {
                        if (!workspaceAccessToken) return;
                        const created = await uploadTextFileToDrive(
                          workspaceAccessToken,
                          uploadName.trim(),
                          uploadBody
                        );
                        setUploadName('');
                        setUploadBody('');
                        showToast(`Uploaded "${created.name}" to Google Drive.`, 'success');
                        await loadTabData('drive');
                      },
                    })
                  }
                  className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Review &amp; Upload to Drive</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: GOOGLE SHEETS */}
          {activeTab === 'sheets' && (
            <div className="space-y-4">
              <div className="surface-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Google Sheets — Rent, Attendance &amp; Check-In Logs
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Inspect live sheet tabs discovered automatically from spreadsheet metadata and
                      append rows with confirmation.
                    </p>
                  </div>
                </div>

                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with Google above to view or update your Google Sheets.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      {spreadsheets.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={async () => {
                            if (!workspaceAccessToken) return;
                            setBusy(true);
                            try {
                              const detail = await readSpreadsheet(workspaceAccessToken, s.id);
                              setSelectedSheet(detail);
                            } catch (err) {
                              handleApiError(err);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                            selectedSheet?.spreadsheetId === s.id
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          {s.name}
                        </button>
                      ))}
                      {spreadsheets.length === 0 && !busy && (
                        <p className="text-xs text-[var(--text-muted)]">
                          No existing spreadsheets found. Create a Dry Ground Recovery Sheet below.
                        </p>
                      )}
                    </div>

                    {selectedSheet && (
                      <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">{selectedSheet.title}</span>
                            {selectedSheet.sheetNames.map((tabName) => (
                              <button
                                key={tabName}
                                type="button"
                                onClick={async () => {
                                  if (!workspaceAccessToken) return;
                                  setBusy(true);
                                  try {
                                    const detail = await readSpreadsheet(
                                      workspaceAccessToken,
                                      selectedSheet.spreadsheetId,
                                      tabName
                                    );
                                    setSelectedSheet(detail);
                                  } catch (err) {
                                    handleApiError(err);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                  selectedSheet.activeSheet === tabName
                                    ? 'bg-[var(--accent-primary)] text-white'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                                }`}
                              >
                                {tabName}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <a
                              href={selectedSheet.spreadsheetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open Sheet</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                void handlePinItem(
                                  'sheets',
                                  selectedSheet.spreadsheetId,
                                  selectedSheet.title,
                                  selectedSheet.spreadsheetUrl
                                )
                              }
                              className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                            >
                              <Bookmark className="w-3 h-3" />
                              <span>Pin</span>
                            </button>
                          </div>
                        </div>

                        <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-xl">
                          <table className="w-full text-xs text-left">
                            <tbody>
                              {selectedSheet.rows.length === 0 ? (
                                <tr>
                                  <td className="p-4 text-[var(--text-muted)]">
                                    This tab currently has no rows.
                                  </td>
                                </tr>
                              ) : (
                                selectedSheet.rows.slice(0, 12).map((row, idx) => (
                                  <tr
                                    key={idx}
                                    className={
                                      idx === 0
                                        ? 'bg-[var(--bg-subtle)] font-semibold'
                                        : 'border-t border-[var(--border-subtle)]'
                                    }
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* Append Row Form */}
                        <div className="grid sm:grid-cols-4 gap-2 pt-2">
                          <input
                            type="text"
                            value={appendCol1}
                            onChange={(e) => setAppendCol1(e.target.value)}
                            placeholder="Date"
                            className="input-field text-xs"
                          />
                          <input
                            type="text"
                            value={appendCol2}
                            onChange={(e) => setAppendCol2(e.target.value)}
                            placeholder="Activity / House"
                            className="input-field text-xs"
                          />
                          <input
                            type="text"
                            value={appendCol3}
                            onChange={(e) => setAppendCol3(e.target.value)}
                            placeholder="Notes / Status"
                            className="input-field text-xs"
                          />
                          <button
                            type="button"
                            disabled={!appendCol2.trim()}
                            onClick={() =>
                              setPendingConfirm({
                                title: 'Append row to Google Sheet?',
                                serviceLabel: 'Google Sheets',
                                description: `Append [${appendCol1}, ${appendCol2}, ${appendCol3}] to tab "${selectedSheet.activeSheet}" of "${selectedSheet.title}".`,
                                confirmLabel: 'Append Row',
                                onConfirm: async () => {
                                  if (!workspaceAccessToken) return;
                                  await appendSpreadsheetRow(
                                    workspaceAccessToken,
                                    selectedSheet.spreadsheetId,
                                    selectedSheet.activeSheet,
                                    [appendCol1, appendCol2, appendCol3, user?.displayName || 'Member']
                                  );
                                  setAppendCol2('');
                                  setAppendCol3('');
                                  const refreshed = await readSpreadsheet(
                                    workspaceAccessToken,
                                    selectedSheet.spreadsheetId,
                                    selectedSheet.activeSheet
                                  );
                                  setSelectedSheet(refreshed);
                                  showToast('Row appended to Google Sheet.', 'success');
                                },
                              })
                            }
                            className="btn-primary text-xs px-3 py-2 font-semibold disabled:opacity-50"
                          >
                            Append Row
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Staff Analytics Export to Google Sheets */}
              {user && user.role !== 'resident' && (
                <div className="surface-card p-5 bg-[var(--tint-sage)]/55 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-[var(--accent-primary)]" />
                      <span>Export Dry Ground Analytics Dashboard to Google Sheets</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Creates a live spreadsheet populated with Creekside, Whitaker, and Benzing
                      occupancy, meeting verification rates, reconciled rent, and outstanding
                      balances for charts & board reporting.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!hasWorkspaceAccess || busy}
                    onClick={() =>
                      setPendingConfirm({
                        title: 'Export Dry Ground Analytics to Google Sheets?',
                        serviceLabel: 'Google Sheets',
                        description:
                          'Create a new Google Spreadsheet containing current occupancy, meeting verification rates, and rent reconciliation totals across your authorized Dry Ground residences.',
                        confirmLabel: 'Export Analytics Sheet',
                        onConfirm: async () => {
                          if (!workspaceAccessToken) return;
                          const today = new Date().toISOString().slice(0, 10);
                          const reportRes = await apiFetch<{
                            byHouse: Array<{
                              houseName: string;
                              residentCount: number;
                              bedCapacity: number;
                              meetingsLogged: number;
                              meetingsVerified: number;
                              verificationRate: number;
                              collectedCents: number;
                              outstandingCents: number;
                            }>;
                          }>('/api/reports');
                          const rows = reportRes.byHouse || [];
                          const firstRow = rows[0]
                            ? [
                                today,
                                rows[0].houseName,
                                `${rows[0].residentCount}/${rows[0].bedCapacity}`,
                                `${rows[0].meetingsVerified}/${rows[0].meetingsLogged} (${rows[0].verificationRate}%)`,
                                `$${(rows[0].collectedCents / 100).toFixed(2)}`,
                                `$${(rows[0].outstandingCents / 100).toFixed(2)}`,
                              ]
                            : [today, 'All Houses', '0/0', '0/0 (0%)', '$0.00', '$0.00'];

                          const created = await createRecoverySpreadsheet(
                            workspaceAccessToken,
                            `Dry Ground Analytics Dashboard — ${today}`,
                            [
                              'Report Date',
                              'Residence',
                              'Occupancy',
                              'Meetings Verified',
                              'Rent Reconciled',
                              'Outstanding Balance',
                            ],
                            firstRow
                          );

                          for (const r of rows.slice(1)) {
                            await appendSpreadsheetRow(
                              workspaceAccessToken,
                              created.spreadsheetId,
                              'Recovery Log',
                              [
                                today,
                                r.houseName,
                                `${r.residentCount}/${r.bedCapacity}`,
                                `${r.meetingsVerified}/${r.meetingsLogged} (${r.verificationRate}%)`,
                                `$${(r.collectedCents / 100).toFixed(2)}`,
                                `$${(r.outstandingCents / 100).toFixed(2)}`,
                              ]
                            );
                          }

                          showToast(`Exported analytics to "${created.title}".`, 'success');
                          await loadTabData('sheets');
                          const detail = await readSpreadsheet(
                            workspaceAccessToken,
                            created.spreadsheetId
                          );
                          setSelectedSheet(detail);
                        },
                      })
                    }
                    className="btn-primary px-4 py-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Export Analytics Sheet</span>
                  </button>
                </div>
              )}

              {/* Create New Spreadsheet */}
              <div className="surface-card p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Create New Dry Ground Tracking Sheet
                </h3>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder={`Dry Ground Log — ${house?.name || 'Nashville'}`}
                    className="input-field flex-1 text-sm"
                  />
                  <button
                    type="button"
                    disabled={!hasWorkspaceAccess || !newSheetTitle.trim()}
                    onClick={() =>
                      setPendingConfirm({
                        title: 'Create new Google Spreadsheet?',
                        serviceLabel: 'Google Sheets',
                        description: `Create a new Google Sheet named "${newSheetTitle.trim()}" with a "Recovery Log" tab in your Google Drive.`,
                        confirmLabel: 'Create Sheet',
                        onConfirm: async () => {
                          if (!workspaceAccessToken) return;
                          const created = await createRecoverySpreadsheet(
                            workspaceAccessToken,
                            newSheetTitle.trim(),
                            ['Date', 'House', 'Category', 'Notes', 'Logged By'],
                            [
                              new Date().toISOString().slice(0, 10),
                              house?.name || 'Creekside House',
                              'House Meeting',
                              'Initial log created from Dry Ground Recovery',
                              user?.displayName || 'Member',
                            ]
                          );
                          setNewSheetTitle('');
                          showToast(`Created spreadsheet "${created.title}".`, 'success');
                          await loadTabData('sheets');
                          const detail = await readSpreadsheet(
                            workspaceAccessToken,
                            created.spreadsheetId
                          );
                          setSelectedSheet(detail);
                        },
                      })
                    }
                    className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Sheet</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: GOOGLE CALENDAR */}
          {activeTab === 'calendar' && (
            <div className="space-y-4">
              <div className="surface-card p-5 space-y-3">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Upcoming Google Calendar Events
                </h2>
                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with Google above to view and schedule recovery meetings on Calendar.
                  </p>
                ) : events.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    {busy ? 'Loading Calendar events...' : 'No upcoming events found on your primary calendar.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {events.map((ev) => {
                      const startRaw = ev.start?.dateTime || ev.start?.date;
                      return (
                        <div
                          key={ev.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-sm font-medium text-[var(--text-primary)]">
                              {ev.summary || '(Untitled Event)'}
                            </div>
                            <div className="text-xs text-[var(--text-muted)]">
                              {startRaw ? new Date(startRaw).toLocaleString() : 'Scheduled'}
                              {ev.location ? ` · ${ev.location}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {ev.htmlLink && (
                              <a
                                href={ev.htmlLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Open</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void handlePinItem(
                                  'calendar',
                                  ev.id,
                                  ev.summary || 'Calendar Event',
                                  ev.htmlLink,
                                  ev.location
                                )
                              }
                              className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                            >
                              <Bookmark className="w-3 h-3" />
                              <span>Pin</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: 'Delete Google Calendar event?',
                                  serviceLabel: 'Google Calendar',
                                  description: `Permanently remove "${ev.summary || 'this event'}" from your primary Google Calendar.`,
                                  confirmLabel: 'Delete Event',
                                  destructive: true,
                                  onConfirm: async () => {
                                    if (!workspaceAccessToken) return;
                                    await deleteCalendarEvent(workspaceAccessToken, ev.id);
                                    showToast('Event deleted from Google Calendar.', 'success');
                                    await loadTabData('calendar');
                                  },
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 hover:bg-red-500/10 text-xs inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Schedule New Meeting Event */}
              <div className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Add Meeting or Appointment to Google Calendar
                  </h3>
                  <button
                    type="button"
                    onClick={fillMeetingCalendarTemplate}
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    Fill Sunday House Meeting
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={evSummary}
                    onChange={(e) => setEvSummary(e.target.value)}
                    placeholder="Event title (e.g. Last Stop Club AA Meeting)"
                    className="input-field text-sm"
                  />
                  <input
                    type="text"
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    placeholder="Location (optional)"
                    className="input-field text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1 min-w-0">
                    <label className="text-[11px] font-semibold text-[var(--text-muted)]">Date</label>
                    <input
                      type="date"
                      value={evDate}
                      onChange={(e) => setEvDate(e.target.value)}
                      className="input-field text-sm"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="text-[11px] font-semibold text-[var(--text-muted)]">Start</label>
                    <input
                      type="time"
                      value={evStartTime}
                      onChange={(e) => setEvStartTime(e.target.value)}
                      className="input-field text-sm"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="text-[11px] font-semibold text-[var(--text-muted)]">End</label>
                    <input
                      type="time"
                      value={evEndTime}
                      onChange={(e) => setEvEndTime(e.target.value)}
                      className="input-field text-sm"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!hasWorkspaceAccess || !evSummary.trim() || !evDate}
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Add event to Google Calendar?',
                      serviceLabel: 'Google Calendar',
                      description: `Create "${evSummary.trim()}" on ${evDate} (${evStartTime} – ${evEndTime}) in your primary Google Calendar.`,
                      confirmLabel: 'Create Event',
                      onConfirm: async () => {
                        if (!workspaceAccessToken) return;
                        const startIso = new Date(`${evDate}T${evStartTime}:00`).toISOString();
                        const endIso = new Date(`${evDate}T${evEndTime}:00`).toISOString();
                        await createCalendarEvent(workspaceAccessToken, {
                          summary: evSummary.trim(),
                          location: evLocation.trim(),
                          description: 'Scheduled via Dry Ground Recovery Housing',
                          startIso,
                          endIso,
                        });
                        setEvSummary('');
                        setEvLocation('');
                        showToast('Added event to Google Calendar.', 'success');
                        await loadTabData('calendar');
                      },
                    })
                  }
                  className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Review &amp; Add Calendar Event</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: GOOGLE DOCS */}
          {activeTab === 'docs' && (
            <div className="space-y-4">
              <div className="surface-card p-5 space-y-3">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Google Docs — Step Work, Reflections &amp; Handouts
                </h2>
                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with Google above to browse or create Google Docs.
                  </p>
                ) : docsList.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    {busy ? 'Loading Google Docs...' : 'No Google Docs found yet. Create one below.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {docsList.map((d) => (
                      <div
                        key={d.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{d.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {d.modifiedTime
                              ? `Edited ${new Date(d.modifiedTime).toLocaleDateString()}`
                              : 'Google Doc'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!workspaceAccessToken) return;
                              setBusy(true);
                              try {
                                const content = await readGoogleDoc(workspaceAccessToken, d.id);
                                setSelectedDoc(content);
                              } catch (err) {
                                handleApiError(err);
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="btn-secondary px-2.5 py-1.5 text-xs"
                          >
                            Preview
                          </button>
                          {d.webViewLink && (
                            <a
                              href={d.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handlePinItem('docs', d.id, d.name, d.webViewLink)
                            }
                            className="btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1"
                          >
                            <Bookmark className="w-3 h-3" />
                            <span>Pin</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedDoc && (
                  <div className="mt-3 p-4 rounded-xl bg-[var(--bg-subtle)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold">{selectedDoc.title}</div>
                      <button
                        type="button"
                        onClick={() => setSelectedDoc(null)}
                        className="p-1 rounded hover:bg-black/10"
                        aria-label="Close preview"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <pre className="text-xs whitespace-pre-wrap font-sans text-[var(--text-secondary)] max-h-52 overflow-y-auto">
                      {selectedDoc.plainText || '(Empty document)'}
                    </pre>
                  </div>
                )}
              </div>

              {/* Create Google Doc */}
              <div className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Create Step Work / Reflection Google Doc
                  </h3>
                  <button
                    type="button"
                    onClick={fillReflectionDocTemplate}
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    Fill weekly reflection template
                  </button>
                </div>
                <input
                  type="text"
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Document title"
                  className="input-field w-full text-sm"
                />
                <textarea
                  rows={4}
                  value={newDocBody}
                  onChange={(e) => setNewDocBody(e.target.value)}
                  placeholder="Initial document content..."
                  className="input-field w-full text-sm"
                />
                <button
                  type="button"
                  disabled={!hasWorkspaceAccess || !newDocTitle.trim()}
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Create new Google Doc?',
                      serviceLabel: 'Google Docs',
                      description: `Create a Google Document titled "${newDocTitle.trim()}" in your Google Drive.`,
                      confirmLabel: 'Create Google Doc',
                      onConfirm: async () => {
                        if (!workspaceAccessToken) return;
                        const docRes = await createGoogleDocWithText(
                          workspaceAccessToken,
                          newDocTitle.trim(),
                          newDocBody
                        );
                        setNewDocTitle('');
                        setNewDocBody('');
                        setSelectedDoc(docRes);
                        showToast(`Created Google Doc "${docRes.title}".`, 'success');
                        await loadTabData('docs');
                      },
                    })
                  }
                  className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Review &amp; Create Google Doc</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: GOOGLE TASKS */}
          {activeTab === 'tasks' && (
            <div className="space-y-4">
              <div className="surface-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Google Tasks — Reentry &amp; House Chores Checklist
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Keep personal reentry steps (DMV ID, SNAP, bus pass, chores) synced to Google
                      Tasks.
                    </p>
                  </div>
                  {taskLists.length > 0 && (
                    <select
                      value={activeTaskListId}
                      onChange={async (e) => {
                        const listId = e.target.value;
                        setActiveTaskListId(listId);
                        if (!workspaceAccessToken) return;
                        setBusy(true);
                        try {
                          const listTasks = await listTasksInList(workspaceAccessToken, listId);
                          setTasks(listTasks);
                        } catch (err) {
                          handleApiError(err);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="input-field text-xs py-1.5"
                    >
                      {taskLists.map((tl) => (
                        <option key={tl.id} value={tl.id}>
                          {tl.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with Google above to view and manage your Google Tasks.
                  </p>
                ) : tasks.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    {busy ? 'Loading Google Tasks...' : 'No tasks in this list yet.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {tasks.map((task) => {
                      const done = task.status === 'completed';
                      return (
                        <div
                          key={task.id}
                          className="py-2.5 flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: done ? 'Reopen Google Task?' : 'Mark Google Task completed?',
                                  serviceLabel: 'Google Tasks',
                                  description: `Update "${task.title}" status to ${
                                    done ? 'needs action' : 'completed'
                                  }.`,
                                  confirmLabel: done ? 'Reopen Task' : 'Mark Completed',
                                  onConfirm: async () => {
                                    if (!workspaceAccessToken) return;
                                    await updateGoogleTaskStatus(
                                      workspaceAccessToken,
                                      activeTaskListId,
                                      task.id,
                                      !done
                                    );
                                    const refreshed = await listTasksInList(
                                      workspaceAccessToken,
                                      activeTaskListId
                                    );
                                    setTasks(refreshed);
                                    showToast('Updated Google Task.', 'success');
                                  },
                                })
                              }
                              className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                                done
                                  ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                                  : 'border-[var(--border-strong)]'
                              }`}
                              aria-label={`Toggle ${task.title}`}
                            >
                              {done && <CheckCircle2 className="w-3.5 h-3.5" />}
                            </button>
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-medium ${
                                  done ? 'line-through text-[var(--text-muted)]' : ''
                                }`}
                              >
                                {task.title}
                              </div>
                              {task.notes && (
                                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                  {task.notes}
                                </p>
                              )}
                              {task.due && (
                                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                  Due {new Date(task.due).toLocaleDateString()}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void handlePinItem('tasks', task.id, task.title, '', task.notes)
                              }
                              className="btn-secondary px-2 py-1 text-xs"
                              title="Pin to Firestore"
                            >
                              <Bookmark className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingConfirm({
                                  title: 'Delete Google Task?',
                                  serviceLabel: 'Google Tasks',
                                  description: `Permanently delete "${task.title}" from Google Tasks.`,
                                  confirmLabel: 'Delete Task',
                                  destructive: true,
                                  onConfirm: async () => {
                                    if (!workspaceAccessToken) return;
                                    await deleteGoogleTask(
                                      workspaceAccessToken,
                                      activeTaskListId,
                                      task.id
                                    );
                                    const refreshed = await listTasksInList(
                                      workspaceAccessToken,
                                      activeTaskListId
                                    );
                                    setTasks(refreshed);
                                    showToast('Deleted Google Task.', 'success');
                                  },
                                })
                              }
                              className="px-2 py-1 rounded-lg border border-red-500/30 text-red-600 hover:bg-red-500/10 text-xs"
                              title="Delete task"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add Google Task */}
              <div className="surface-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Add Task to Google Tasks</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setNewTaskTitle('Submit weekly check-in & verify 3 AA/NA meetings');
                      setNewTaskNotes('Dry Ground Recovery weekly accountability');
                    }}
                    className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                  >
                    Fill weekly accountability task
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Task title"
                    className="input-field sm:col-span-2 text-sm min-w-0"
                  />
                  <input
                    type="date"
                    value={newTaskDue}
                    onChange={(e) => setNewTaskDue(e.target.value)}
                    className="input-field text-sm min-w-0"
                  />
                </div>
                <input
                  type="text"
                  value={newTaskNotes}
                  onChange={(e) => setNewTaskNotes(e.target.value)}
                  placeholder="Optional notes"
                  className="input-field w-full text-sm"
                />
                <button
                  type="button"
                  disabled={!hasWorkspaceAccess || !newTaskTitle.trim()}
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Create new Google Task?',
                      serviceLabel: 'Google Tasks',
                      description: `Add "${newTaskTitle.trim()}" to your selected Google Tasks list.`,
                      confirmLabel: 'Create Task',
                      onConfirm: async () => {
                        if (!workspaceAccessToken) return;
                        await createGoogleTask(workspaceAccessToken, activeTaskListId, {
                          title: newTaskTitle.trim(),
                          notes: newTaskNotes.trim(),
                          dueDate: newTaskDue || undefined,
                        });
                        setNewTaskTitle('');
                        setNewTaskNotes('');
                        setNewTaskDue('');
                        const refreshed = await listTasksInList(
                          workspaceAccessToken,
                          activeTaskListId
                        );
                        setTasks(refreshed);
                        showToast('Added task to Google Tasks.', 'success');
                      },
                    })
                  }
                  className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Review &amp; Add Google Task</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 6: GOOGLE CHAT */}
          {activeTab === 'chat' && (
            <div className="space-y-4">
              {/* Mandatory Google Chat Prerequisites Card */}
              <div className="surface-card p-4 bg-[var(--bg-subtle)] space-y-1.5 text-xs text-[var(--text-secondary)]">
                <div className="font-semibold text-[var(--text-primary)]">
                  Google Chat Workspace Requirements
                </div>
                <p>
                  Google Chat API requires a <strong>Business or Enterprise Google Workspace</strong>{' '}
                  account (consumer <code>@gmail.com</code> accounts are not supported) and one-time
                  Chat app configuration in Google Cloud Console.
                </p>
                <a
                  href={CHAT_CONFIG_CONSOLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] underline"
                >
                  <span>Open Google Chat API Configuration in Cloud Console</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="surface-card p-5 space-y-4">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Google Chat Spaces &amp; House Coordination
                </h2>
                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with a Google Workspace Business/Enterprise account to browse spaces.
                  </p>
                ) : chatSpaces.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    {busy ? 'Loading Google Chat spaces...' : 'No Google Chat spaces available for this account.'}
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {chatSpaces.map((sp) => (
                        <button
                          key={sp.name}
                          type="button"
                          onClick={async () => {
                            setActiveSpaceName(sp.name);
                            if (!workspaceAccessToken) return;
                            setBusy(true);
                            try {
                              const msgs = await listChatMessages(workspaceAccessToken, sp.name);
                              setChatMessages(msgs);
                            } catch (err) {
                              handleApiError(err);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                            activeSpaceName === sp.name
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {sp.displayName || sp.name}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2 max-h-60 overflow-y-auto border border-[var(--border-subtle)] rounded-xl p-3">
                      {chatMessages.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)] text-center py-4">
                          No recent messages in this space.
                        </p>
                      ) : (
                        chatMessages.map((msg) => (
                          <div key={msg.name} className="p-2.5 rounded-lg bg-[var(--bg-subtle)] text-xs">
                            <div className="font-semibold text-[var(--text-primary)]">
                              {msg.sender?.displayName || 'Workspace Member'}
                            </div>
                            <p className="mt-0.5 text-[var(--text-secondary)]">{msg.text}</p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        placeholder="Write a message to this Google Chat space..."
                        className="input-field flex-1 text-sm"
                      />
                      <button
                        type="button"
                        disabled={!activeSpaceName || !chatDraft.trim()}
                        onClick={() =>
                          setPendingConfirm({
                            title: 'Send Google Chat message?',
                            serviceLabel: 'Google Chat',
                            description: `Post "${chatDraft.trim()}" to Google Chat space (${activeSpaceName}).`,
                            confirmLabel: 'Send Message',
                            onConfirm: async () => {
                              if (!workspaceAccessToken) return;
                              await sendChatMessage(
                                workspaceAccessToken,
                                activeSpaceName,
                                chatDraft.trim()
                              );
                              setChatDraft('');
                              const msgs = await listChatMessages(
                                workspaceAccessToken,
                                activeSpaceName
                              );
                              setChatMessages(msgs);
                              showToast('Message sent to Google Chat.', 'success');
                            },
                          })
                        }
                        className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: GOOGLE CLASSROOM */}
          {activeTab === 'classroom' && (
            <div className="space-y-4">
              <div className="surface-card p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Google Classroom — Recovery Workshops &amp; Life Skills
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    View active Classroom courses and post recovery workshop announcements.
                  </p>
                </div>

                {!hasWorkspaceAccess ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    Sign in with Google above to view your Google Classroom courses.
                  </p>
                ) : courses.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    {busy
                      ? 'Loading Google Classroom courses...'
                      : 'No active Google Classroom courses found on this account.'}
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {courses.map((course) => (
                        <button
                          key={course.id}
                          type="button"
                          onClick={async () => {
                            setActiveCourseId(course.id);
                            if (!workspaceAccessToken) return;
                            setBusy(true);
                            try {
                              const anns = await listClassroomAnnouncements(
                                workspaceAccessToken,
                                course.id
                              );
                              setAnnouncements(anns);
                            } catch (err) {
                              handleApiError(err);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                            activeCourseId === course.id
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                              : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {course.name}
                          {course.section ? ` · ${course.section}` : ''}
                        </button>
                      ))}
                    </div>

                    {activeCourseId && (
                      <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Course Announcements
                          </span>
                          {(() => {
                            const selected = courses.find((c) => c.id === activeCourseId);
                            if (!selected) return null;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePinItem(
                                    'classroom',
                                    selected.id,
                                    selected.name,
                                    selected.alternateLink,
                                    selected.section
                                  )
                                }
                                className="btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1"
                              >
                                <Bookmark className="w-3 h-3" />
                                <span>Pin Course</span>
                              </button>
                            );
                          })()}
                        </div>

                        {announcements.length === 0 ? (
                          <p className="text-xs text-[var(--text-muted)] py-3">
                            No announcements posted yet in this course.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {announcements.map((ann) => (
                              <div
                                key={ann.id}
                                className="p-3 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]"
                              >
                                <p className="text-[var(--text-primary)]">{ann.text}</p>
                                {ann.updateTime && (
                                  <div className="text-[11px] text-[var(--text-muted)] mt-1">
                                    {new Date(ann.updateTime).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="space-y-2 pt-2">
                          <textarea
                            rows={2}
                            value={announcementDraft}
                            onChange={(e) => setAnnouncementDraft(e.target.value)}
                            placeholder="Write an announcement for this Google Classroom course..."
                            className="input-field w-full text-sm"
                          />
                          <button
                            type="button"
                            disabled={!announcementDraft.trim()}
                            onClick={() =>
                              setPendingConfirm({
                                title: 'Post Google Classroom announcement?',
                                serviceLabel: 'Google Classroom',
                                description: `Publish this announcement to all members of the selected Classroom course: "${announcementDraft.trim()}"`,
                                confirmLabel: 'Post Announcement',
                                onConfirm: async () => {
                                  if (!workspaceAccessToken) return;
                                  await createClassroomAnnouncement(
                                    workspaceAccessToken,
                                    activeCourseId,
                                    announcementDraft.trim()
                                  );
                                  setAnnouncementDraft('');
                                  const refreshed = await listClassroomAnnouncements(
                                    workspaceAccessToken,
                                    activeCourseId
                                  );
                                  setAnnouncements(refreshed);
                                  showToast('Posted announcement to Google Classroom.', 'success');
                                },
                              })
                            }
                            className="btn-primary px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Review &amp; Post Announcement</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 8: GOOGLE FORMS */}
          {activeTab === 'forms' && (
            <GoogleFormsWorkspacePanel
              hasWorkspaceAccess={hasWorkspaceAccess}
              workspaceAccessToken={workspaceAccessToken}
              houseName={house?.name || 'Creekside House'}
              busy={busy}
              setBusy={setBusy}
              formsList={formsList}
              setFormsList={setFormsList}
              selectedForm={selectedForm}
              setSelectedForm={setSelectedForm}
              formResponses={formResponses}
              setFormResponses={setFormResponses}
              onApiError={handleApiError}
              onPinItem={handlePinItem}
              onRequestConfirm={setPendingConfirm}
              showToast={showToast}
            />
          )}
        </div>

        {/* Right: Real-Time Firebase Firestore Sync Panel */}
        <div className="lg:col-span-4 space-y-4">
          {/* Pinned Workspace Items (Firestore real-time) */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Synced Workspace Pins
                </h2>
              </div>
              <span className="text-[11px] font-semibold text-[var(--accent-primary)]">
                Firestore Live
              </span>
            </div>

            {!firebaseUser ? (
              <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)] space-y-2.5 text-xs text-[var(--text-secondary)]">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Personal Cloud Sync</span>
                </div>
                <p>
                  Sign in with Google to pin Drive files, Sheets, Calendar events, Docs, Tasks, and
                  Courses across your devices in real time via Firebase Firestore.
                </p>
              </div>
            ) : (
              <>
                {firestoreError && (
                  <p className="text-xs text-red-600 break-words">{firestoreError}</p>
                )}
                {pins.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">
                    No pinned items yet. Click <strong>Pin</strong> on any Google Workspace file,
                    event, or course to save it here.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {pins.map((pin) => (
                      <div
                        key={pin.id}
                        className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                              {pin.workspaceApp} · {pin.status}
                            </span>
                            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {pin.title}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {pin.url && (
                              <a
                                href={pin.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 rounded hover:bg-black/10"
                                title="Open resource"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {pin.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => void archiveWorkspacePin(firebaseUser.uid, pin.id)}
                                className="p-1 rounded hover:bg-black/10"
                                title="Archive pin"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void deleteWorkspacePin(firebaseUser.uid, pin.id)}
                              className="p-1 rounded text-red-600 hover:bg-red-500/10"
                              title="Delete pin"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Private Real-Time Recovery Notes (Firestore) */}
          <div className="surface-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--accent-primary)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Private Cloud Notes
                </h2>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">Owner-only</span>
            </div>

            <form onSubmit={handleSaveRecoveryNote} className="space-y-2">
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                maxLength={160}
                placeholder="Note title (e.g. Sponsor call takeaways)"
                className="input-field w-full text-xs"
                disabled={!firebaseUser}
              />
              <textarea
                rows={3}
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                maxLength={4000}
                placeholder={
                  firebaseUser
                    ? 'Write a private recovery note synced via Firestore...'
                    : 'Sign in with Google to save private cloud notes...'
                }
                className="input-field w-full text-xs"
                disabled={!firebaseUser}
              />
              <button
                type="submit"
                disabled={!firebaseUser || savingNote || !noteTitle.trim() || !noteBody.trim()}
                className="btn-primary w-full py-2 text-xs font-semibold disabled:opacity-50"
              >
                {savingNote ? 'Saving...' : 'Save Private Cloud Note'}
              </button>
            </form>

            {firebaseUser && notes.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)] max-h-64 overflow-y-auto">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl border border-[var(--border-subtle)] space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div
                        className={`text-xs font-semibold ${
                          n.status === 'completed' ? 'line-through text-[var(--text-muted)]' : ''
                        }`}
                      >
                        {n.title}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {n.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void completeRecoveryNote(firebaseUser.uid, n.id)}
                            className="p-1 rounded text-[var(--accent-primary)] hover:bg-[var(--accent-soft)]"
                            title="Mark completed"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void deleteRecoveryNote(firebaseUser.uid, n.id)}
                          className="p-1 rounded text-red-600 hover:bg-red-500/10"
                          title="Delete note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap">
                      {n.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal for ALL Mutating & Destructive Workspace Actions */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="surface-card max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                Confirm {pendingConfirm.serviceLabel} Action
              </div>
              <h3
                id="workspace-confirm-title"
                className="font-serif-display text-xl font-semibold text-[var(--text-primary)]"
              >
                {pendingConfirm.title}
              </h3>
            </div>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {pendingConfirm.description}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={confirmRunning}
                onClick={() => setPendingConfirm(null)}
                className="btn-secondary px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmRunning}
                onClick={() => void executeConfirmedAction()}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white transition disabled:opacity-60 ${
                  pendingConfirm.destructive
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[var(--accent-primary)] hover:opacity-95'
                }`}
              >
                {confirmRunning ? 'Working...' : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
