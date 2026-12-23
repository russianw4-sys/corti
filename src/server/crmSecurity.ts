import dns from 'node:dns/promises';
import net from 'node:net';

export const CRM_WEBHOOK_PROVIDERS = [
  'raynet',
  'pipedrive',
  'hubspot',
  'pohoda',
  'custom',
] as const;

export type CrmWebhookProvider = (typeof CRM_WEBHOOK_PROVIDERS)[number];

export interface WebhookUrlValidationResult {
  readonly ok: boolean;
  readonly normalizedUrl?: string;
  readonly hostname?: string;
  readonly errorCs?: string;
}

const FORBIDDEN_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
  '0.0.0.0',
  '::1',
  '::',
]);

const FORBIDDEN_HEADER_NAMES = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'upgrade',
  'cookie',
  'set-cookie',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-real-ip',
]);

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = nums as [number, number, number, number];
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0) return true; // 192.0.0.0/24 / TEST-NET
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx);
  }
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIpv4(mapped);
    }
    return true;
  }
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fe90:') || ip.startsWith('fea0:') || ip.startsWith('feb0:')) {
      return true; // link-local IPv6
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) {
      return true; // ULA fc00::/7
    }
    if (ip.startsWith('ff')) {
      return true; // multicast
    }
    return false;
  }
  return true;
}

export function validateWebhookUrl(rawUrl: string): WebhookUrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, errorCs: 'Adresa webhooku nesmí být prázdná.' };
  }
  if (trimmed.length > 1000) {
    return { ok: false, errorCs: 'Adresa webhooku je příliš dlouhá (max 1000 znaků).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, errorCs: 'Neplatný formát URL adresy webhooku.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      errorCs: 'Externí CRM webhook musí používat zabezpečený protokol HTTPS (https://).',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      errorCs: 'URL webhooku nesmí obsahovat vložené přihlašovací údaje (user:pass@).',
    };
  }

  const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, errorCs: 'URL webhooku neobsahuje platný název hostitele.' };
  }

  if (
    FORBIDDEN_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    return {
      ok: false,
      errorCs: 'Interní a lokální adresy nejsou pro externí CRM webhook povoleny.',
    };
  }

  if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
    return {
      ok: false,
      errorCs: 'Privátní, loopback nebo link-local IP adresy nejsou povoleny.',
    };
  }

  // Odmítnout obfuskované celočíselné nebo hexadecimální IP hostitele bez teček
  if (!host.includes('.') && !host.includes(':')) {
    return {
      ok: false,
      errorCs: 'Hostitel webhooku musí být veřejná doména s tečkou (např. api.raynet.cz).',
    };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    hostname: host,
  };
}

export async function assertSafeOutboundDns(hostname: string): Promise<{ ok: boolean; errorCs?: string }> {
  if (net.isIP(hostname) !== 0) {
    return isPrivateOrReservedIp(hostname)
      ? { ok: false, errorCs: 'Cílová IP adresa je privátní nebo vyhrazená.' }
      : { ok: true };
  }
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      return { ok: false, errorCs: `Doménu „${hostname}“ se nepodařilo přeložit přes DNS.` };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          errorCs: `Doména „${hostname}“ se překládá na interní/privátní adresu a byla zablokována.`,
        };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, errorCs: `Nepodařilo se ověřit DNS záznam cíle „${hostname}“.` };
  }
}

export function sanitizeAuthHeaderName(rawName: unknown): string {
  if (typeof rawName !== 'string') return 'Authorization';
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.length > 64 || !/^[A-Za-z0-9-]+$/.test(trimmed)) {
    return 'Authorization';
  }
  if (FORBIDDEN_HEADER_NAMES.has(trimmed.toLowerCase())) {
    return 'Authorization';
  }
  return trimmed;
}

export function maskAuthToken(rawToken: string | null | undefined): {
  readonly hasAuthToken: boolean;
  readonly authTokenPreview: string;
} {
  const token = (rawToken ?? '').trim();
  if (!token) {
    return { hasAuthToken: false, authTokenPreview: '' };
  }
  if (token.length <= 6) {
    return { hasAuthToken: true, authTokenPreview: '••••••' };
  }
  return {
    hasAuthToken: true,
    authTokenPreview: `••••${token.slice(-4)}`,
  };
}

export interface CrmWebhookDispatchPayloadInput {
  readonly eventType: 'crm.test.ping' | 'crm.deal.sync' | 'crm.customer.sync';
  readonly provider: CrmWebhookProvider;
  readonly triggeredByEmail?: string;
  readonly customer?: {
    readonly id?: number;
    readonly name: string;
    readonly company: string;
    readonly ico: string;
    readonly dic: string;
    readonly email: string;
    readonly phone: string;
    readonly address: string;
    readonly customerType: string;
    readonly externalCrmId: string;
  } | null;
  readonly deal?: {
    readonly id?: number;
    readonly title: string;
    readonly stage: string;
    readonly cortizoSystemId: string;
    readonly normEdition: string;
    readonly quoteNumber: string;
    readonly valueExclVatCzk: number;
    readonly valueInclVatCzk: number;
    readonly marginPercent: number;
    readonly vatPercent: number;
    readonly currency: string;
    readonly jointCheckSummary: string;
    readonly productionReady: boolean;
    readonly externalDealId: string;
  } | null;
}

export function buildCrmWebhookPayload(input: CrmWebhookDispatchPayloadInput) {
  return {
    schemaVersion: 'cortizo-crm-webhook/v1',
    event: input.eventType,
    provider: input.provider,
    dispatchedAt: new Date().toISOString(),
    sourceApp: 'Cortizo CAD/CAM CZ',
    triggeredBy: input.triggeredByEmail ? input.triggeredByEmail.split('@')[0] : undefined,
    customer: input.customer ?? null,
    deal: input.deal ?? null,
  };
}
