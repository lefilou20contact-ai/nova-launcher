const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const supabaseKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
const SESSION_KEY = 'nova-admin-session';

export type NovaAdmin = { email: string; role: 'owner' | 'admin'; added_at: string };
export type NovaSession = { access_token: string; refresh_token?: string; user: { email?: string } };

function ensureConfigured() {
  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('TON-PROJET') || supabaseKey.includes('TA_CLE')) {
    throw new Error('Supabase n’est pas configuré. Renseigne VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans les variables GitHub Actions.');
  }
}

function saveSession(session: NovaSession | null) {
  if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else sessionStorage.removeItem(SESSION_KEY);
}

export function readAdminSession(): NovaSession | null {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    return value ? JSON.parse(value) as NovaSession : null;
  } catch { return null; }
}

async function request(path: string, token?: string, body?: unknown) {
  ensureConfigured();
  const response = await fetch(`${supabaseUrl}${path}`, {
    method: 'POST',
    headers: {
      apikey: supabaseKey,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const message = typeof data === 'object' && data !== null && 'msg' in data ? String((data as {msg: unknown}).msg)
      : typeof data === 'object' && data !== null && 'message' in data ? String((data as {message: unknown}).message)
      : typeof data === 'string' ? data : `Erreur Supabase (${response.status}).`;
    throw new Error(message);
  }
  return data;
}

export async function signInAdmin(email: string, password: string) {
  const session = await request('/auth/v1/token?grant_type=password', undefined, { email, password }) as NovaSession;
  saveSession(session);
  return session;
}

export async function signUpAdmin(email: string, password: string) {
  const result = await request('/auth/v1/signup', undefined, { email, password }) as { access_token?: string; refresh_token?: string; user?: NovaSession['user'] };
  if (result.access_token && result.user) saveSession({ access_token: result.access_token, refresh_token: result.refresh_token, user: result.user });
  return result;
}

export function signOutAdmin() { saveSession(null); }

export async function getAdminRole(token: string): Promise<string | null> {
  return await request('/rest/v1/rpc/nova_my_role', token, {}) as string | null;
}

export async function listNovaAdmins(token: string): Promise<NovaAdmin[]> {
  return await request('/rest/v1/rpc/nova_list_admins', token, {}) as NovaAdmin[];
}

export async function inviteNovaAdmin(token: string, email: string): Promise<string> {
  return await request('/rest/v1/rpc/nova_invite_admin', token, { p_email: email }) as string;
}

export async function removeNovaAdmin(token: string, email: string): Promise<string> {
  return await request('/rest/v1/rpc/nova_remove_admin', token, { p_email: email }) as string;
}
