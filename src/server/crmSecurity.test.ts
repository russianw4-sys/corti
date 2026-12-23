import { describe, expect, it } from 'vitest';
import {
  buildCrmWebhookPayload,
  isPrivateOrReservedIp,
  maskAuthToken,
  sanitizeAuthHeaderName,
  validateWebhookUrl,
} from './crmSecurity';

describe('server/crmSecurity', () => {
  it('allows valid public HTTPS webhook URLs and normalizes them', () => {
    const res = validateWebhookUrl('https://app.raynet.cz/api/v2/webhook/cortizo');
    expect(res.ok).toBe(true);
    expect(res.hostname).toBe('app.raynet.cz');
    expect(res.normalizedUrl).toBe('https://app.raynet.cz/api/v2/webhook/cortizo');
  });

  it('blocks non-HTTPS URLs, embedded credentials, localhost, private IPv4 and metadata endpoints (SSRF guard)', () => {
    expect(validateWebhookUrl('').ok).toBe(false);
    expect(validateWebhookUrl('http://api.pipedrive.com/v1/deals').ok).toBe(false);
    expect(validateWebhookUrl('https://user:secret@api.hubspot.com/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://localhost:3000/api/sql/crm').ok).toBe(false);
    expect(validateWebhookUrl('https://crm.internal.local/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://127.0.0.1/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(validateWebhookUrl('https://10.0.0.5/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://192.168.1.10/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://172.16.4.2/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://[::1]/hook').ok).toBe(false);
    expect(validateWebhookUrl('https://2130706433/hook').ok).toBe(false);
  });

  it('detects private/reserved IPv4 and IPv6 addresses', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('100.64.12.1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('fd12:3456::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('217.31.204.10')).toBe(false);
  });

  it('masks auth tokens without leaking secret material and sanitizes header names', () => {
    expect(maskAuthToken('')).toEqual({ hasAuthToken: false, authTokenPreview: '' });
    expect(maskAuthToken('abc')).toEqual({ hasAuthToken: true, authTokenPreview: '••••••' });
    expect(maskAuthToken('Bearer super_secret_token_9876')).toEqual({
      hasAuthToken: true,
      authTokenPreview: '••••9876',
    });

    expect(sanitizeAuthHeaderName('X-API-Key')).toBe('X-API-Key');
    expect(sanitizeAuthHeaderName('Host')).toBe('Authorization');
    expect(sanitizeAuthHeaderName('Cookie')).toBe('Authorization');
    expect(sanitizeAuthHeaderName('Invalid\r\nHeader')).toBe('Authorization');
  });

  it('builds clean structured webhook payloads', () => {
    const payload = buildCrmWebhookPayload({
      eventType: 'crm.deal.sync',
      provider: 'raynet',
      triggeredByEmail: 'konstrukter@firma.cz',
      deal: {
        id: 12,
        title: 'Zimní zahrada Brno',
        stage: 'nabidka',
        cortizoSystemId: 'cor70',
        normEdition: 'ČSN 74 6077:2026',
        quoteNumber: 'NAB-2026-0042',
        valueExclVatCzk: 420000,
        valueInclVatCzk: 508200,
        marginPercent: 22,
        vatPercent: 21,
        currency: 'CZK',
        jointCheckSummary: 'Spára 16 mm vyhovuje',
        productionReady: false,
        externalDealId: 'RAY-991',
      },
    });
    expect(payload.schemaVersion).toBe('cortizo-crm-webhook/v1');
    expect(payload.provider).toBe('raynet');
    expect(payload.triggeredBy).toBe('konstrukter');
    expect(payload.deal?.quoteNumber).toBe('NAB-2026-0042');
  });
});
