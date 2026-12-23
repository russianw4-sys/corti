import { describe, expect, it } from 'vitest';
import {
  canDealMoveToStage,
  computeCrmPipelineStats,
  exportCrmDealsToCsv,
  validateCzechIco,
  type CrmActivityRecord,
  type CrmCustomerRecord,
  type CrmDealRecord,
} from './crmModel';

describe('app/crm/crmModel', () => {
  it('validates Czech IČO with modulo 11 checksum and allows empty optional IČO', () => {
    expect(validateCzechIco('')).toEqual({ valid: true, normalized: '' });
    // Platné české IČO: 00006947 (Český statistický úřad / standardní mod 11)
    expect(validateCzechIco('00006947')).toEqual({ valid: true, normalized: '00006947' });
    // Platné s mezerami
    expect(validateCzechIco('270 82 440')).toEqual({ valid: true, normalized: '27082440' });
    // Neplatný součet
    expect(validateCzechIco('12345678').valid).toBe(false);
    // Krátké IČO
    expect(validateCzechIco('12345').valid).toBe(false);
  });

  it('computes active pipeline totals, stage counts, and overdue activities', () => {
    const deals: CrmDealRecord[] = [
      {
        id: 1,
        customerId: 1,
        title: 'Zimní zahrada Praha',
        stage: 'nabidka',
        cortizoSystemId: 'cor70',
        normEdition: 'ČSN 74 6077:2026',
        quoteNumber: 'NAB-1',
        valueExclVatCzk: 300000,
        valueInclVatCzk: 363000,
        marginPercent: 22,
        vatPercent: 21,
        currency: 'CZK',
        expectedCloseDate: '2026-12-30',
        paramsJson: '{}',
        jointCheckSummary: 'OK',
        productionReady: false,
        externalDealId: '',
        notes: '',
        createdAt: '2026-12-01',
        updatedAt: '2026-12-10',
      },
      {
        id: 2,
        customerId: 1,
        title: 'Posuvná stěna Brno',
        stage: 'vyroba',
        cortizoSystemId: 'cor4200',
        normEdition: 'ČSN 74 6077:2026',
        quoteNumber: 'NAB-2',
        valueExclVatCzk: 500000,
        valueInclVatCzk: 605000,
        marginPercent: 24,
        vatPercent: 21,
        currency: 'CZK',
        expectedCloseDate: '2026-12-28',
        paramsJson: '{}',
        jointCheckSummary: 'OK',
        productionReady: true,
        externalDealId: '',
        notes: '',
        createdAt: '2026-12-02',
        updatedAt: '2026-12-12',
      },
      {
        id: 3,
        customerId: null,
        title: 'Zrušená poptávka',
        stage: 'zamitnuto',
        cortizoSystemId: 'cor60',
        normEdition: '',
        quoteNumber: '',
        valueExclVatCzk: 999999,
        valueInclVatCzk: 1209999,
        marginPercent: 20,
        vatPercent: 21,
        currency: 'CZK',
        expectedCloseDate: '',
        paramsJson: '{}',
        jointCheckSummary: '',
        productionReady: false,
        externalDealId: '',
        notes: '',
        createdAt: '2026-12-03',
        updatedAt: '2026-12-04',
      },
    ];

    const activities: CrmActivityRecord[] = [
      {
        id: 1,
        customerId: 1,
        dealId: 1,
        kind: 'survey',
        summary: 'Laserové zaměření stavby',
        dueDate: '2026-12-10',
        completed: false,
        createdAt: '2026-12-01',
      },
      {
        id: 2,
        customerId: 1,
        dealId: 2,
        kind: 'quote',
        summary: 'Odeslána finální nabídka',
        dueDate: '2026-12-05',
        completed: true,
        createdAt: '2026-12-01',
      },
    ];

    const stats = computeCrmPipelineStats(deals, activities, '2026-12-23');
    expect(stats.totalDeals).toBe(3);
    expect(stats.activeDealsCount).toBe(2);
    expect(stats.activePipelineExclVatCzk).toBe(800000);
    expect(stats.productionDealsCount).toBe(1);
    expect(stats.openActivitiesCount).toBe(1);
    expect(stats.overdueActivitiesCount).toBe(1);
    expect(stats.byStage.vyroba.exclVatCzk).toBe(500000);
  });

  it('blocks moving a deal into production stage (vyroba) when Cortizo/ČSN verification fails', () => {
    expect(
      canDealMoveToStage('vyroba', {
        allowed: false,
        outputKind: 'manufacturing_release',
        outputLabelCs: 'Uvolnění do výroby (MRP)',
        systemId: 'cor70',
        systemNameCs: 'COR 70',
        verificationStatus: 'neovereno',
        blockedOutputs: ['manufacturing_release'],
        missingItems: ['catalog.page'],
        reasonsCs: ['Chybí ověření katalogu COR 70.'],
        messageCs: 'Chybí ověření katalogu COR 70.',
      }),
    ).toEqual({
      allowed: false,
      blockerReasonCs: 'Chybí ověření katalogu COR 70.',
    });

    expect(canDealMoveToStage('nabidka', null)).toEqual({ allowed: true });
    expect(
      canDealMoveToStage('vyroba', {
        allowed: true,
        outputKind: 'manufacturing_release',
        outputLabelCs: 'Uvolnění do výroby (MRP)',
        systemId: 'cor70',
        systemNameCs: 'COR 70',
        verificationStatus: 'overeno',
        blockedOutputs: [],
        missingItems: [],
        reasonsCs: [],
        messageCs: 'OK',
      }),
    ).toEqual({ allowed: true });
  });

  it('escapes formula injection cleanly in CSV export', () => {
    const customers: CrmCustomerRecord[] = [
      {
        id: 1,
        name: '=CMD()|Jan Novák',
        company: 'Alu Stavby s.r.o.',
        ico: '27082440',
        dic: 'CZ27082440',
        email: 'jan@alustavby.cz',
        phone: '+420777123456',
        address: 'Brno',
        customerType: 'b2b',
        externalCrmId: '',
        notes: '',
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];
    const deals: CrmDealRecord[] = [
      {
        id: 7,
        customerId: 1,
        title: '+HYPERLINK("evil")',
        stage: 'nabidka',
        cortizoSystemId: 'cor70',
        normEdition: 'ČSN 74 6077:2026',
        quoteNumber: 'NAB-2026-0007',
        valueExclVatCzk: 250000,
        valueInclVatCzk: 302500,
        marginPercent: 22,
        vatPercent: 21,
        currency: 'CZK',
        expectedCloseDate: '',
        paramsJson: '{}',
        jointCheckSummary: 'OK',
        productionReady: false,
        externalDealId: '',
        notes: '',
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];
    const csv = exportCrmDealsToCsv(deals, customers);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD()|Jan Novák");
    expect(csv).toContain("'+HYPERLINK");
  });
});
