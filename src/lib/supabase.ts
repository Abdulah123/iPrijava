import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { EnvIntegrationConfig } from '../types/iprijava';

export const PRODUCTION_APP_URL = 'https://iprijava.site';
export const PASSWORD_RESET_REDIRECT_URL = `${PRODUCTION_APP_URL}/reset-password`;

export function getPasswordResetRedirectUrl(): string {
  if (typeof window !== 'undefined') {
    const { hostname, origin } = window.location;
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.run.app')
    ) {
      return `${origin}/reset-password`;
    }
  }
  return PASSWORD_RESET_REDIRECT_URL;
}

export interface RecoveryUrlSnapshot {
  pathname: string;
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  hasImplicitRecoveryToken: boolean;
  errorDescription: string | null;
}

export function readRecoveryUrlSnapshot(): RecoveryUrlSnapshot {
  if (typeof window === 'undefined') {
    return {
      pathname: '',
      code: null,
      tokenHash: null,
      type: null,
      hasImplicitRecoveryToken: false,
      errorDescription: null,
    };
  }
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const type = searchParams.get('type') || hashParams.get('type');
  const accessToken = hashParams.get('access_token');
  const errorDescription =
    hashParams.get('error_description') ||
    searchParams.get('error_description') ||
    hashParams.get('error') ||
    searchParams.get('error');

  return {
    pathname: window.location.pathname,
    code: searchParams.get('code'),
    tokenHash: searchParams.get('token_hash') || searchParams.get('token'),
    type,
    hasImplicitRecoveryToken: Boolean(accessToken && type === 'recovery'),
    errorDescription,
  };
}

export const initialRecoveryUrlSnapshot: RecoveryUrlSnapshot = readRecoveryUrlSnapshot();

export function isRecoveryCallbackUrl(snapshot: RecoveryUrlSnapshot = initialRecoveryUrlSnapshot): boolean {
  return Boolean(
    snapshot.hasImplicitRecoveryToken ||
      snapshot.code ||
      (snapshot.tokenHash && snapshot.type === 'recovery') ||
      snapshot.errorDescription
  );
}

export function clearInitialRecoveryUrlSnapshot(): void {
  initialRecoveryUrlSnapshot.code = null;
  initialRecoveryUrlSnapshot.tokenHash = null;
  initialRecoveryUrlSnapshot.type = null;
  initialRecoveryUrlSnapshot.hasImplicitRecoveryToken = false;
  initialRecoveryUrlSnapshot.errorDescription = null;
}

const CONFIG_STORAGE_KEY = 'iprijava_integration_config_v1';
const DEFAULT_N8N_WEBHOOK_URL =
  'https://sequel-duchess-usage.ngrok-free.dev/webhook/iprijava-chat';
const LEGACY_N8N_WEBHOOK_URLS = new Set([
  'https://nonfortuitous-delila-overwary.ngrok-free.dev/webhook/iprijava',
  'https://nonfortuitous-delila-overwary.ngrok-free.dev/webhook-test/iprijava',
  'https://nonfortuitous-delila-overwary.ngrok-free.dev/webhook-test/iprijava-chat',
  'https://sequel-duchess-usage.ngrok-free.dev/webhook-test/iprijava',
  'https://sequel-duchess-usage.ngrok-free.dev/webhook-test/iprijava-chat',
  'https://sequel-duchess-usage.ngrok-free.dev/webhook/iprijava',
  'https://your-n8n-instance.example.com/webhook/iprijava-chat',
]);

export function resolveN8nWebhookUrl(candidate?: string | null): string {
  const trimmed = (candidate ?? '').trim().replace(/\/+$/, '');
  if (
    !trimmed ||
    LEGACY_N8N_WEBHOOK_URLS.has(trimmed) ||
    trimmed.includes('your-n8n-instance.example.com') ||
    trimmed.includes('nonfortuitous-delila-overwary.ngrok-free.dev') ||
    trimmed.startsWith('https://sequel-duchess-usage.ngrok-free.dev/webhook-test/')
  ) {
    return DEFAULT_N8N_WEBHOOK_URL;
  }
  return trimmed;
}

