import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Cloud,
  Download,
  FileText,
  Filter,
  Link2,
  LogIn,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import type { WinterGardenParams } from '../../render/FusionSceneManager';
import { auth, signInWithGoogle } from '../firebase/firebaseClient';
import {
  CRM_ACTIVITY_KINDS,
  CRM_ACTIVITY_KIND_LABELS,
  CRM_CUSTOMER_TYPES,
  CRM_CUSTOMER_TYPE_LABELS,
  CRM_EXTERNAL_PROVIDERS,
  CRM_PROVIDER_LABELS,
  CRM_STAGE_META,
  CRM_STAGE_ORDER,
  computeCrmPipelineStats,
  exportCrmDealsToCsv,
  validateCzechIco,
  type CrmActivityKind,
  type CrmCustomerRecord,
  type CrmCustomerType,
  type CrmDealRecord,
  type CrmDealStage,
  type CrmExternalProvider,
} from '../crm/crmModel';
import { useCrmStore } from '../stores/crmStore';
import { useVerifiedCatalogStore } from '../stores/verifiedCatalogStore';
import { evaluateAppProductionOutput } from '../cortizoProductionGuard';
import { calculateCommercialQuoteBreakdown, formatQuoteMoney } from './CommercialQuoteModal';
import type { CompanyPricingConfig, QuoteCurrency } from '../firebase/schemaConstraints';

export type CrmModalTab = 'pipeline' | 'customers' | 'activities' | 'webhook';

export interface CrmModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly initialTab?: CrmModalTab;
  readonly currentParams: WinterGardenParams;
  readonly projectName: string;
  readonly clientName: string;
  readonly marginPercent: number;
  readonly vatPercent: number;
  readonly currency: QuoteCurrency;
  readonly companyPricing: CompanyPricingConfig;
  readonly onLoadDealIntoCad: (input: {
    readonly projectName: string;
    readonly clientName: string;
    readonly params: WinterGardenParams;
    readonly marginPercent: number;
    readonly vatPercent: number;
    readonly currency: QuoteCurrency;
  }) => void;
  readonly onSelectActiveClient: (clientName: string, customerId: number | null) => void;
  readonly onOpenQuoteModal: () => void;
  readonly onOpenCatalogVerification: (systemId?: string) => void;
}

function formatCzk(val: number): string {
  return new Intl.NumberFormat('cs-CZ', {
    style: 'currency',
    currency: 'CZK',
    maximumFractionDigits: 0,
  }).format(val);
}

