import type { UserRole } from '../utils/recoveryLogic';

let currentTokenGetter: (() => Promise<string | null>) | null = null;
let currentDemoRole: UserRole | null = null;

export function configureApiAuth(
  tokenGetter: (() => Promise<string | null>) | null,
  demoRole: UserRole | null
) {
  currentTokenGetter = tokenGetter;
  currentDemoRole = demoRole;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (currentTokenGetter) {
    const token = await currentTokenGetter();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      return headers;
    }
  }
  if (currentDemoRole) {
    headers['x-demo-role'] = currentDemoRole;
  }
  return headers;
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authHeaders,
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const body = await res.json().catch(() => null);
      if (body?.error) errMsg = body.error;
    }
    throw new Error(errMsg);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export async function downloadSignedPacket(documentId: number, userId?: number): Promise<void> {
  const authHeaders = await getAuthHeaders();
  const query = userId ? `?userId=${userId}` : '';
  const res = await fetch(`/api/documents/${documentId}/signed-packet${query}`, {
    headers: authHeaders,
  });
  if (!res.ok) {
    throw new Error('Could not generate signed PDF packet.');
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `DryGround-Signed-Packet-${documentId}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

export async function downloadStaffReportCsv(
  type: 'combined' | 'activity' | 'attendance' = 'combined',
  houseId?: number | null
): Promise<string> {
  const authHeaders = await getAuthHeaders();
  const params = new URLSearchParams({ type });
  if (houseId) params.set('houseId', String(houseId));
  const res = await fetch(`/api/reports/export.csv?${params.toString()}`, {
    headers: authHeaders,
  });
  if (!res.ok) {
    let errMsg = `CSV export failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) errMsg = body.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(errMsg);
  }
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const fileName = match?.[1] || `dry-ground-${type}-report.csv`;

  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
  return fileName;
}