export function resolveN8nChatHistoryUrl(chatWebhookUrl?: string | null): string {
  const resolvedChatUrl = resolveN8nWebhookUrl(chatWebhookUrl);
  if (/\/iprijava-chat\/?$/i.test(resolvedChatUrl)) {
    return resolvedChatUrl.replace(/\/iprijava-chat\/?$/i, '/iprijava-chat-history');
  }
  try {
    const parsed = new URL(resolvedChatUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      segments[segments.length - 1] = 'iprijava-chat-history';
      parsed.pathname = `/${segments.join('/')}`;
      return parsed.toString();
    }
    parsed.pathname = '/webhook/iprijava-chat-history';
    return parsed.toString();
  } catch {
    return 'https://sequel-duchess-usage.ngrok-free.dev/webhook/iprijava-chat-history';
  }
}

export function resolveN8nStatutoryPdfUrl(chatWebhookUrl?: string | null): string {
  const resolvedChatUrl = resolveN8nWebhookUrl(chatWebhookUrl);
  if (/\/iprijava-chat\/?$/i.test(resolvedChatUrl)) {
    return resolvedChatUrl.replace(/\/iprijava-chat\/?$/i, '/iprijava-statutory-pdf');
  }
  try {
    const parsed = new URL(resolvedChatUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      segments[segments.length - 1] = 'iprijava-statutory-pdf';
      parsed.pathname = `/${segments.join('/')}`;
      return parsed.toString();
    }
    parsed.pathname = '/webhook/iprijava-statutory-pdf';
    return parsed.toString();
  } catch {
    return 'https://sequel-duchess-usage.ngrok-free.dev/webhook/iprijava-statutory-pdf';
  }
}

const DEFAULT_SUPABASE_URL = 'https://zcpgoljxmdjnvunppnci.supabase.co';
let hasLoggedMissingSupabaseConfig = false;

function pickNonEmptyEnv(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return '';
}

function getEnvSupabaseUrl(): string {
  const candidate = pickNonEmptyEnv(
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_SUPABASE_URL
      : undefined,
    typeof process !== 'undefined' && process.env
      ? process.env.VITE_SUPABASE_URL
      : undefined,
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.NEXT_PUBLIC_SUPABASE_URL
      : undefined,
    typeof process !== 'undefined' && process.env
      ? process.env.NEXT_PUBLIC_SUPABASE_URL
      : undefined
  );
  if (candidate && !candidate.includes('your-project.supabase.co')) {
    return candidate.replace(/\/+$/, '');
  }
  return DEFAULT_SUPABASE_URL;
}

function getEnvSupabaseAnonKey(): string {
  return pickNonEmptyEnv(
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_SUPABASE_ANON_KEY
      : undefined,
    typeof process !== 'undefined' && process.env
      ? process.env.VITE_SUPABASE_ANON_KEY
      : undefined,
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      : undefined,
    typeof process !== 'undefined' && process.env
      ? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      : undefined
  );
}

function getEnvN8nWebhookUrl(): string {
  return resolveN8nWebhookUrl(
    pickNonEmptyEnv(
      typeof import.meta !== 'undefined' && import.meta.env
        ? import.meta.env.VITE_N8N_WEBHOOK_URL
        : undefined,
      typeof process !== 'undefined' && process.env
        ? process.env.VITE_N8N_WEBHOOK_URL
        : undefined,
      typeof import.meta !== 'undefined' && import.meta.env
        ? import.meta.env.NEXT_PUBLIC_N8N_WEBHOOK_URL
        : undefined,
      typeof process !== 'undefined' && process.env
        ? process.env.NEXT_PUBLIC_N8N_WEBHOOK_URL
        : undefined
    )
  );
}

