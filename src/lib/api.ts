import type { ApiSeller, LocationOption, DuplicateInfo } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? '';
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
const FUNCTIONS_BASE = `${SUPABASE_URL}/functions/v1/api`;

class ApiRequestError extends Error {
  field: string | undefined;
  duplicates: DuplicateInfo[] | undefined;
  constructor(message: string, field?: string, duplicates?: DuplicateInfo[]) {
    super(message);
    this.field = field;
    this.duplicates = duplicates;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${FUNCTIONS_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ANON_KEY}`,
      ...(init.headers ?? {}),
    },
    ...init,
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const err = (body ?? {}) as { error?: string; field?: string; duplicates?: DuplicateInfo[] };
    throw new ApiRequestError(err.error ?? `Terjadi kesalahan (${res.status})`, err.field, err.duplicates);
  }
  return body as T;
}

export function getSellers(query: string): Promise<{ sellers: ApiSeller[] }> {
  return request(`/sellers?q=${encodeURIComponent(query)}`);
}

export function getLocations(): Promise<{ locations: LocationOption[] }> {
  return request('/locations');
}

export function checkDuplicates(awbNumbers: string[]): Promise<DuplicateCheckResponse> {
  return request('/packages/check-duplicates', { method: 'POST', body: JSON.stringify({ awb_numbers: awbNumbers }) });
}

export type DuplicateCheckResponse = { ok: boolean; duplicates: DuplicateInfo[] };

export function submitTransaction(payload: {
  location_id: number;
  mdp_name: string | null;
  seller: { seller_id?: number; seller_name: string; whatsapp_number: string; backup_phone: string | null; seller_address: string };
  awb_numbers: string[];
}): Promise<SubmitResponse> {
  return request('/transactions', { method: 'POST', body: JSON.stringify(payload) });
}

export type SubmitResponse = { ok: boolean; transaction_reference: string; total_packages: number };

export function adminLogin(username: string, password: string): Promise<{ ok: boolean; token: string }> {
  return request('/admin/login', { method: 'POST', body: JSON.stringify({ username, password }) });
}

export function getAdminSellers(token: string): Promise<{ sellers: ApiSeller[] }> {
  return request('/admin/sellers', { headers: { Authorization: `Bearer ${token}` } });
}

export type AdminPackageRow = {
  package_id: number;
  transaction_reference: string;
  location_name: string;
  location_type: 'DC_SENEN' | 'MDP';
  mdp_name: string | null;
  seller_name: string;
  whatsapp_number: string;
  backup_phone: string | null;
  seller_address: string;
  awb_number: string;
  scanned_at: string;
  submitted_at: string;
};

export function getAdminPackages(
  token: string,
  filters: { q?: string; location?: string; date_from?: string; date_to?: string } = {}
): Promise<{ rows: AdminPackageRow[] }> {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.location) params.set('location', filters.location);
  if (filters.date_from) params.set('date_from', filters.date_from);
  if (filters.date_to) params.set('date_to', filters.date_to);
  return request(`/admin/packages?${params.toString()}`, { headers: { Authorization: `Bearer ${token}` } });
}

export async function playBeep(): Promise<void> {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 1200;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // audio not available
  }
}
