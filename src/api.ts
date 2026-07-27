import type { AppState, Comment, Event, Expense, Member, OcrResponse, Person, Settings, Settlement } from './types';

export class ApiError extends Error {
  status: number;
  code?: string;
  /** u /api/ocr server vrací jméno už uložené fotky i při chybě čtení */
  file?: string;
  constructor(message: string, status: number, code?: string, file?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.file = file;
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Server neodpovídá. Běží backend?', 0);
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* prázdná odpověď */
  }
  if (!res.ok) {
    throw new ApiError(json?.error ?? `Chyba serveru (${res.status})`, res.status, json?.code, json?.file);
  }
  return json as T;
}

export type Role = 'owner' | 'member' | 'none';

export interface Me {
  authRequired: boolean;
  authed: boolean;
  /** owner = majitel aplikace, member = kamarád s pozvánkou */
  role: Role;
  ocrConfigured: boolean;
  person?: { id: string; name: string; color: string; photo?: string };
}

export interface ActivityEntry {
  id: string;
  ts: string;
  actorName: string;
  actorPersonId: string | null;
  action: string;
  subject: string;
  eventId?: string;
  eventName?: string;
  expenseId?: string;
  changes?: { field: string; from: string; to: string }[];
}

export interface Device {
  id: string;
  personId: string;
  label: string;
  createdAt: string;
  lastSeenAt: string;
}

export const api = {
  me: () => request<Me>('GET', '/api/me'),
  login: (password: string) => request<{ ok: boolean }>('POST', '/api/login', { password }),
  logout: () => request<{ ok: boolean }>('POST', '/api/logout'),

  /** Vykoupí osobní pozvánku a přihlásí tohle zařízení. */
  join: (token: string) =>
    request<{ ok: boolean; person: { id: string; name: string; color: string; photo?: string } }>('POST', '/api/join', { token }),
  /** Vytvoří pozvánku – token se vrací jen jednou, pak už ho nejde zobrazit. */
  createInvite: (personId: string) =>
    request<{ token: string; expiresAt: string; person: { id: string; name: string } }>(
      'POST',
      `/api/people/${personId}/invite`,
    ),
  revokeInvite: (personId: string) =>
    request<{ revoked: number }>('DELETE', `/api/people/${personId}/invite`),
  devices: () =>
    request<{ devices: Device[]; stats: { devices: number; people: number; pendingInvites: number } }>(
      'GET',
      '/api/devices',
    ),
  removeDevice: (id: string) => request<{ ok: boolean }>('DELETE', `/api/devices/${id}`),
  revokeAllDevices: () => request<{ epoch: number }>('POST', '/api/devices/revoke-all'),
  state: () => request<AppState>('GET', '/api/state'),

  createEvent: (data: {
    name: string;
    emoji: string;
    currency: string;
    place?: string;
    startDate?: string;
    endDate?: string;
  }) => request<Event>('POST', '/api/events', data),
  updateEvent: (
    id: string,
    data: Partial<Pick<Event, 'name' | 'emoji' | 'currency' | 'place' | 'startDate' | 'endDate' | 'note' | 'archived'>>,
  ) => request<Event>('PATCH', `/api/events/${id}`, data),
  deleteEvent: (id: string) => request<{ ok: boolean }>('DELETE', `/api/events/${id}`),

  addMember: (
    eventId: string,
    data: { name?: string; bankAccount?: string; color?: string; personId?: string; saveToDirectory?: boolean },
  ) => request<Member>('POST', `/api/events/${eventId}/members`, data),
  updateMember: (eventId: string, memberId: string, data: { name?: string; bankAccount?: string; photo?: string }) =>
    request<Member>('PATCH', `/api/events/${eventId}/members/${memberId}`, data),
  deleteMember: (eventId: string, memberId: string) =>
    request<{ ok: boolean }>('DELETE', `/api/events/${eventId}/members/${memberId}`),

  addExpense: (eventId: string, data: Omit<Expense, 'id' | 'createdAt'>) =>
    request<Expense>('POST', `/api/events/${eventId}/expenses`, data),
  updateExpense: (eventId: string, expenseId: string, data: Omit<Expense, 'id' | 'createdAt'>) =>
    request<Expense>('PUT', `/api/events/${eventId}/expenses/${expenseId}`, data),
  deleteExpense: (eventId: string, expenseId: string) =>
    request<{ ok: boolean }>('DELETE', `/api/events/${eventId}/expenses/${expenseId}`),

  ocr: (imageDataUrl: string) => request<OcrResponse>('POST', '/api/ocr', { image: imageDataUrl }),
  upload: (imageDataUrl: string) => request<{ file: string }>('POST', '/api/upload', { image: imageDataUrl }),

  /** Kurzy ČNB k datu (server cachuje; při výpadku vrátí záložní kurzovník). */
  rates: (date: string) =>
    request<{ source: 'cnb' | 'fallback'; requested: string; validFor: string | null; rates: Record<string, number> }>(
      'GET',
      `/api/rates?date=${encodeURIComponent(date)}`,
    ),

  // ---- zaznamenané platby ----
  addSettlement: (
    eventId: string,
    data: { fromId: string; toId: string; amount: number; date?: string; note?: string },
  ) => request<Settlement>('POST', `/api/events/${eventId}/settlements`, data),
  deleteSettlement: (eventId: string, id: string) =>
    request<{ ok: boolean }>('DELETE', `/api/events/${eventId}/settlements/${id}`),

  // ---- komentáře ----
  addComment: (eventId: string, expenseId: string, text: string) =>
    request<Comment>('POST', `/api/events/${eventId}/expenses/${expenseId}/comments`, { text }),
  deleteComment: (eventId: string, expenseId: string, commentId: string) =>
    request<{ ok: boolean }>('DELETE', `/api/events/${eventId}/expenses/${expenseId}/comments/${commentId}`),

  /** Historie změn – bez eventId vrací dění napříč akcemi. */
  activity: (eventId?: string, expenseId?: string) => {
    const q = new URLSearchParams();
    if (eventId) q.set('eventId', eventId);
    if (expenseId) q.set('expenseId', expenseId);
    const qs = q.toString();
    return request<{ entries: ActivityEntry[] }>('GET', qs ? `/api/activity?${qs}` : '/api/activity');
  },

  // ---- adresář lidí ----
  addPerson: (data: { name: string; bankAccount?: string; color?: string; note?: string; photo?: string }) =>
    request<Person>('POST', '/api/people', data),
  updatePerson: (
    id: string,
    data: { name?: string; bankAccount?: string; note?: string; photo?: string; applyToEvents?: boolean },
  ) => request<{ person: Person; updatedMembers: number }>('PATCH', `/api/people/${id}`, data),
  deletePerson: (id: string, force = false) =>
    request<{ ok: boolean }>('DELETE', `/api/people/${id}`, { force }),

  // ---- nastavení ----
  updateSettings: (data: Omit<Partial<Settings>, 'meId'> & { meId?: string | null }) =>
    request<Settings>('PATCH', '/api/settings', data),

  // ---- správa dat ----
  storage: () => request<StorageInfo>('GET', '/api/storage'),
  cleanupUploads: () => request<{ removed: number; failed: number }>('POST', '/api/storage/cleanup'),
  importData: (data: unknown) =>
    request<{ events: number; people: number }>('POST', '/api/import', { data }),
  wipe: (confirm: string) => request<{ ok: boolean }>('POST', '/api/wipe', { confirm }),
};

export interface StorageInfo {
  events: number;
  expenses: number;
  people: number;
  dataBytes: number;
  uploadsBytes: number;
  orphanCount: number;
  orphanBytes: number;
}
