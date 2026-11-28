import { CHAT_CONFIG_CONSOLE_URL } from './firebase';
import {
  buildCreateQuestionItemRequest,
  buildFormSetupBatchRequests,
  extractGoogleFormId,
  parseGoogleFormQuestions,
  parseGoogleFormResponses,
  type GoogleFormQuestionDraft,
  type ParsedFormQuestion,
  type ParsedFormResponse,
} from '../utils/googleFormsHelpers';

export type WorkspaceServiceKey =
  | 'drive'
  | 'sheets'
  | 'calendar'
  | 'docs'
  | 'chat'
  | 'tasks'
  | 'classroom'
  | 'forms';

export class WorkspaceApiError extends Error {
  status: number;
  service: WorkspaceServiceKey;
  isAuthExpired: boolean;
  isChatAppNotConfigured: boolean;
  isWorkspaceAccountRequired: boolean;
  consoleUrl?: string;

  constructor(
    message: string,
    opts: {
      status: number;
      service: WorkspaceServiceKey;
      isChatAppNotConfigured?: boolean;
      isWorkspaceAccountRequired?: boolean;
    }
  ) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = opts.status;
    this.service = opts.service;
    this.isAuthExpired = opts.status === 401;
    this.isChatAppNotConfigured = Boolean(opts.isChatAppNotConfigured);
    this.isWorkspaceAccountRequired = Boolean(opts.isWorkspaceAccountRequired);
    if (this.isChatAppNotConfigured) {
      this.consoleUrl = CHAT_CONFIG_CONSOLE_URL;
    }
  }
}

async function workspaceRequest<T>(
  service: WorkspaceServiceKey,
  accessToken: string,
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const rawMsg: string =
      json?.error?.message || json?.error_description || text || `Google ${service} request failed (${res.status})`;

    const isChatAppNotConfigured =
      service === 'chat' &&
      res.status === 404 &&
      rawMsg.toLowerCase().includes('chat app not found');

    const isWorkspaceAccountRequired =
      service === 'chat' &&
      (res.status === 403 || rawMsg.toLowerCase().includes('google workspace'));

    throw new WorkspaceApiError(rawMsg, {
      status: res.status,
      service,
      isChatAppNotConfigured,
      isWorkspaceAccountRequired,
    });
  }

  return (json ?? {}) as T;
}

// =========================================================
// 1. Google Drive API (v3)
// =========================================================
export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

export async function listDriveFiles(
  accessToken: string,
  query?: string,
  pageSize = 15
): Promise<DriveFileItem[]> {
  const qParts = ['trashed = false'];
  if (query && query.trim()) {
    const escaped = query.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)',
  });
  const data = await workspaceRequest<{ files?: DriveFileItem[] }>(
    'drive',
    accessToken,
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
}

export async function uploadTextFileToDrive(
  accessToken: string,
  name: string,
  content: string,
  mimeType = 'text/plain'
): Promise<DriveFileItem> {
  const boundary = 'dryground_boundary_' + Math.random().toString(36).slice(2);
  const metadata = JSON.stringify({ name, mimeType });
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  return workspaceRequest<DriveFileItem>(
    'drive',
    accessToken,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  await workspaceRequest(
    'drive',
    accessToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    }
  );
}

// =========================================================
// 2. Google Sheets API (v4)
// =========================================================
export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SpreadsheetDetail {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetNames: string[];
  activeSheet: string;
  rows: string[][];
}

export async function listSpreadsheets(accessToken: string): Promise<SpreadsheetSummary[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed = false",
    pageSize: '12',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });
  const data = await workspaceRequest<{ files?: SpreadsheetSummary[] }>(
    'sheets',
    accessToken,
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
}

