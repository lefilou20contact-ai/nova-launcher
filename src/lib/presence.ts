const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const SESSION_KEY = 'nova-presence-session-v1';

export function isPresenceConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getSessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

function headers(extra: Record<string, string> = {}): HeadersInit {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

export async function sendPresenceHeartbeat(): Promise<void> {
  if (!isPresenceConfigured()) {
    throw new Error('Supabase n’est pas configuré.');
  }

  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/nova_heartbeat`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ p_session_id: getSessionId() })
  });

  if (!response.ok) {
    throw new Error(`Supabase heartbeat : HTTP ${response.status}`);
  }
}

export async function fetchActiveUsers(): Promise<number> {
  if (!isPresenceConfigured()) {
    throw new Error('Supabase n’est pas configuré.');
  }

  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/nova_active_users`, {
    method: 'POST',
    headers: headers(),
    body: '{}'
  });

  if (!response.ok) {
    throw new Error(`Supabase compteur : HTTP ${response.status}`);
  }

  const value: unknown = await response.json();
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Réponse du compteur Supabase invalide.');
  }

  return value;
}