export function CrmModal({
  isOpen,
  onClose,
  initialTab = 'pipeline',
  currentParams,
  projectName,
  clientName,
  marginPercent,
  vatPercent,
  currency,
  companyPricing,
  onLoadDealIntoCad,
  onSelectActiveClient,
  onOpenQuoteModal,
  onOpenCatalogVerification,
}: CrmModalProps) {
  const customers = useCrmStore((s) => s.customers);
  const deals = useCrmStore((s) => s.deals);
  const activities = useCrmStore((s) => s.activities);
  const webhookConfig = useCrmStore((s) => s.webhookConfig);
  const activeCustomerId = useCrmStore((s) => s.activeCustomerId);
  const activeDealId = useCrmStore((s) => s.activeDealId);
  const syncStatus = useCrmStore((s) => s.syncStatus);
  const lastSyncError = useCrmStore((s) => s.lastSyncError);
  const lastSyncedAt = useCrmStore((s) => s.lastSyncedAt);

  const loadFromSql = useCrmStore((s) => s.loadFromSql);
  const setActiveCustomerId = useCrmStore((s) => s.setActiveCustomerId);
  const setActiveDealId = useCrmStore((s) => s.setActiveDealId);
  const upsertCustomer = useCrmStore((s) => s.upsertCustomer);
  const removeCustomer = useCrmStore((s) => s.removeCustomer);
  const upsertDeal = useCrmStore((s) => s.upsertDeal);
  const moveDealStage = useCrmStore((s) => s.moveDealStage);
  const removeDeal = useCrmStore((s) => s.removeDeal);
  const addActivity = useCrmStore((s) => s.addActivity);
  const toggleActivityCompleted = useCrmStore((s) => s.toggleActivityCompleted);
  const removeActivity = useCrmStore((s) => s.removeActivity);
  const saveWebhookConfig = useCrmStore((s) => s.saveWebhookConfig);
  const dispatchWebhook = useCrmStore((s) => s.dispatchWebhook);

  const bundleOverrides = useVerifiedCatalogStore((s) => s.bundleOverrides);
  const mountingNormsPack = useVerifiedCatalogStore((s) => s.mountingNormsPack);
  const connectionJointPack = useVerifiedCatalogStore((s) => s.connectionJointPack);

  const [sqlUser, setSqlUser] = useState<User | null>(() => auth.currentUser);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<CrmModalTab>(initialTab);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [dealSearch, setDealSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<CrmDealStage | 'all'>('all');
  const [customerSearch, setCustomerSearch] = useState('');

  // Deal Draft Editor
  const [editingDealId, setEditingDealId] = useState<number | null>(null);
  const [dealTitle, setDealTitle] = useState('');
  const [dealCustomerId, setDealCustomerId] = useState<number | ''>('');
  const [dealStage, setDealStage] = useState<CrmDealStage>('poptavka');
  const [dealSystemId, setDealSystemId] = useState(currentParams.selectedCortizoSystemId ?? 'cor70');
  const [dealValueExclVat, setDealValueExclVat] = useState<number>(0);
  const [dealValueInclVat, setDealValueInclVat] = useState<number>(0);
  const [dealQuoteNo, setDealQuoteNo] = useState('');
  const [dealCloseDate, setDealCloseDate] = useState('');
  const [dealExternalId, setDealExternalId] = useState('');
  const [dealNotes, setDealNotes] = useState('');

  // Customer Draft Editor
  const [editingCustomerId, setEditingCustomerId] = useState<number | null>(null);
  const [custName, setCustName] = useState('');
  const [custCompany, setCustCompany] = useState('');
  const [custIco, setCustIco] = useState('');
  const [custDic, setCustDic] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custType, setCustType] = useState<CrmCustomerType>('b2b');
  const [custExternalId, setCustExternalId] = useState('');
  const [custNotes, setCustNotes] = useState('');

  // Activity Draft
  const [actKind, setActKind] = useState<CrmActivityKind>('call');
  const [actCustomerId, setActCustomerId] = useState<number | ''>('');
  const [actDealId, setActDealId] = useState<number | ''>('');
  const [actSummary, setActSummary] = useState('');
  const [actDueDate, setActDueDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Webhook Draft
  const [whProvider, setWhProvider] = useState<CrmExternalProvider>(webhookConfig.provider);
  const [whUrl, setWhUrl] = useState(webhookConfig.webhookUrl);
  const [whHeader, setWhHeader] = useState(webhookConfig.authHeaderName || 'Authorization');
  const [whTokenInput, setWhTokenInput] = useState('');
  const [whEnabled, setWhEnabled] = useState(webhookConfig.enabled);
  const [whSyncDealId, setWhSyncDealId] = useState<number | ''>('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setSqlUser(u);
      if (u && isOpen) {
        void loadFromSql();
      }
    });
    return () => unsub();
  }, [isOpen, loadFromSql]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setFeedback(null);
      void loadFromSql();
    }
  }, [isOpen, initialTab, loadFromSql]);

  useEffect(() => {
    setWhProvider(webhookConfig.provider);
    setWhUrl(webhookConfig.webhookUrl);
    setWhHeader(webhookConfig.authHeaderName || 'Authorization');
    setWhEnabled(webhookConfig.enabled);
  }, [webhookConfig]);

  const currentQuoteBreakdown = useMemo(
    () =>
      calculateCommercialQuoteBreakdown(
        currentParams,
        marginPercent,
        vatPercent,
        currency,
        companyPricing,
      ),
    [currentParams, marginPercent, vatPercent, currency, companyPricing],
  );

  const currentSystemId = currentParams.selectedCortizoSystemId ?? 'cor70';
  const currentNormSummary = `${mountingNormsPack.edition} / ${connectionJointPack.edition}`;
  const activeJointCheckSummary = useMemo(() => {
    const verifiedJoint = connectionJointPack.presets.filter(
      (p) => p.verificationStatus === 'verified',
    ).length;
    const verifiedNorms = mountingNormsPack.rules.filter(
      (r) => r.verificationStatus === 'verified',
    ).length;
    return `Spára ověřena ${verifiedJoint}/${connectionJointPack.presets.length}, Normy ČSN ${verifiedNorms}/${mountingNormsPack.rules.length}`;
  }, [connectionJointPack.presets, mountingNormsPack.rules]);

  const activeSystemGate = useMemo(() => {
    void bundleOverrides;
    return evaluateAppProductionOutput('manufacturing_release', currentSystemId);
  }, [bundleOverrides, currentSystemId]);

  const stats = useMemo(
    () => computeCrmPipelineStats(deals, activities),
    [deals, activities],
  );

  const customerMap = useMemo(() => {
    const m = new Map<number, CrmCustomerRecord>();
    for (const c of customers) m.set(c.id, c);
    return m;
  }, [customers]);

  const filteredDeals = useMemo(() => {
    const q = dealSearch.trim().toLowerCase();
    return deals.filter((d) => {
      if (stageFilter !== 'all' && d.stage !== stageFilter) return false;
      if (!q) return true;
      const cust = d.customerId ? customerMap.get(d.customerId) : undefined;
      return (
        d.title.toLowerCase().includes(q) ||
        d.cortizoSystemId.toLowerCase().includes(q) ||
        d.quoteNumber.toLowerCase().includes(q) ||
        (cust?.name.toLowerCase().includes(q) ?? false) ||
        (cust?.company.toLowerCase().includes(q) ?? false)
      );
    });
  }, [deals, stageFilter, dealSearch, customerMap]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        c.ico.includes(q) ||
        c.email.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  if (!isOpen) return null;

  const populateDealFromActiveCad = () => {
    setEditingDealId(null);
    setDealTitle(projectName || `Zakázka ${currentParams.widthMm}×${currentParams.depthMm}`);
    setDealCustomerId(activeCustomerId ?? '');
    setDealStage('nabidka');
    setDealSystemId(currentSystemId);
    setDealValueExclVat(currentQuoteBreakdown.subtotalExclVatCzk);
    setDealValueInclVat(currentQuoteBreakdown.totalInclVatCzk);
    setDealQuoteNo(`NAB-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`);
    setDealCloseDate(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setDealExternalId('');
    setDealNotes(
      `CAD ${currentParams.widthMm}×${currentParams.depthMm} mm, H1/H2 ${currentParams.frontHeightMm}/${currentParams.ridgeHeightMm} mm, ${activeJointCheckSummary}`,
    );
  };

  const selectDealForEdit = (d: CrmDealRecord) => {
    setEditingDealId(d.id);
    setActiveDealId(d.id);
    setDealTitle(d.title);
    setDealCustomerId(d.customerId ?? '');
    setDealStage(d.stage);
    setDealSystemId(d.cortizoSystemId);
    setDealValueExclVat(d.valueExclVatCzk);
    setDealValueInclVat(d.valueInclVatCzk);
    setDealQuoteNo(d.quoteNumber);
    setDealCloseDate(d.expectedCloseDate);
    setDealExternalId(d.externalDealId);
    setDealNotes(d.notes);
  };

  const handleSaveDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const existing = editingDealId ? deals.find((d) => d.id === editingDealId) : undefined;
      const res = await upsertDeal(
        {
          customerId: dealCustomerId === '' ? null : Number(dealCustomerId),
          title: dealTitle,
          stage: dealStage,
          cortizoSystemId: dealSystemId,
          normEdition: existing?.normEdition || currentNormSummary,
          quoteNumber: dealQuoteNo,
          valueExclVatCzk: Number(dealValueExclVat) || 0,
          valueInclVatCzk: Number(dealValueInclVat) || 0,
          marginPercent: existing?.marginPercent ?? marginPercent,
          vatPercent: existing?.vatPercent ?? vatPercent,
          currency: existing?.currency ?? currency,
          expectedCloseDate: dealCloseDate,
          paramsJson: existing?.paramsJson ?? JSON.stringify(currentParams),
          jointCheckSummary: existing?.jointCheckSummary || activeJointCheckSummary,
          externalDealId: dealExternalId,
          notes: dealNotes,
        },
        editingDealId,
      );
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.errorCs ?? 'Uložení zakázky selhalo.' });
        return;
      }
      if (res.item) {
        setEditingDealId(res.item.id);
      }
      setFeedback({
        kind: 'ok',
        text: res.savedToSql
          ? `Zakázka „${res.item?.title}“ uložena do Cloud SQL.`
          : `Zakázka „${res.item?.title}“ uložena lokálně (pro Cloud SQL se přihlaste).`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStageChange = async (deal: CrmDealRecord, nextStage: CrmDealStage) => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await moveDealStage(deal.id, nextStage);
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.errorCs ?? 'Změna fáze zakázky byla zablokována.' });
        return;
      }
      if (editingDealId === deal.id) {
        setDealStage(nextStage);
      }
      setFeedback({
        kind: 'ok',
        text: `Zakázka „${deal.title}“ přesunuta do fáze: ${CRM_STAGE_META[nextStage].labelCs}.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const selectCustomerForEdit = (c: CrmCustomerRecord) => {
    setEditingCustomerId(c.id);
    setCustName(c.name);
    setCustCompany(c.company);
    setCustIco(c.ico);
    setCustDic(c.dic);
    setCustEmail(c.email);
    setCustPhone(c.phone);
    setCustAddress(c.address);
    setCustType(c.customerType);
    setCustExternalId(c.externalCrmId);
    setCustNotes(c.notes);
  };

  const resetCustomerForm = () => {
    setEditingCustomerId(null);
    setCustName('');
    setCustCompany('');
    setCustIco('');
    setCustDic('');
    setCustEmail('');
    setCustPhone('');
    setCustAddress('');
    setCustType('b2b');
    setCustExternalId('');
    setCustNotes('');
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await upsertCustomer(
        {
          name: custName,
          company: custCompany,
          ico: custIco,
          dic: custDic,
          email: custEmail,
          phone: custPhone,
          address: custAddress,
          customerType: custType,
          externalCrmId: custExternalId,
          notes: custNotes,
        },
        editingCustomerId,
      );
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.errorCs ?? 'Uložení zákazníka selhalo.' });
        return;
      }
      if (res.item) {
        setEditingCustomerId(res.item.id);
        onSelectActiveClient(res.item.company || res.item.name, res.item.id);
      }
      setFeedback({
        kind: 'ok',
        text: res.savedToSql
          ? `Zákazník „${res.item?.name}“ uložen do Cloud SQL.`
          : `Zákazník „${res.item?.name}“ uložen lokálně.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await addActivity({
        customerId: actCustomerId === '' ? null : Number(actCustomerId),
        dealId: actDealId === '' ? null : Number(actDealId),
        kind: actKind,
        summary: actSummary,
        dueDate: actDueDate,
      });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.errorCs ?? 'Vytvoření aktivity selhalo.' });
        return;
      }
      setActSummary('');
      setFeedback({
        kind: 'ok',
        text: res.savedToSql ? 'Aktivita uložena do Cloud SQL.' : 'Aktivita uložena lokálně.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await saveWebhookConfig({
        provider: whProvider,
        webhookUrl: whUrl,
        authHeaderName: whHeader,
        authTokenValue: whTokenInput.trim() || undefined,
        enabled: whEnabled,
      });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.errorCs ?? 'Uložení webhooku selhalo.' });
        return;
      }
      setWhTokenInput('');
      setFeedback({
        kind: 'ok',
        text: res.savedToSql
          ? 'Konfigurace CRM webhooku bezpečně uložena do Cloud SQL.'
          : 'Konfigurace webhooku uložena lokálně (odeslání vyžaduje Cloud SQL účet).',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchWebhook = async (eventType: 'crm.test.ping' | 'crm.deal.sync') => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await dispatchWebhook({
        eventType,
        dealId: eventType === 'crm.deal.sync' && whSyncDealId !== '' ? Number(whSyncDealId) : undefined,
      });
      setFeedback({ kind: res.ok ? 'ok' : 'err', text: res.messageCs });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportCrmDealsToCsv(deals, customers);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cortizo_CRM_Pipeline_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ kind: 'ok', text: `Exportováno ${deals.length} zakázek do CSV.` });
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      customers,
      deals,
      activities,
      webhookConfig: {
        provider: webhookConfig.provider,
        webhookUrl: webhookConfig.webhookUrl,
        enabled: webhookConfig.enabled,
        lastSyncAt: webhookConfig.lastSyncAt,
        lastSyncStatus: webhookConfig.lastSyncStatus,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cortizo_CRM_Export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ kind: 'ok', text: 'CRM záloha exportována do JSON.' });
  };

  const icoCheck = validateCzechIco(custIco);

  return (
    <div
      data-testid="crm-modal"
      role="dialog"
      aria-modal="true"
      aria-label="CRM a propojení zakázek Cortizo"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 font-sans backdrop-blur-sm"
    >
      <div className="flex h-[92vh] w-[96vw] max-w-[1340px] flex-col border border-[#2d3340] bg-[#14161c] text-[#cbd5e1] shadow-2xl">
        {/* Záhlaví */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d3340] bg-[#181b22] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <Briefcase className="h-4 w-4 shrink-0 text-[#0098ff]" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#f1f5f9]">
                CRM Pipeline &amp; Propojení zakázek Cortizo (Cloud SQL + Externí Webhook)
              </h2>
              <p className="text-[10.5px] text-[#94a3b8]">
                Propojení zákazníků, obchodních nabídek, 3D CAD sestav, ověřených norem ČSN a externích CRM systémů.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="crm-sql-sync-badge"
              title={lastSyncedAt ? `Naposledy synchronizováno: ${lastSyncedAt}` : undefined}
              className={`inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] ${
                syncStatus === 'synced_cloud_sql'
                  ? 'border-[#10b981]/50 bg-[#0d241c] text-[#34d399]'
                  : syncStatus === 'error'
                    ? 'border-[#ef4444]/50 bg-[#2a1215] text-[#f87171]'
                    : 'border-[#2d3340] bg-[#14161c] text-[#94a3b8]'
              }`}
            >
              <Cloud className="h-3 w-3 shrink-0" />
              <span>
                {syncStatus === 'synced_cloud_sql'
                  ? 'Cloud SQL CRM aktivní'
                  : syncStatus === 'loading'
                    ? 'Synchronizuji CRM…'
                    : syncStatus === 'error'
                      ? 'Chyba Cloud SQL CRM'
                      : 'Lokální pracovní CRM'}
              </span>
            </span>

            {sqlUser ? (
              <button
                type="button"
                disabled={busy || syncStatus === 'loading'}
                onClick={() => void loadFromSql()}
                className="inline-flex cursor-pointer items-center gap-1 border border-[#0098ff]/50 bg-[#1c2536] px-2.5 py-1 text-[10.5px] font-semibold text-[#38bdf8] hover:bg-[#0098ff] hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncStatus === 'loading' ? 'animate-spin' : ''}`} />
                <span>Obnovit Cloud SQL</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex cursor-pointer items-center gap-1 border border-[#0098ff]/50 bg-[#1c2536] px-2.5 py-1 text-[10.5px] font-semibold text-[#38bdf8] hover:bg-[#0098ff] hover:text-white"
              >
                <LogIn className="h-3 w-3" />
                <span>Přihlásit Cloud SQL</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex cursor-pointer items-center gap-1 border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[10.5px] font-semibold text-[#cbd5e1] hover:border-[#0098ff] hover:text-white"
            >
              <Download className="h-3 w-3 text-[#10b981]" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex cursor-pointer items-center gap-1 border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[10.5px] font-semibold text-[#cbd5e1] hover:border-[#0098ff] hover:text-white"
            >
              <Download className="h-3 w-3 text-[#38bdf8]" />
              <span>JSON</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Zavřít CRM"
              data-testid="crm-modal-close"
              className="cursor-pointer border border-[#2d3340] bg-[#14161c] p-1 text-[#94a3b8] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* KPI přehled */}
        <div className="grid grid-cols-2 gap-2 border-b border-[#2d3340] bg-[#161920] px-4 py-2 text-[11px] md:grid-cols-4">
          <div className="border border-[#2d3340] bg-[#14161c] px-3 py-1.5">
            <div className="text-[9.5px] uppercase tracking-wider text-[#94a3b8]">Aktivní Pipeline (bez DPH)</div>
            <div className="font-mono text-sm font-bold text-[#0098ff]">
              {formatCzk(stats.activePipelineExclVatCzk)}
            </div>
            <div className="text-[10px] text-[#64748b]">
              {stats.activeDealsCount} aktivních / {stats.totalDeals} celkem
            </div>
          </div>

          <div className="border border-[#2d3340] bg-[#14161c] px-3 py-1.5">
            <div className="text-[9.5px] uppercase tracking-wider text-[#94a3b8]">Zakázky ve výrobě</div>
            <div className="font-mono text-sm font-bold text-[#fbbf24]">
              {stats.productionDealsCount} zakázek
            </div>
            <div className="text-[10px] text-[#64748b]">
              Dokončeno / archiv: {stats.completedDealsCount}
            </div>
          </div>

          <div className="border border-[#2d3340] bg-[#14161c] px-3 py-1.5">
            <div className="text-[9.5px] uppercase tracking-wider text-[#94a3b8]">Zákazníci &amp; Úkoly</div>
            <div className="font-mono text-sm font-bold text-[#10b981]">
              {customers.length} klientů · {stats.openActivitiesCount} úkolů
            </div>
            <div className={`text-[10px] ${stats.overdueActivitiesCount > 0 ? 'text-[#f87171]' : 'text-[#64748b]'}`}>
              Po termínu: {stats.overdueActivitiesCount}
            </div>
          </div>

          <div className="border border-[#2d3340] bg-[#14161c] px-3 py-1.5">
            <div className="text-[9.5px] uppercase tracking-wider text-[#94a3b8]">Aktivní 3D CAD sestava</div>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-mono text-xs font-bold text-[#f1f5f9]">
                {currentSystemId.toUpperCase()} ({currentParams.widthMm}×{currentParams.depthMm})
              </span>
              <span
                className={`shrink-0 border px-1 py-0.5 font-mono text-[9px] font-bold ${
                  activeSystemGate.allowed
                    ? 'border-[#10b981]/50 bg-[#0d241c] text-[#34d399]'
                    : 'border-[#f59e0b]/50 bg-[#271f0f] text-[#fbbf24]'
                }`}
              >
                {activeSystemGate.allowed ? 'OVĚŘENO' : 'BLOKOVÁNO'}
              </span>
            </div>
            <div className="truncate text-[10px] text-[#94a3b8]">
              Nabídka: {formatQuoteMoney(currentQuoteBreakdown.totalInclVatCzk, currency)} s DPH
            </div>
          </div>
        </div>

        {/* Karty */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d3340] bg-[#181b22] px-4 py-1.5 text-xs">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'pipeline', label: `1. Pipeline & Zakázky (${deals.length})`, icon: Briefcase },
                { id: 'customers', label: `2. Zákazníci (${customers.length})`, icon: Users },
                { id: 'activities', label: `3. Aktivity (${stats.openActivitiesCount})`, icon: Activity },
                { id: 'webhook', label: '4. Externí CRM & Webhook', icon: Webhook },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`crm-tab-${t.id}`}
                  onClick={() => {
                    setActiveTab(t.id);
                    setFeedback(null);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border px-3 py-1 text-[11px] font-semibold transition-colors ${
                    activeTab === t.id
                      ? 'border-[#0098ff] bg-[#1c2536] text-[#0098ff]'
                      : 'border-transparent text-[#94a3b8] hover:bg-[#20242d] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[10.5px]">
            <button
              type="button"
              onClick={onOpenQuoteModal}
              className="inline-flex cursor-pointer items-center gap-1 border border-[#2d3340] bg-[#14161c] px-2.5 py-1 text-[#cbd5e1] hover:border-[#0098ff] hover:text-[#0098ff]"
            >
              <FileText className="h-3 w-3 text-[#0098ff]" />
              <span>Nabídka PDF</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCatalogVerification(currentSystemId)}
              className="inline-flex cursor-pointer items-center gap-1 border border-[#f59e0b]/40 bg-[#271f0f] px-2.5 py-1 text-[#fbbf24] hover:bg-[#f59e0b] hover:text-[#14161c]"
            >
              <ShieldCheck className="h-3 w-3" />
              <span>Ověření Cortizo &amp; ČSN</span>
            </button>
          </div>
        </div>

        {(feedback || lastSyncError) && (
          <div
            className={`flex items-center justify-between gap-2 border-b px-4 py-1.5 text-[11px] ${
              (feedback?.kind ?? 'err') === 'ok'
                ? 'border-[#10b981]/40 bg-[#0d241c] text-[#6ee7b7]'
                : 'border-[#ef4444]/40 bg-[#2a1215] text-[#fca5a5]'
            }`}
          >
            <div className="flex items-center gap-2">
              {(feedback?.kind ?? 'err') === 'ok' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{feedback?.text ?? lastSyncError}</span>
            </div>
            {feedback && (
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="cursor-pointer text-[10px] underline"
              >
                Skrýt
              </button>
            )}
          </div>
        )}

        {/* Hlavní obsah karet */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {activeTab === 'pipeline' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Levý sloupec: Filtry + seznam zakázek */}
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2d3340] bg-[#181b22] p-2.5">
                  <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                    <Filter className="h-3.5 w-3.5 text-[#94a3b8]" />
                    <input
                      type="text"
                      value={dealSearch}
                      onChange={(e) => setDealSearch(e.target.value)}
                      placeholder="Hledat zakázku, zákazníka, systém Cortizo nebo č. nabídky…"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 text-xs text-[#f1f5f9] focus:border-[#0098ff] focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label="Filtr fáze zakázky"
                    value={stageFilter}
                    onChange={(e) => setStageFilter(e.target.value as CrmDealStage | 'all')}
                    className="border border-[#2d3340] bg-[#14161c] px-2 py-1 text-xs text-[#f1f5f9]"
                  >
                    <option value="all">Všechny fáze ({deals.length})</option>
                    {CRM_STAGE_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {CRM_STAGE_META[st].labelCs} ({stats.byStage[st].count})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="crm-new-deal-from-cad"
                    onClick={populateDealFromActiveCad}
                    className="inline-flex cursor-pointer items-center gap-1 border border-[#0098ff] bg-[#0098ff] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0080d8]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Založit z aktuálního 3D CAD</span>
                  </button>
                </div>

                {/* Přehled fází pipeline */}
                <div className="grid grid-cols-4 gap-1.5 text-[10px] sm:grid-cols-8">
                  {CRM_STAGE_ORDER.map((st) => {
                    const meta = CRM_STAGE_META[st];
                    const bucket = stats.byStage[st];
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStageFilter((prev) => (prev === st ? 'all' : st))}
                        className={`cursor-pointer border p-1.5 text-left transition-colors ${
                          stageFilter === st
                            ? 'border-[#0098ff] bg-[#1c2536]'
                            : 'border-[#2d3340] bg-[#181b22] hover:border-[#475569]'
                        }`}
                      >
                        <div className="truncate font-bold text-[#e2e8f0]">{meta.shortCs}</div>
                        <div className="font-mono text-[10px] text-[#0098ff]">{bucket.count}×</div>
                        <div className="truncate font-mono text-[9px] text-[#64748b]">
                          {Math.round(bucket.exclVatCzk / 1000)} tis.
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Seznam zakázek */}
                <div className="space-y-2">
                  {filteredDeals.length === 0 ? (
                    <div className="border border-dashed border-[#2d3340] bg-[#181b22] p-6 text-center text-xs text-[#94a3b8]">
                      Zatím nemáte žádné zakázky v CRM odpovídající filtru. Klikněte na{' '}
                      <strong className="text-[#0098ff]">„Založit z aktuálního 3D CAD“</strong> nebo použijte tlačítko{' '}
                      <strong>„Uložit do CRM“</strong> v obchodní nabídce.
                    </div>
                  ) : (
                    filteredDeals.map((d) => {
                      const cust = d.customerId ? customerMap.get(d.customerId) : undefined;
                      const stMeta = CRM_STAGE_META[d.stage] ?? CRM_STAGE_META.poptavka;
                      const gate = evaluateAppProductionOutput('manufacturing_release', d.cortizoSystemId);
                      const isSelected = editingDealId === d.id || activeDealId === d.id;
                      return (
                        <div
                          key={d.id}
                          data-testid={`crm-deal-card-${d.id}`}
                          className={`border p-3 text-xs transition-colors ${
                            isSelected
                              ? 'border-[#0098ff] bg-[#1a2232]'
                              : 'border-[#2d3340] bg-[#181b22] hover:border-[#475569]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => selectDealForEdit(d)}
                                  className="cursor-pointer text-left text-sm font-bold text-[#f1f5f9] hover:text-[#0098ff]"
                                >
                                  {d.title}
                                </button>
                                <span className={`border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${stMeta.badgeClass}`}>
                                  {stMeta.labelCs}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[9.5px] ${
                                    gate.allowed
                                      ? 'border-[#10b981]/50 bg-[#0d241c] text-[#34d399]'
                                      : 'border-[#f59e0b]/50 bg-[#271f0f] text-[#fbbf24]'
                                  }`}
                                >
                                  {gate.allowed ? (
                                    <ShieldCheck className="h-2.5 w-2.5" />
                                  ) : (
                                    <ShieldAlert className="h-2.5 w-2.5" />
                                  )}
                                  <span>{d.cortizoSystemId.toUpperCase()}</span>
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-[#94a3b8]">
                                <span>
                                  Klient:{' '}
                                  <strong className="text-[#cbd5e1]">
                                    {cust ? `${cust.name}${cust.company ? ` (${cust.company})` : ''}` : 'Nepřiřazen'}
                                  </strong>
                                </span>
                                {d.quoteNumber && <span className="font-mono">Nabídka: {d.quoteNumber}</span>}
                                {d.normEdition && <span className="font-mono">Norma: {d.normEdition}</span>}
                              </div>
                            </div>

                            <div className="text-right font-mono">
                              <div className="text-xs font-bold text-[#0098ff]">
                                {formatCzk(d.valueExclVatCzk)} bez DPH
                              </div>
                              <div className="text-[10px] text-[#94a3b8]">
                                {formatCzk(d.valueInclVatCzk)} s DPH ({d.marginPercent}% marže)
                              </div>
                            </div>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#242934] pt-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <label className="text-[10px] text-[#94a3b8]">Fáze:</label>
                              <select
                                aria-label={`Změnit fázi zakázky ${d.title}`}
                                value={d.stage}
                                onChange={(e) =>
                                  void handleQuickStageChange(d, e.target.value as CrmDealStage)
                                }
                                className="border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[10.5px] text-[#f1f5f9]"
                              >
                                {CRM_STAGE_ORDER.map((st) => (
                                  <option key={st} value={st}>
                                    {CRM_STAGE_META[st].labelCs}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    const parsed = JSON.parse(d.paramsJson) as WinterGardenParams;
                                    if (parsed && typeof parsed.widthMm === 'number') {
                                      setActiveDealId(d.id);
                                      if (d.customerId) setActiveCustomerId(d.customerId);
                                      onLoadDealIntoCad({
                                        projectName: d.title,
                                        clientName: cust ? cust.company || cust.name : clientName,
                                        params: parsed,
                                        marginPercent: d.marginPercent,
                                        vatPercent: d.vatPercent,
                                        currency: d.currency,
                                      });
                                      setFeedback({
                                        kind: 'ok',
                                        text: `3D model zakázky „${d.title}“ načten do CAD viewportu.`,
                                      });
                                    } else {
                                      setFeedback({ kind: 'err', text: 'Zakázka neobsahuje platné 3D parametry CAD.' });
                                    }
                                  } catch {
                                    setFeedback({ kind: 'err', text: 'Nepodařilo se přečíst 3D parametry zakázky.' });
                                  }
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 border border-[#0098ff]/50 bg-[#1c2536] px-2 py-0.5 text-[10.5px] font-semibold text-[#38bdf8] hover:bg-[#0098ff] hover:text-white"
                              >
                                <ArrowUpRight className="h-3 w-3" />
                                <span>Načíst 3D do CAD</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => selectDealForEdit(d)}
                                className="cursor-pointer border border-[#2d3340] bg-[#14161c] px-2 py-0.5 text-[10.5px] text-[#cbd5e1] hover:border-[#0098ff]"
                              >
                                Upravit
                              </button>
                              <button
                                type="button"
                                title="Smazat zakázku"
                                onClick={() => void removeDeal(d.id)}
                                className="cursor-pointer border border-[#2d3340] bg-[#14161c] p-1 text-[#94a3b8] hover:border-[#ef4444] hover:text-[#ef4444]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Pravý sloupec: Formulář zakázky */}
              <form
                onSubmit={(e) => void handleSaveDeal(e)}
                className="space-y-2.5 border border-[#2d3340] bg-[#181b22] p-3.5 text-xs lg:col-span-5 self-start"
              >
                <div className="flex items-center justify-between border-b border-[#242934] pb-2">
                  <span className="font-bold uppercase tracking-wider text-[#0098ff]">
                    {editingDealId ? `Úprava zakázky #${editingDealId}` : 'Nová zakázka v CRM'}
                  </span>
                  <button
                    type="button"
                    onClick={populateDealFromActiveCad}
                    className="cursor-pointer text-[10.5px] text-[#38bdf8] hover:underline"
                  >
                    Předvyplnit z CAD modelu
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Název zakázky *</label>
                  <input
                    type="text"
                    required
                    data-testid="crm-deal-title-input"
                    value={dealTitle}
                    onChange={(e) => setDealTitle(e.target.value)}
                    placeholder="Např. Zimní zahrada COR 70 — Brno Bystrc"
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#0098ff] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Zákazník</label>
                    <select
                      value={dealCustomerId}
                      onChange={(e) => setDealCustomerId(e.target.value === '' ? '' : Number(e.target.value))}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    >
                      <option value="">— Bez přiřazeného klienta —</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.company ? `(${c.company})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Fáze zakázky</label>
                    <select
                      value={dealStage}
                      onChange={(e) => setDealStage(e.target.value as CrmDealStage)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    >
                      {CRM_STAGE_ORDER.map((st) => (
                        <option key={st} value={st}>
                          {CRM_STAGE_META[st].labelCs}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Systém Cortizo</label>
                    <select
                      value={dealSystemId}
                      onChange={(e) => setDealSystemId(e.target.value)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    >
                      <option value="cor2000">COR 2000</option>
                      <option value="cor60">COR 60</option>
                      <option value="cor70">COR 70</option>
                      <option value="cor70_industrial">COR 70 Industrial</option>
                      <option value="cor70_evolution">COR 70 Evolution</option>
                      <option value="cor70_industrial_hidden_sash">COR 70 skryté křídlo</option>
                      <option value="cor2000_corredera_perimetral">2000 Corredera Perimetral</option>
                      <option value="cor4200">4200 Corredera</option>
                      <option value="puerta_millennium_2000">Millennium 2000 (dveře)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Číslo nabídky</label>
                    <input
                      type="text"
                      value={dealQuoteNo}
                      onChange={(e) => setDealQuoteNo(e.target.value)}
                      placeholder="NAB-2026-0001"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Cena bez DPH (CZK)</label>
                    <input
                      type="number"
                      min={0}
                      value={dealValueExclVat}
                      onChange={(e) => {
                        const v = Number(e.target.value) || 0;
                        setDealValueExclVat(v);
                        setDealValueInclVat(Math.round(v * (1 + vatPercent / 100)));
                      }}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#0098ff]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Cena s DPH (CZK)</label>
                    <input
                      type="number"
                      min={0}
                      value={dealValueInclVat}
                      onChange={(e) => setDealValueInclVat(Number(e.target.value) || 0)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#10b981]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Předpokl. uzavření</label>
                    <input
                      type="date"
                      value={dealCloseDate}
                      onChange={(e) => setDealCloseDate(e.target.value)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Externí CRM ID</label>
                    <input
                      type="text"
                      value={dealExternalId}
                      onChange={(e) => setDealExternalId(e.target.value)}
                      placeholder="Např. RAY-1042"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Poznámka / parametry zakázky</label>
                  <textarea
                    rows={3}
                    value={dealNotes}
                    onChange={(e) => setDealNotes(e.target.value)}
                    placeholder="Poznámka ke stavbě, spáře, termínu dodání skel..."
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 text-xs text-[#f1f5f9] focus:border-[#0098ff] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  {editingDealId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDealId(null);
                        setDealTitle('');
                      }}
                      className="cursor-pointer border border-[#2d3340] bg-[#14161c] px-3 py-1.5 text-xs text-[#cbd5e1] hover:border-[#0098ff]"
                    >
                      Nová zakázka
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="crm-save-deal-btn"
                    className="cursor-pointer border border-[#0098ff] bg-[#0098ff] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0080d8] disabled:opacity-50"
                  >
                    {editingDealId ? 'Uložit změny zakázky' : 'Vytvořit zakázku v CRM'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'customers' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="space-y-2.5 lg:col-span-7">
                <div className="flex items-center justify-between gap-2 border border-[#2d3340] bg-[#181b22] p-2.5">
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Hledat zákazníka, firmu, IČO nebo e-mail…"
                    className="flex-1 border border-[#2d3340] bg-[#14161c] px-2.5 py-1 text-xs text-[#f1f5f9] focus:border-[#0098ff] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={resetCustomerForm}
                    className="inline-flex cursor-pointer items-center gap-1 border border-[#0098ff] bg-[#0098ff] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Nový klient</span>
                  </button>
                </div>

                {filteredCustomers.length === 0 ? (
                  <div className="border border-dashed border-[#2d3340] bg-[#181b22] p-6 text-center text-xs text-[#94a3b8]">
                    Zatím nejsou uloženi žádní zákazníci. Vytvořte prvního klienta ve formuláři vpravo.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredCustomers.map((c) => {
                      const clientDeals = deals.filter((d) => d.customerId === c.id);
                      const totalCzk = clientDeals.reduce((acc, d) => acc + d.valueExclVatCzk, 0);
                      const isActive = activeCustomerId === c.id;
                      return (
                        <div
                          key={c.id}
                          data-testid={`crm-customer-card-${c.id}`}
                          className={`border p-3 text-xs ${
                            isActive
                              ? 'border-[#0098ff] bg-[#1a2232]'
                              : 'border-[#2d3340] bg-[#181b22]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <Building2 className="h-3.5 w-3.5 text-[#0098ff]" />
                                <span className="text-sm font-bold text-[#f1f5f9]">{c.name}</span>
                                {c.company && <span className="text-[#94a3b8]">· {c.company}</span>}
                                <span className="border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[9.5px] uppercase text-[#cbd5e1]">
                                  {CRM_CUSTOMER_TYPE_LABELS[c.customerType]}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10.5px] text-[#94a3b8]">
                                {c.ico && <span>IČO: {c.ico}</span>}
                                {c.dic && <span>DIČ: {c.dic}</span>}
                                {c.email && <span>{c.email}</span>}
                                {c.phone && <span>{c.phone}</span>}
                              </div>
                              {c.address && <div className="mt-0.5 text-[10.5px] text-[#64748b]">{c.address}</div>}
                            </div>

                            <div className="text-right font-mono">
                              <div className="text-xs font-bold text-[#10b981]">
                                {clientDeals.length} zakázek
                              </div>
                              <div className="text-[10px] text-[#94a3b8]">{formatCzk(totalCzk)} bez DPH</div>
                            </div>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-[#242934] pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveCustomerId(c.id);
                                onSelectActiveClient(c.company || c.name, c.id);
                                setFeedback({
                                  kind: 'ok',
                                  text: `Klient „${c.company || c.name}“ nastaven jako aktivní pro CAD a nabídku.`,
                                });
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 border border-[#10b981]/50 bg-[#0d241c] px-2 py-0.5 text-[10.5px] font-semibold text-[#6ee7b7] hover:bg-[#10b981] hover:text-[#042f2e]"
                            >
                              <UserCheck className="h-3 w-3" />
                              <span>Aktivní pro CAD / Nabídku</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => selectCustomerForEdit(c)}
                              className="cursor-pointer border border-[#2d3340] bg-[#14161c] px-2 py-0.5 text-[10.5px] text-[#cbd5e1] hover:border-[#0098ff]"
                            >
                              Upravit
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeCustomer(c.id)}
                              className="cursor-pointer border border-[#2d3340] bg-[#14161c] p-1 text-[#94a3b8] hover:border-[#ef4444] hover:text-[#ef4444]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => void handleSaveCustomer(e)}
                className="space-y-2.5 border border-[#2d3340] bg-[#181b22] p-3.5 text-xs lg:col-span-5 self-start"
              >
                <div className="border-b border-[#242934] pb-2 font-bold uppercase tracking-wider text-[#0098ff]">
                  {editingCustomerId ? `Úprava zákazníka #${editingCustomerId}` : 'Nový zákazník / B2B partner'}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Kontaktní osoba *</label>
                    <input
                      type="text"
                      required
                      data-testid="crm-customer-name-input"
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="Jan Novák"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Typ klienta</label>
                    <select
                      value={custType}
                      onChange={(e) => setCustType(e.target.value as CrmCustomerType)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    >
                      {CRM_CUSTOMER_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {CRM_CUSTOMER_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Název firmy / investora</label>
                  <input
                    type="text"
                    value={custCompany}
                    onChange={(e) => setCustCompany(e.target.value)}
                    placeholder="Alu Konstrukce s.r.o."
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 flex items-center justify-between text-[10.5px] text-[#94a3b8]">
                      <span>IČO (ČR)</span>
                      {custIco.trim() && (
                        <span className={icoCheck.valid ? 'text-[#10b981]' : 'text-[#f87171]'}>
                          {icoCheck.valid ? 'mod 11 OK' : 'neplatné'}
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={custIco}
                      onChange={(e) => setCustIco(e.target.value)}
                      placeholder="27082440"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">DIČ</label>
                    <input
                      type="text"
                      value={custDic}
                      onChange={(e) => setCustDic(e.target.value)}
                      placeholder="CZ27082440"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">E-mail</label>
                    <input
                      type="email"
                      value={custEmail}
                      onChange={(e) => setCustEmail(e.target.value)}
                      placeholder="klient@firma.cz"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Telefon</label>
                    <input
                      type="text"
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="+420 777 123 456"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Adresa stavby / sídlo</label>
                    <input
                      type="text"
                      value={custAddress}
                      onChange={(e) => setCustAddress(e.target.value)}
                      placeholder="Brno, Jihomoravský kraj"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Externí CRM ID</label>
                    <input
                      type="text"
                      value={custExternalId}
                      onChange={(e) => setCustExternalId(e.target.value)}
                      placeholder="Např. BC-401"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Poznámky</label>
                  <textarea
                    rows={2}
                    value={custNotes}
                    onChange={(e) => setCustNotes(e.target.value)}
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="crm-save-customer-btn"
                    className="cursor-pointer border border-[#0098ff] bg-[#0098ff] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0080d8] disabled:opacity-50"
                  >
                    {editingCustomerId ? 'Uložit zákazníka' : 'Přidat zákazníka do CRM'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'activities' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-7">
                {activities.length === 0 ? (
                  <div className="border border-dashed border-[#2d3340] bg-[#181b22] p-6 text-center text-xs text-[#94a3b8]">
                    Zatím nejsou naplánovány žádné aktivity (telefonáty, zaměření, termíny nabídek).
                  </div>
                ) : (
                  activities.map((a) => {
                    const cust = a.customerId ? customerMap.get(a.customerId) : undefined;
                    const deal = a.dealId ? deals.find((d) => d.id === a.dealId) : undefined;
                    return (
                      <div
                        key={a.id}
                        className={`flex items-start justify-between gap-3 border p-2.5 text-xs ${
                          a.completed
                            ? 'border-[#242934] bg-[#14161c] opacity-65'
                            : 'border-[#2d3340] bg-[#181b22]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={a.completed}
                            onChange={() => void toggleActivityCompleted(a.id)}
                            className="mt-0.5 cursor-pointer accent-[#0098ff]"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="border border-[#0098ff]/40 bg-[#1c2536] px-1.5 py-0.5 text-[9.5px] font-bold text-[#38bdf8]">
                                {CRM_ACTIVITY_KIND_LABELS[a.kind]}
                              </span>
                              <span className={a.completed ? 'line-through text-[#94a3b8]' : 'font-semibold text-[#f1f5f9]'}>
                                {a.summary}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 text-[10.5px] text-[#94a3b8]">
                              {a.dueDate && <span className="font-mono">Termín: {a.dueDate}</span>}
                              {cust && <span>Klient: {cust.name}</span>}
                              {deal && <span>Zakázka: {deal.title}</span>}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removeActivity(a.id)}
                          className="cursor-pointer p-1 text-[#94a3b8] hover:text-[#ef4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={(e) => void handleAddActivity(e)}
                className="space-y-2.5 border border-[#2d3340] bg-[#181b22] p-3.5 text-xs lg:col-span-5 self-start"
              >
                <div className="border-b border-[#242934] pb-2 font-bold uppercase tracking-wider text-[#0098ff]">
                  Nová aktivita / Follow-up
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Typ aktivity</label>
                    <select
                      value={actKind}
                      onChange={(e) => setActKind(e.target.value as CrmActivityKind)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                    >
                      {CRM_ACTIVITY_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {CRM_ACTIVITY_KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Termín</label>
                    <input
                      type="date"
                      value={actDueDate}
                      onChange={(e) => setActDueDate(e.target.value)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Klient</label>
                  <select
                    value={actCustomerId}
                    onChange={(e) => setActCustomerId(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                  >
                    <option value="">— Volitelně —</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Zakázka</label>
                  <select
                    value={actDealId}
                    onChange={(e) => setActDealId(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                  >
                    <option value="">— Volitelně —</option>
                    {deals.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Popis úkolu / poznámka *</label>
                  <textarea
                    rows={3}
                    required
                    value={actSummary}
                    onChange={(e) => setActSummary(e.target.value)}
                    placeholder="Např. Zaměřit stavební otvor a zkontrolovat tloušťku ETICS pro připojovací spáru..."
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="cursor-pointer border border-[#0098ff] bg-[#0098ff] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0080d8]"
                  >
                    Uložit aktivitu
                  </button>
                </div>
              </form>
            </div>
          )}

          {activeTab === 'webhook' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <form
                onSubmit={(e) => void handleSaveWebhook(e)}
                className="space-y-3 border border-[#2d3340] bg-[#181b22] p-4 text-xs lg:col-span-7"
              >
                <div className="flex items-center justify-between border-b border-[#242934] pb-2">
                  <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-[#0098ff]">
                    <Link2 className="h-4 w-4" />
                    <span>Napojení na externí CRM (HTTPS Webhook / REST API)</span>
                  </div>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#cbd5e1]">
                    <input
                      type="checkbox"
                      checked={whEnabled}
                      onChange={(e) => setWhEnabled(e.target.checked)}
                      className="accent-[#0098ff]"
                    />
                    <span>Synchronizace aktivní</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Cílový CRM systém</label>
                    <select
                      value={whProvider}
                      onChange={(e) => setWhProvider(e.target.value as CrmExternalProvider)}
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 text-xs text-[#f1f5f9]"
                    >
                      {CRM_EXTERNAL_PROVIDERS.map((p) => (
                        <option key={p} value={p}>
                          {CRM_PROVIDER_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10.5px] text-[#94a3b8]">Název autorizační hlavičky</label>
                    <input
                      type="text"
                      value={whHeader}
                      onChange={(e) => setWhHeader(e.target.value)}
                      placeholder="Authorization nebo X-API-Key"
                      className="w-full border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 font-mono text-xs text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">
                    HTTPS Endpoint URL externího CRM *
                  </label>
                  <input
                    type="url"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://app.raynet.cz/api/v2/webhook/cortizo"
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 font-mono text-xs text-[#f1f5f9]"
                  />
                  <p className="mt-1 text-[10px] text-[#64748b]">
                    Z bezpečnostních důvodů je povolen pouze zabezpečený protokol HTTPS na veřejné domény.
                  </p>
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between text-[10.5px] text-[#94a3b8]">
                    <span>API klíč / Bearer token (uložen pouze na serveru v Cloud SQL)</span>
                    {webhookConfig.hasAuthToken && (
                      <span className="font-mono text-[#10b981]">
                        Uložen token ({webhookConfig.authTokenPreview})
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={whTokenInput}
                    onChange={(e) => setWhTokenInput(e.target.value)}
                    placeholder={
                      webhookConfig.hasAuthToken
                        ? 'Ponechte prázdné pro zachování stávajícího tokenu…'
                        : 'Bearer xxx... nebo API klíč'
                    }
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 font-mono text-xs text-[#f1f5f9]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  {webhookConfig.hasAuthToken && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void saveWebhookConfig({
                          provider: whProvider,
                          webhookUrl: whUrl,
                          authHeaderName: whHeader,
                          clearAuthToken: true,
                          enabled: whEnabled,
                        })
                      }
                      className="cursor-pointer border border-[#ef4444]/40 bg-[#2a1215] px-3 py-1.5 text-[11px] text-[#fca5a5]"
                    >
                      Smazat uložený token
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="crm-save-webhook-btn"
                    className="cursor-pointer border border-[#0098ff] bg-[#0098ff] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0080d8]"
                  >
                    Uložit konfiguraci konektoru
                  </button>
                </div>
              </form>

              <div className="space-y-3 border border-[#2d3340] bg-[#181b22] p-4 text-xs lg:col-span-5">
                <div className="border-b border-[#242934] pb-2 font-bold uppercase tracking-wider text-[#cbd5e1]">
                  Odeslání a diagnostika synchronizace
                </div>

                <div className="space-y-1.5 border border-[#2d3340] bg-[#14161c] p-3 font-mono text-[10.5px]">
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">Poskytovatel:</span>
                    <span className="text-[#f1f5f9]">{CRM_PROVIDER_LABELS[webhookConfig.provider]}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#94a3b8]">Poslední odeslání:</span>
                    <span className="text-[#cbd5e1]">
                      {webhookConfig.lastSyncAt ? webhookConfig.lastSyncAt.slice(0, 19).replace('T', ' ') : 'Nikdy'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94a3b8]">Stav:</span>
                    <span className="truncate text-[#38bdf8]">
                      {webhookConfig.lastSyncStatus || 'Čeká na první test'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10.5px] text-[#94a3b8]">
                    Vybrat zakázku k ručnímu odeslání do externího CRM
                  </label>
                  <select
                    value={whSyncDealId}
                    onChange={(e) => setWhSyncDealId(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-xs text-[#f1f5f9]"
                  >
                    <option value="">— Vyberte zakázku —</option>
                    {deals.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({formatCzk(d.valueInclVatCzk)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy || !whUrl.trim()}
                    onClick={() => void handleDispatchWebhook('crm.test.ping')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 border border-[#0098ff]/60 bg-[#1c2536] px-3 py-2 text-xs font-semibold text-[#38bdf8] hover:bg-[#0098ff] hover:text-white disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Odeslat testovací ping (crm.test.ping)</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !whUrl.trim() || whSyncDealId === ''}
                    onClick={() => void handleDispatchWebhook('crm.deal.sync')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 border border-[#10b981] bg-[#0d241c] px-3 py-2 text-xs font-bold text-[#6ee7b7] hover:bg-[#10b981] hover:text-[#042f2e] disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Synchronizovat vybranou zakázku do CRM</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