export async function readSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  requestedTab?: string
): Promise<SpreadsheetDetail> {
  // Always fetch real tab names from metadata first — never hardcode 'Sheet1'
  const meta = await workspaceRequest<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    'sheets',
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`
  );

  const sheetNames = (meta.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);
  const activeSheet =
    requestedTab && sheetNames.includes(requestedTab)
      ? requestedTab
      : sheetNames[0] || 'Sheet1';

  const safeTab = `'${activeSheet.replace(/'/g, "''")}'!A1:H25`;
  const valuesRes = await workspaceRequest<{ values?: string[][] }>(
    'sheets',
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(safeTab)}`
  );

  return {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: meta.spreadsheetUrl,
    sheetNames,
    activeSheet,
    rows: valuesRes.values || [],
  };
}

export async function createRecoverySpreadsheet(
  accessToken: string,
  title: string,
  initialHeaders: string[],
  firstRow: string[]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string; sheetName: string }> {
  const sheetName = 'Recovery Log';
  const created = await workspaceRequest<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>('sheets', accessToken, 'https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: sheetName } }],
    }),
  });

  const range = `'${sheetName}'!A1:F2`;
  await workspaceRequest(
    'sheets',
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      created.spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [initialHeaders, firstRow] }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    title: created.properties?.title || title,
    sheetName,
  };
}

export async function appendSpreadsheetRow(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  values: string[]
): Promise<void> {
  const safeRange = `'${sheetName.replace(/'/g, "''")}'!A1`;
  await workspaceRequest(
    'sheets',
    accessToken,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(safeRange)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      body: JSON.stringify({ values: [values] }),
    }
  );
}

// =========================================================
// 3. Google Calendar API (v3)
// =========================================================
export interface CalendarEventItem {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 15
): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    timeMin: new Date().toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(maxResults),
  });
  const data = await workspaceRequest<{ items?: CalendarEventItem[] }>(
    'calendar',
    accessToken,
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`
  );
  return data.items || [];
}

export async function createCalendarEvent(
  accessToken: string,
  input: {
    summary: string;
    location?: string;
    description?: string;
    startIso: string;
    endIso: string;
  }
): Promise<CalendarEventItem> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';
  return workspaceRequest<CalendarEventItem>(
    'calendar',
    accessToken,
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: input.summary,
        location: input.location || undefined,
        description: input.description || undefined,
        start: { dateTime: input.startIso, timeZone },
        end: { dateTime: input.endIso, timeZone },
      }),
    }
  );
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  await workspaceRequest(
    'calendar',
    accessToken,
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' }
  );
}

// =========================================================
// 4. Google Docs API (v1)
// =========================================================
export interface GoogleDocSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GoogleDocContent {
  documentId: string;
  title: string;
  plainText: string;
  url: string;
}

export async function listGoogleDocs(accessToken: string): Promise<GoogleDocSummary[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.document' and trashed = false",
    pageSize: '12',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });
  const data = await workspaceRequest<{ files?: GoogleDocSummary[] }>(
    'docs',
    accessToken,
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
}

export async function readGoogleDoc(
  accessToken: string,
  documentId: string
): Promise<GoogleDocContent> {
  const docData = await workspaceRequest<{
    documentId: string;
    title: string;
    body?: {
      content?: Array<{
        paragraph?: {
          elements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    };
  }>('docs', accessToken, `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`);

  const chunks: string[] = [];
  for (const block of docData.body?.content || []) {
    for (const el of block.paragraph?.elements || []) {
      if (el.textRun?.content) chunks.push(el.textRun.content);
    }
  }

  return {
    documentId: docData.documentId,
    title: docData.title,
    plainText: chunks.join('').trim(),
    url: `https://docs.google.com/document/d/${docData.documentId}/edit`,
  };
}

export async function createGoogleDocWithText(
  accessToken: string,
  title: string,
  bodyText: string
): Promise<GoogleDocContent> {
  const created = await workspaceRequest<{ documentId: string; title: string }>(
    'docs',
    accessToken,
    'https://docs.googleapis.com/v1/documents',
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );

  if (bodyText.trim()) {
    await workspaceRequest(
      'docs',
      accessToken,
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: `${bodyText.trim()}\n`,
              },
            },
          ],
        }),
      }
    );
  }

  return {
    documentId: created.documentId,
    title: created.title,
    plainText: bodyText.trim(),
    url: `https://docs.google.com/document/d/${created.documentId}/edit`,
  };
}