export function getEnvConfig(): EnvIntegrationConfig {
  const envSupabaseUrl = getEnvSupabaseUrl();
  const envSupabaseAnonKey = getEnvSupabaseAnonKey();
  const envN8nWebhookUrl = getEnvN8nWebhookUrl();

  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EnvIntegrationConfig>;
      const rawStoredUrl =
        typeof parsed.supabaseUrl === 'string' ? parsed.supabaseUrl.trim().replace(/\/+$/, '') : '';
      const storedUrl =
        rawStoredUrl && !rawStoredUrl.includes('your-project.supabase.co') ? rawStoredUrl : '';
      const storedKey =
        typeof parsed.supabaseAnonKey === 'string' ? parsed.supabaseAnonKey.trim() : '';
      return {
        supabaseUrl: storedUrl || envSupabaseUrl,
        supabaseAnonKey: storedKey || envSupabaseAnonKey,
        n8nWebhookUrl: parsed.n8nWebhookUrl
          ? resolveN8nWebhookUrl(parsed.n8nWebhookUrl)
          : envN8nWebhookUrl,
      };
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    supabaseUrl: envSupabaseUrl,
    supabaseAnonKey: envSupabaseAnonKey,
    n8nWebhookUrl: envN8nWebhookUrl,
  };
}

export function saveEnvConfig(config: EnvIntegrationConfig): void {
  try {
    hasLoggedMissingSupabaseConfig = false;
    const normalizedConfig: EnvIntegrationConfig = {
      supabaseUrl: config.supabaseUrl.trim(),
      supabaseAnonKey: config.supabaseAnonKey.trim(),
      n8nWebhookUrl: resolveN8nWebhookUrl(config.n8nWebhookUrl),
    };
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalizedConfig));
  } catch {
    // Ignore storage write errors
  }
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSupabaseConfigured(config = getEnvConfig()): boolean {
  return Boolean(
    config.supabaseUrl &&
      config.supabaseAnonKey &&
      isValidHttpUrl(config.supabaseUrl) &&
      !config.supabaseUrl.includes('your-project.supabase.co') &&
      !config.supabaseAnonKey.includes('your-supabase-anon-key')
  );
}

function logMissingSupabaseConfig(config: EnvIntegrationConfig): void {
  if (hasLoggedMissingSupabaseConfig) return;
  hasLoggedMissingSupabaseConfig = true;
  const missingUrl =
    !config.supabaseUrl ||
    !isValidHttpUrl(config.supabaseUrl) ||
    config.supabaseUrl.includes('your-project.supabase.co');
  const missingKey =
    !config.supabaseAnonKey || config.supabaseAnonKey.includes('your-supabase-anon-key');
  console.warn(
    `[iPrijava] Supabase client is not initialized (${
      missingUrl && missingKey
        ? 'missing supabaseUrl and supabaseAnonKey'
        : missingUrl
        ? 'missing or invalid supabaseUrl'
        : 'missing or invalid supabaseAnonKey'
    }). Checked import.meta.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_URL, import.meta.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_URL, and saved configuration.`
  );
}

export function isN8nConfigured(config = getEnvConfig()): boolean {
  return Boolean(
    config.n8nWebhookUrl &&
      isValidHttpUrl(config.n8nWebhookUrl) &&
      !config.n8nWebhookUrl.includes('your-n8n-instance.example.com')
  );
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getEnvConfig();
  if (!isSupabaseConfigured(cfg)) {
    logMissingSupabaseConfig(cfg);
    return null;
  }
  hasLoggedMissingSupabaseConfig = false;
  const key = `${cfg.supabaseUrl}::${cfg.supabaseAnonKey}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        storageKey: 'iprijava-supabase-auth',
      },
    });
    cachedKey = key;
  }
  return cachedClient;
}

const noopStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

let cachedIsolatedClient: SupabaseClient | null = null;
let cachedIsolatedKey = '';

export function createIsolatedSupabaseClient(): SupabaseClient | null {
  const cfg = getEnvConfig();
  if (!isSupabaseConfigured(cfg)) {
    logMissingSupabaseConfig(cfg);
    return null;
  }
  hasLoggedMissingSupabaseConfig = false;
  const key = `${cfg.supabaseUrl}::${cfg.supabaseAnonKey}`;
  if (!cachedIsolatedClient || cachedIsolatedKey !== key) {
    cachedIsolatedClient = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        storageKey: 'iprijava-isolated-provision-auth',
        storage: noopStorage,
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedIsolatedKey = key;
  }
  return cachedIsolatedClient;
}