// =========================================================
// 5. Google Tasks API (v1)
// =========================================================
export interface GoogleTaskList {
  id: string;
  title: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
}

export async function listTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const data = await workspaceRequest<{ items?: GoogleTaskList[] }>(
    'tasks',
    accessToken,
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists'
  );
  return data.items || [];
}

export async function listTasksInList(
  accessToken: string,
  taskListId = '@default'
): Promise<GoogleTaskItem[]> {
  const data = await workspaceRequest<{ items?: GoogleTaskItem[] }>(
    'tasks',
    accessToken,
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks?showCompleted=true&maxResults=25`
  );
  return data.items || [];
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  input: { title: string; notes?: string; dueDate?: string }
): Promise<GoogleTaskItem> {
  return workspaceRequest<GoogleTaskItem>(
    'tasks',
    accessToken,
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    {
      method: 'POST',
      body: JSON.stringify({
        title: input.title,
        notes: input.notes || undefined,
        due: input.dueDate ? new Date(`${input.dueDate}T12:00:00Z`).toISOString() : undefined,
      }),
    }
  );
}

export async function updateGoogleTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  completed: boolean
): Promise<GoogleTaskItem> {
  return workspaceRequest<GoogleTaskItem>(
    'tasks',
    accessToken,
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        status: completed ? 'completed' : 'needsAction',
        completed: completed ? new Date().toISOString() : null,
      }),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await workspaceRequest(
    'tasks',
    accessToken,
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    { method: 'DELETE' }
  );
}

// =========================================================
// 6. Google Chat API (v1)
// =========================================================
export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export interface GoogleChatMessage {
  name: string;
  text?: string;
  createTime?: string;
  sender?: { displayName?: string; name?: string };
}

export async function listChatSpaces(accessToken: string): Promise<GoogleChatSpace[]> {
  const data = await workspaceRequest<{ spaces?: GoogleChatSpace[] }>(
    'chat',
    accessToken,
    'https://chat.googleapis.com/v1/spaces?pageSize=20'
  );
  return data.spaces || [];
}

export async function listChatMessages(
  accessToken: string,
  spaceName: string
): Promise<GoogleChatMessage[]> {
  const data = await workspaceRequest<{ messages?: GoogleChatMessage[] }>(
    'chat',
    accessToken,
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=20`
  );
  return data.messages || [];
}

export async function sendChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<GoogleChatMessage> {
  return workspaceRequest<GoogleChatMessage>(
    'chat',
    accessToken,
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    }
  );
}

// =========================================================
// 7. Google Classroom API (v1)
// =========================================================
export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  courseState?: string;
  alternateLink?: string;
}

export interface ClassroomAnnouncement {
  id: string;
  text?: string;
  updateTime?: string;
  alternateLink?: string;
}

export async function listClassroomCourses(accessToken: string): Promise<ClassroomCourse[]> {
  const data = await workspaceRequest<{ courses?: ClassroomCourse[] }>(
    'classroom',
    accessToken,
    'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=20'
  );
  return data.courses || [];
}

export async function listClassroomAnnouncements(
  accessToken: string,
  courseId: string
): Promise<ClassroomAnnouncement[]> {
  const data = await workspaceRequest<{ announcements?: ClassroomAnnouncement[] }>(
    'classroom',
    accessToken,
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(
      courseId
    )}/announcements?pageSize=15`
  );
  return data.announcements || [];
}

export async function createClassroomAnnouncement(
  accessToken: string,
  courseId: string,
  text: string
): Promise<ClassroomAnnouncement> {
  return workspaceRequest<ClassroomAnnouncement>(
    'classroom',
    accessToken,
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/announcements`,
    {
      method: 'POST',
      body: JSON.stringify({
        text,
        state: 'PUBLISHED',
      }),
    }
  );
}

// =========================================================
// 8. Google Forms API (v1)
// =========================================================
export interface GoogleFormSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface GoogleFormDetail {
  formId: string;
  title: string;
  documentTitle?: string;
  description?: string;
  responderUri?: string;
  editUrl: string;
  questions: ParsedFormQuestion[];
}

export type { GoogleFormQuestionDraft, ParsedFormQuestion, ParsedFormResponse };

export async function listGoogleForms(accessToken: string): Promise<GoogleFormSummary[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.form' and trashed = false",
    pageSize: '15',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });
  const data = await workspaceRequest<{ files?: GoogleFormSummary[] }>(
    'forms',
    accessToken,
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
}

export async function readGoogleForm(
  accessToken: string,
  rawFormId: string
): Promise<GoogleFormDetail> {
  const cleanId = extractGoogleFormId(rawFormId);
  if (!cleanId) {
    throw new WorkspaceApiError('Please provide a valid Google Form ID or URL.', {
      status: 400,
      service: 'forms',
    });
  }
  const safeFormId = encodeURIComponent(cleanId);
  const raw = await workspaceRequest<{
    formId: string;
    info?: { title?: string; documentTitle?: string; description?: string };
    responderUri?: string;
    items?: unknown[];
  }>('forms', accessToken, `https://forms.googleapis.com/v1/forms/${safeFormId}`);

  return {
    formId: raw.formId,
    title: raw.info?.title || raw.info?.documentTitle || 'Untitled Google Form',
    documentTitle: raw.info?.documentTitle,
    description: raw.info?.description,
    responderUri: raw.responderUri,
    editUrl: `https://docs.google.com/forms/d/${encodeURIComponent(raw.formId)}/edit`,
    questions: parseGoogleFormQuestions(raw.items),
  };
}

export async function listGoogleFormResponses(
  accessToken: string,
  rawFormId: string,
  questions: ParsedFormQuestion[] = []
): Promise<ParsedFormResponse[]> {
  const cleanId = extractGoogleFormId(rawFormId);
  if (!cleanId) return [];
  const safeFormId = encodeURIComponent(cleanId);
  const data = await workspaceRequest<{ responses?: unknown[] }>(
    'forms',
    accessToken,
    `https://forms.googleapis.com/v1/forms/${safeFormId}/responses`
  );
  return parseGoogleFormResponses(data.responses, questions);
}

export async function createGoogleForm(
  accessToken: string,
  input: {
    title: string;
    description?: string;
    questions: GoogleFormQuestionDraft[];
  }
): Promise<GoogleFormDetail> {
  const cleanTitle = input.title.trim();
  const created = await workspaceRequest<{
    formId: string;
    info?: { title?: string; documentTitle?: string };
    responderUri?: string;
  }>('forms', accessToken, 'https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    body: JSON.stringify({
      info: {
        title: cleanTitle,
        documentTitle: cleanTitle,
      },
    }),
  });

  const requests = buildFormSetupBatchRequests(input.description, input.questions);
  if (requests.length > 0) {
    const safeFormId = encodeURIComponent(created.formId);
    await workspaceRequest(
      'forms',
      accessToken,
      `https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
  }

  return readGoogleForm(accessToken, created.formId);
}

export async function addQuestionToGoogleForm(
  accessToken: string,
  rawFormId: string,
  question: GoogleFormQuestionDraft,
  insertIndex: number
): Promise<GoogleFormDetail> {
  const cleanId = extractGoogleFormId(rawFormId);
  const safeFormId = encodeURIComponent(cleanId);
  await workspaceRequest(
    'forms',
    accessToken,
    `https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [buildCreateQuestionItemRequest(question, insertIndex)],
      }),
    }
  );
  return readGoogleForm(accessToken, cleanId);
}

