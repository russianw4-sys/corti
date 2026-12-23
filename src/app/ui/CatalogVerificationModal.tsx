import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  LogIn,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth, signInWithGoogle } from '../firebase/firebaseClient';
import {
  ROOF_ELEMENTS_CATEGORY_META,
} from '../../data/cortizo/systemBundleCatalog';
import {
  SYSTEM_CATEGORY_LABELS_CS,
  evaluateSystemBundleReadiness,
  type CortizoSystemBundle,
  type CortizoSystemCategory,
  type ItemProvenanceStatus,
  type TrackedCodeItem,
} from '../../data/cortizo/systemBundleSchema';
import {
  addBundleGlazingRow,
  removeBundleGlazingRow,
  signOffBundleForProduction,
  signOffConnectionJointPreset,
  signOffMountingRule,
  stampHeaderProvenanceOnFilledRows,
  updateBundleBarLengths,
  updateBundleCatalogMeta,
  updateBundleCodeItem,
  updateBundleCutAngle,
  updateBundleGlazingRow,
  updateBundleLimitField,
  updateConnectionJointPackMeta,
  updateConnectionJointPreset,
  updateMountingPackMeta,
  updateMountingRule,
  useVerifiedCatalogStore,
  type TrackedCodeSectionKey,
} from '../stores/verifiedCatalogStore';
import {
  MOUNTING_NORM_CATEGORY_LABELS_CS,
  NORM_RULE_OPERATORS,
} from '../../engineering/mountingNorms/schema';

export type VerificationEditorTab = 'cortizo' | 'mounting' | 'joint';

export interface CatalogVerificationModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly initialTab?: VerificationEditorTab;
  readonly initialSystemId?: string;
  readonly onSelectActiveSystem?: (systemId: string) => void;
  readonly onOpenCloudModal?: () => void;
  readonly onOpenCrmModal?: () => void;
}

const SECTION_LABELS_CS: Readonly<Record<TrackedCodeSectionKey, string>> = {
  profiles: 'Profily',
  gaskets: 'Těsnění',
  brushes: 'Kartáčky',
  hardware: 'Kování',
  cornerCleatsAndConnectors: 'Rohovníky a spojky',
  fasteners: 'Spojovací materiál',
  settingBlocks: 'Podložky pod sklo',
  drainage: 'Odvodnění',
  mullionsAndTransoms: 'Sloupky a příčky',
};

const CODE_SECTIONS_ORDER: readonly TrackedCodeSectionKey[] = [
  'profiles',
  'gaskets',
  'brushes',
  'hardware',
  'cornerCleatsAndConnectors',
  'fasteners',
  'settingBlocks',
  'drainage',
  'mullionsAndTransoms',
];

function parseOptionalNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseOptionalInt(raw: string): number | null {
  const n = parseOptionalNumber(raw);
  if (n === null) return null;
  const i = Math.trunc(n);
  return i >= 1 ? i : null;
}

function parseBarLengthsInput(raw: string): number[] | null {
  const parts = raw
    .split(/[,;\s]+/)
    .map((p) => Number(p.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return parts.length > 0 ? parts : null;
}

function statusBadgeLabelCs(status: ItemProvenanceStatus): string {
  if (status === 'verified') return 'ověřeno';
  if (status === 'needs_review') return 'ke kontrole';
  return 'missing';
}

export function CatalogVerificationModal({
  isOpen,
  onClose,
  initialTab = 'cortizo',
  initialSystemId = 'cor70',
  onSelectActiveSystem,
  onOpenCloudModal,
  onOpenCrmModal,
}: CatalogVerificationModalProps) {
  const bundleOverrides = useVerifiedCatalogStore((s) => s.bundleOverrides);
  const getAllBundles = useVerifiedCatalogStore((s) => s.getAllBundles);
  const mountingNormsPack = useVerifiedCatalogStore((s) => s.mountingNormsPack);
  const connectionJointPack = useVerifiedCatalogStore((s) => s.connectionJointPack);
  const syncStatus = useVerifiedCatalogStore((s) => s.syncStatus);
  const lastSyncError = useVerifiedCatalogStore((s) => s.lastSyncError);
  const lastSyncedAt = useVerifiedCatalogStore((s) => s.lastSyncedAt);

  const loadFromSql = useVerifiedCatalogStore((s) => s.loadFromSql);
  const setBundleDraft = useVerifiedCatalogStore((s) => s.setBundleDraft);
  const setMountingNormsPackDraft = useVerifiedCatalogStore((s) => s.setMountingNormsPackDraft);
  const setConnectionJointPackDraft = useVerifiedCatalogStore((s) => s.setConnectionJointPackDraft);
  const persistBundle = useVerifiedCatalogStore((s) => s.persistBundle);
  const persistMountingPack = useVerifiedCatalogStore((s) => s.persistMountingPack);
  const persistConnectionJointPack = useVerifiedCatalogStore((s) => s.persistConnectionJointPack);
  const resetBundleToDefault = useVerifiedCatalogStore((s) => s.resetBundleToDefault);

  const [sqlUser, setSqlUser] = useState<User | null>(() => auth.currentUser);
  const [sqlBusy, setSqlBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<VerificationEditorTab>(initialTab);
  const [categoryFilter, setCategoryFilter] = useState<CortizoSystemCategory | 'all'>('all');
  const [selectedSystemId, setSelectedSystemId] = useState<string>(initialSystemId);
  const [reviewerDraft, setReviewerDraft] = useState<string>('');
  const [reviewDateDraft, setReviewDateDraft] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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
      if (initialSystemId) setSelectedSystemId(initialSystemId);
      setFeedback(null);
      void loadFromSql();
    }
  }, [isOpen, initialTab, initialSystemId, loadFromSql]);

  const allBundles = useMemo(() => {
    void bundleOverrides;
    return getAllBundles();
  }, [bundleOverrides, getAllBundles]);

  const filteredBundles = useMemo(() => {
    if (categoryFilter === 'all') return allBundles;
    if (categoryFilter === 'roof_elements') return [];
    return allBundles.filter((b) => b.category === categoryFilter);
  }, [allBundles, categoryFilter]);

  const activeBundle: CortizoSystemBundle = useMemo(
    () =>
      allBundles.find((b) => b.id === selectedSystemId) ??
      allBundles[0]!,
    [allBundles, selectedSystemId],
  );

  const bundleReadiness = useMemo(
    () => evaluateSystemBundleReadiness(activeBundle),
    [activeBundle],
  );

  const verifiedCounts = useMemo(() => {
    const systemsVerified = allBundles.filter((b) => b.verificationStatus === 'overeno').length;
    const normsVerified = mountingNormsPack.rules.filter(
      (r) => r.verificationStatus === 'verified',
    ).length;
    const jointVerified = connectionJointPack.presets.filter(
      (p) => p.verificationStatus === 'verified',
    ).length;
    return {
      systemsVerified,
      systemsTotal: allBundles.length,
      normsVerified,
      normsTotal: mountingNormsPack.rules.length,
      jointVerified,
      jointTotal: connectionJointPack.presets.length,
    };
  }, [allBundles, mountingNormsPack.rules, connectionJointPack.presets]);

  if (!isOpen) return null;

  const handleDirectGoogleSqlLogin = async () => {
    setFeedback(null);
    setSqlBusy(true);
    try {
      await signInWithGoogle();
      await loadFromSql();
      const err = useVerifiedCatalogStore.getState().lastSyncError;
      if (err) {
        setFeedback({ kind: 'err', text: err });
      } else {
        setFeedback({
          kind: 'ok',
          text: 'Přihlášení úspěšné — záznamy Cortizo a norem ČSN načteny z Cloud SQL.',
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Přihlášení Google se nezdařilo.',
      });
    } finally {
      setSqlBusy(false);
    }
  };

  const handleRefreshFromSql = async () => {
    setFeedback(null);
    setSqlBusy(true);
    try {
      await loadFromSql();
      const state = useVerifiedCatalogStore.getState();
      if (state.lastSyncError) {
        setFeedback({ kind: 'err', text: state.lastSyncError });
      } else {
        setFeedback({
          kind: 'ok',
          text: 'Data Cortizo systémů a norem ČSN byla obnovena z databáze Cloud SQL.',
        });
      }
    } finally {
      setSqlBusy(false);
    }
  };

  const todayIso = reviewDateDraft.trim() || new Date().toISOString().slice(0, 10);

  const handleSaveBundle = async () => {
    setFeedback(null);
    const res = await persistBundle(activeBundle);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.errorCs ?? 'Uložení se nezdařilo.' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: res.savedToSql
        ? `Změny systému „${activeBundle.name}“ uloženy do Cloud SQL.`
        : `Změny systému „${activeBundle.name}“ uloženy jako lokální návrh (pro Cloud SQL se přihlaste).`,
    });
  };

  const handleStampHeader = () => {
    setFeedback(null);
    const who = reviewerDraft.trim() || activeBundle.catalog.verifiedBy || '';
    if (!activeBundle.catalog.catalogName || !activeBundle.catalog.catalogRevision || !activeBundle.catalog.page) {
      setFeedback({
        kind: 'err',
        text: 'Vyplňte v hlavičce Název katalogu, Revizi a Stranu před propisováním k vyplněným řádkům.',
      });
      return;
    }
    const next = stampHeaderProvenanceOnFilledRows(activeBundle, who, todayIso);
    if (next === activeBundle) {
      setFeedback({
        kind: 'err',
        text: 'Zadejte platné jméno lidského ověřovatele (AI ani auto podpisy nejsou povoleny).',
      });
      return;
    }
    setBundleDraft(next);
    setFeedback({
      kind: 'ok',
      text: 'Zdroj katalogu z hlavičky zapsán ke všem vyplněným řádkům (prázdné zůstaly „missing“).',
    });
  };

  const handleSignOffBundle = async () => {
    setFeedback(null);
    const who = reviewerDraft.trim() || activeBundle.catalog.verifiedBy || '';
    const res = signOffBundleForProduction(activeBundle, who, todayIso);
    setBundleDraft(res.bundle);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.errorCs ?? 'Ověření nelze dokončit.' });
      return;
    }
    const saved = await persistBundle(res.bundle);
    if (!saved.ok) {
      setFeedback({ kind: 'err', text: saved.errorCs ?? 'Chyba zápisu do Cloud SQL.' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: saved.savedToSql
        ? `Systém „${res.bundle.name}“ ručně ověřen pro výrobu a uložen do Cloud SQL.`
        : `Systém „${res.bundle.name}“ ručně ověřen pro výrobu (lokální režim — pro Cloud SQL se přihlaste).`,
    });
  };

  const handleSaveMountingPack = async () => {
    setFeedback(null);
    const res = await persistMountingPack(mountingNormsPack);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.errorCs ?? 'Uložení balíku norem selhalo.' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: res.savedToSql
        ? `Balík Montáž a normy (${mountingNormsPack.edition}) uložen do Cloud SQL.`
        : `Balík Montáž a normy (${mountingNormsPack.edition}) uložen lokálně.`,
    });
  };

  const handleVerifyMountingRule = async (ruleId: string, rowVerifier?: string | null) => {
    setFeedback(null);
    const who = (rowVerifier ?? '').trim() || reviewerDraft.trim();
    const signed = signOffMountingRule(mountingNormsPack, ruleId, who, todayIso);
    if (!signed.ok) {
      setFeedback({ kind: 'err', text: signed.errorCs ?? 'Nelze ověřit pravidlo.' });
      return;
    }
    setMountingNormsPackDraft(signed.pack);
    const saved = await persistMountingPack(signed.pack);
    setFeedback(
      saved.ok
        ? {
            kind: 'ok',
            text: saved.savedToSql
              ? 'Pravidlo normy ověřeno a uloženo do Cloud SQL.'
              : 'Pravidlo normy ověřeno (lokální režim).',
          }
        : { kind: 'err', text: saved.errorCs ?? 'Chyba uložení do Cloud SQL.' },
    );
  };

  const handleSaveJointPack = async () => {
    setFeedback(null);
    const res = await persistConnectionJointPack(connectionJointPack);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.errorCs ?? 'Uložení norem spáry selhalo.' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: res.savedToSql
        ? `Balík Připojovací spára a dilatace (${connectionJointPack.edition}) uložen do Cloud SQL.`
        : `Balík Připojovací spára a dilatace (${connectionJointPack.edition}) uložen lokálně.`,
    });
  };

  const handleVerifyJointPreset = async (presetId: string, rowVerifier?: string | null) => {
    setFeedback(null);
    const who = (rowVerifier ?? '').trim() || reviewerDraft.trim();
    const signed = signOffConnectionJointPreset(connectionJointPack, presetId, who, todayIso);
    if (!signed.ok) {
      setFeedback({ kind: 'err', text: signed.errorCs ?? 'Nelze ověřit normu spáry.' });
      return;
    }
    setConnectionJointPackDraft(signed.pack);
    const saved = await persistConnectionJointPack(signed.pack);
    setFeedback(
      saved.ok
        ? {
            kind: 'ok',
            text: saved.savedToSql
              ? 'Norma připojovací spáry ověřena a uložena do Cloud SQL.'
              : 'Norma připojovací spáry ověřena (lokální režim).',
          }
        : { kind: 'err', text: saved.errorCs ?? 'Chyba uložení do Cloud SQL.' },
    );
  };

  return (
    <div
      data-testid="catalog-verification-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Editor a ruční ověřování dat Cortizo a norem"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 font-sans backdrop-blur-sm"
    >
      <div className="flex h-[92vh] w-[96vw] max-w-[1320px] flex-col border border-[#2d3340] bg-[#14161c] text-[#cbd5e1] shadow-2xl">
        {/* Záhlaví */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d3340] bg-[#181b22] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#0098ff]" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#f1f5f9]">
                Editor katalogových dat Cortizo &amp; norem (Ruční ověřování výroby)
              </h2>
              <p className="text-[10.5px] text-[#94a3b8]">
                Žádná hodnota není vymyšlena. Výroba (BOM, nářez, sklo, G-kód) se odemkne až po vyplnění zdroje, revize, strany a ručního podpisu.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden xl:inline-flex items-center border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[10px] text-[#94a3b8]">
              Cortizo {verifiedCounts.systemsVerified}/{verifiedCounts.systemsTotal} · ČSN{' '}
              {verifiedCounts.normsVerified}/{verifiedCounts.normsTotal} · Spára{' '}
              {verifiedCounts.jointVerified}/{verifiedCounts.jointTotal}
            </span>

            <span
              data-testid="catalog-sql-sync-badge"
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
                  ? 'Cloud SQL synchronizováno'
                  : syncStatus === 'loading'
                    ? 'Načítám Cloud SQL…'
                    : syncStatus === 'error'
                      ? 'Chyba Cloud SQL'
                      : 'Lokální pracovní návrh'}
              </span>
            </span>

            {sqlUser ? (
              <>
                <span className="hidden md:inline-block max-w-[160px] truncate font-mono text-[10px] text-[#94a3b8]">
                  {sqlUser.email ?? 'Přihlášen'}
                </span>
                <button
                  type="button"
                  data-testid="catalog-sql-refresh-btn"
                  disabled={sqlBusy || syncStatus === 'loading'}
                  onClick={() => void handleRefreshFromSql()}
                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 border border-[#0098ff]/50 bg-[#1c2536] px-2.5 py-1 text-[10.5px] font-semibold text-[#38bdf8] hover:bg-[#0098ff] hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${sqlBusy || syncStatus === 'loading' ? 'animate-spin' : ''}`} />
                  <span>Načíst z Cloud SQL</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="catalog-sql-login-btn"
                disabled={sqlBusy}
                onClick={() => void handleDirectGoogleSqlLogin()}
                className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 border border-[#0098ff]/50 bg-[#1c2536] px-2.5 py-1 text-[10.5px] font-semibold text-[#38bdf8] hover:bg-[#0098ff] hover:text-white disabled:opacity-50"
              >
                <LogIn className="h-3 w-3" />
                <span>Přihlásit Cloud SQL</span>
              </button>
            )}

            {onOpenCrmModal && (
              <button
                type="button"
                data-testid="catalog-open-crm-btn"
                onClick={onOpenCrmModal}
                className="cursor-pointer whitespace-nowrap shrink-0 border border-[#0098ff]/50 bg-[#152236] px-2 py-1 text-[10.5px] font-semibold text-[#60a5fa] hover:bg-[#0098ff] hover:text-white"
              >
                CRM &amp; Zakázky
              </button>
            )}

            {onOpenCloudModal && (
              <button
                type="button"
                onClick={onOpenCloudModal}
                className="cursor-pointer whitespace-nowrap shrink-0 border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[10.5px] font-semibold text-[#cbd5e1] hover:border-[#0098ff] hover:text-white"
              >
                Zakázky SQL
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Zavřít editor ověření"
              className="cursor-pointer border border-[#2d3340] bg-[#14161c] p-1 text-[#94a3b8] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Karty */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d3340] bg-[#181b22] px-4 py-1.5 text-xs">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'cortizo' as const, label: '1. Katalogy Cortizo (12 systémů)' },
              { id: 'mounting' as const, label: '2. Montáž a normy (7 oblastí)' },
              { id: 'joint' as const, label: '3. Připojovací spára a dilatace' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setFeedback(null);
                }}
                className={`cursor-pointer whitespace-nowrap shrink-0 border px-3 py-1 text-[11px] font-semibold transition-colors ${
                  activeTab === t.id
                    ? 'border-[#0098ff] bg-[#1c2536] text-[#0098ff]'
                    : 'border-transparent text-[#94a3b8] hover:bg-[#20242d] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <label className="flex items-center gap-1">
              <span className="whitespace-nowrap text-[#94a3b8]">Ověřovatel:</span>
              <input
                type="text"
                value={reviewerDraft}
                onChange={(e) => setReviewerDraft(e.target.value)}
                placeholder="Jméno Příjmení"
                className="w-40 border border-[#2d3340] bg-[#14161c] px-2 py-0.5 text-[11px] text-[#f1f5f9] focus:border-[#0098ff] focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1">
              <span className="whitespace-nowrap text-[#94a3b8]">Datum:</span>
              <input
                type="text"
                value={reviewDateDraft}
                onChange={(e) => setReviewDateDraft(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="w-28 border border-[#2d3340] bg-[#14161c] px-2 py-0.5 font-mono text-[11px] text-[#f1f5f9] focus:border-[#0098ff] focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Zpětná vazba */}
        {(feedback || lastSyncError) && (
          <div
            className={`flex items-center gap-2 border-b px-4 py-1.5 text-[11px] ${
              feedback?.kind === 'ok'
                ? 'border-[#10b981]/40 bg-[#0d241c] text-[#6ee7b7]'
                : 'border-[#ef4444]/40 bg-[#2a1215] text-[#fca5a5]'
            }`}
          >
            {feedback?.kind === 'ok' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback?.text ?? lastSyncError}</span>
          </div>
        )}

        {/* Obsah */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-4 text-xs">
          {/* TAB 1: KATALOGY CORTIZO */}
          {activeTab === 'cortizo' && (
            <div className="space-y-4">
              {/* Filtr kategorií + výběr systému */}
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2d3340] bg-[#181b22] p-2.5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className={`cursor-pointer whitespace-nowrap shrink-0 border px-2 py-1 text-[10.5px] font-semibold ${
                      categoryFilter === 'all'
                        ? 'border-[#0098ff] bg-[#1c2536] text-[#0098ff]'
                        : 'border-[#2d3340] bg-[#14161c] text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    Všechny (12)
                  </button>
                  {(['sliding', 'doors', 'windows', 'fanlights', 'roof_elements'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`cursor-pointer whitespace-nowrap shrink-0 border px-2 py-1 text-[10.5px] font-semibold ${
                        categoryFilter === cat
                          ? 'border-[#0098ff] bg-[#1c2536] text-[#0098ff]'
                          : 'border-[#2d3340] bg-[#14161c] text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      {SYSTEM_CATEGORY_LABELS_CS[cat]}
                    </button>
                  ))}
                </div>

                {categoryFilter !== 'roof_elements' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-[#94a3b8]">Aktivní systém:</span>
                      <select
                        value={activeBundle.id}
                        onChange={(e) => {
                          setSelectedSystemId(e.target.value);
                          setFeedback(null);
                        }}
                        className="border border-[#2d3340] bg-[#14161c] px-2 py-1 font-semibold text-[#f1f5f9]"
                      >
                        {filteredBundles.map((b) => (
                          <option key={b.id} value={b.id}>
                            {SYSTEM_CATEGORY_LABELS_CS[b.category]} · {b.name} ({b.verificationStatus})
                          </option>
                        ))}
                      </select>
                    </label>
                    {onSelectActiveSystem && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectActiveSystem(activeBundle.id);
                          setFeedback({
                            kind: 'ok',
                            text: `Systém „${activeBundle.name}“ nastaven jako aktivní pro tuto zakázku.`,
                          });
                        }}
                        className="cursor-pointer whitespace-nowrap shrink-0 border border-[#2d3340] bg-[#14161c] px-2.5 py-1 text-[10.5px] font-semibold text-[#cbd5e1] hover:border-[#0098ff] hover:text-[#0098ff]"
                      >
                        Použít v zakázce
                      </button>
                    )}
                  </div>
                )}
              </div>

              {categoryFilter === 'roof_elements' ? (
                <div className="border border-[#f59e0b]/40 bg-[#271f0f] p-4 text-xs text-[#fde68a]">
                  <div className="font-bold uppercase text-[#fbbf24]">
                    {ROOF_ELEMENTS_CATEGORY_META.labelCs} — prázdná kategorie
                  </div>
                  <p className="mt-1">{ROOF_ELEMENTS_CATEGORY_META.noticeCs}</p>
                </div>
              ) : (
                <>
                  {/* Stav systému + akce schválení */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2d3340] bg-[#181b22] p-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#f1f5f9]">{activeBundle.name}</span>
                        <span className="font-mono text-[10.5px] text-[#94a3b8]">
                          ({SYSTEM_CATEGORY_LABELS_CS[activeBundle.category]})
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            bundleReadiness.readyForProduction
                              ? 'border-[#10b981]/50 bg-[#0d241c] text-[#34d399]'
                              : 'border-[#ef4444]/50 bg-[#2a1215] text-[#f87171]'
                          }`}
                        >
                          {bundleReadiness.readyForProduction ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {bundleReadiness.readyForProduction ? 'OVĚŘENO PRO VÝROBU' : 'NEOVĚŘENO — VÝROBA BLOKOVÁNA'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94a3b8]">
                        {bundleReadiness.summaryCs}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleStampHeader}
                        className="cursor-pointer whitespace-nowrap shrink-0 border border-[#2d3340] bg-[#14161c] px-2.5 py-1.5 text-[11px] font-semibold text-[#cbd5e1] hover:border-[#0098ff] hover:text-[#0098ff]"
                      >
                        Propsat zdroj z hlavičky k vyplněným
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveBundle()}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 border border-[#2d3340] bg-[#14161c] px-3 py-1.5 text-[11px] font-semibold text-[#f1f5f9] hover:border-[#0098ff]"
                      >
                        <Save className="h-3.5 w-3.5 text-[#0098ff]" />
                        <span>Uložit změny</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSignOffBundle()}
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 border border-[#10b981] bg-[#0d241c] px-3 py-1.5 text-[11px] font-bold text-[#6ee7b7] hover:bg-[#10b981] hover:text-[#042f2e]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Ručně ověřit pro výrobu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void resetBundleToDefault(activeBundle.id).then(() => {
                            setFeedback({ kind: 'ok', text: `Systém „${activeBundle.name}“ obnoven do prázdného stavu.` });
                          });
                        }}
                        title="Resetovat na výchozí neověřenou šablonu"
                        className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 border border-[#2d3340] bg-[#14161c] px-2 py-1.5 text-[11px] text-[#94a3b8] hover:border-[#ef4444] hover:text-[#f87171]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Hlavička katalogu systému */}
                  <div className="border border-[#2d3340] bg-[#181b22] p-3">
                    <div className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-[#94a3b8]">
                      Metadata katalogu systému ({activeBundle.allowanceSetRef})
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                      <label className="space-y-0.5 text-[10.5px] sm:col-span-2">
                        <span className="text-[#94a3b8]">Název katalogu</span>
                        <input
                          type="text"
                          value={activeBundle.catalog.catalogName ?? ''}
                          placeholder="např. Cortizo COR 70 Technický katalog"
                          onChange={(e) =>
                            setBundleDraft(updateBundleCatalogMeta(activeBundle, { catalogName: e.target.value }))
                          }
                          className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[#f1f5f9]"
                        />
                      </label>
                      <label className="space-y-0.5 text-[10.5px]">
                        <span className="text-[#94a3b8]">Revize katalogu</span>
                        <input
                          type="text"
                          value={activeBundle.catalog.catalogRevision ?? ''}
                          placeholder="např. 2025-04"
                          onChange={(e) =>
                            setBundleDraft(updateBundleCatalogMeta(activeBundle, { catalogRevision: e.target.value }))
                          }
                          className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#f1f5f9]"
                        />
                      </label>
                      <label className="space-y-0.5 text-[10.5px]">
                        <span className="text-[#94a3b8]">Strana v katalogu</span>
                        <input
                          type="number"
                          min={1}
                          value={activeBundle.catalog.page ?? ''}
                          placeholder="str."
                          onChange={(e) =>
                            setBundleDraft(updateBundleCatalogMeta(activeBundle, { page: parseOptionalInt(e.target.value) }))
                          }
                          className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#f1f5f9]"
                        />
                      </label>
                      <div className="space-y-0.5 text-[10.5px]">
                        <span className="text-[#94a3b8]">Ověření hlavičky</span>
                        <div className="border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[10px] text-[#cbd5e1]">
                          {activeBundle.catalog.verifiedBy
                            ? `${activeBundle.catalog.verifiedBy} (${activeBundle.catalog.verifiedAt ?? ''})`
                            : 'missing'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* A. Profily a komponenty */}
                  <div className="overflow-x-auto border border-[#2d3340] bg-[#181b22]">
                    <div className="border-b border-[#2d3340] bg-[#14161c] px-3 py-2 text-[10.5px] font-bold uppercase tracking-wider text-[#f1f5f9]">
                      Profily, těsnění, kartáčky, kování, rohovníky, spojovací materiál, podložky, odvodnění a sloupky
                    </div>
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="border-b border-[#2d3340] bg-[#14161c] text-[10px] uppercase text-[#94a3b8]">
                        <tr>
                          <th className="px-2 py-1.5">Sekce</th>
                          <th className="px-2 py-1.5">Položka</th>
                          <th className="px-2 py-1.5">Kód / Specifikace</th>
                          <th className="px-2 py-1.5">Katalog</th>
                          <th className="px-2 py-1.5">Revize</th>
                          <th className="px-2 py-1.5 w-16">Str.</th>
                          <th className="px-2 py-1.5">Ověřil</th>
                          <th className="px-2 py-1.5 w-28">Datum</th>
                          <th className="px-2 py-1.5">Stav</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2d3340]/50">
                        {CODE_SECTIONS_ORDER.flatMap((sectionKey) =>
                          activeBundle[sectionKey].map((item: TrackedCodeItem) => (
                            <tr key={`${sectionKey}.${item.key}`} className="hover:bg-[#1f2430]">
                              <td className="whitespace-nowrap px-2 py-1 text-[10px] text-[#94a3b8]">
                                {SECTION_LABELS_CS[sectionKey]}
                              </td>
                              <td className="px-2 py-1 font-medium text-[#e2e8f0]">
                                {item.labelCs}
                                {item.unit && (
                                  <span className="ml-1 font-mono text-[9.5px] text-[#64748b]">[{item.unit}]</span>
                                )}
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={item.code ?? ''}
                                  placeholder="missing"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleCodeItem(activeBundle, sectionKey, item.key, {
                                        code: e.target.value,
                                      }),
                                    )
                                  }
                                  className="w-32 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#0098ff]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={item.provenance.catalogName ?? ''}
                                  placeholder="Katalog"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleCodeItem(activeBundle, sectionKey, item.key, {
                                        catalogName: e.target.value,
                                      }),
                                    )
                                  }
                                  className="w-28 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={item.provenance.catalogRevision ?? ''}
                                  placeholder="Rev."
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleCodeItem(activeBundle, sectionKey, item.key, {
                                        catalogRevision: e.target.value,
                                      }),
                                    )
                                  }
                                  className="w-20 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="number"
                                  min={1}
                                  value={item.provenance.page ?? ''}
                                  placeholder="str."
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleCodeItem(activeBundle, sectionKey, item.key, {
                                        page: parseOptionalInt(e.target.value),
                                      }),
                                    )
                                  }
                                  className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={item.provenance.verifiedBy ?? ''}
                                  placeholder="Ověřil"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleCodeItem(activeBundle, sectionKey, item.key, {
                                        verifiedBy: e.target.value,
                                        status: 'verified',
                                      }),
                                    )
                                  }
                                  className="w-28 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={item.provenance.verifiedAt ?? ''}
                                  placeholder="YYYY-MM-DD"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleCodeItem(activeBundle, sectionKey, item.key, {
                                        verifiedAt: e.target.value,
                                        status: 'verified',
                                      }),
                                    )
                                  }
                                  className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                                />
                              </td>
                              <td className="whitespace-nowrap px-2 py-1 font-mono text-[10px]">
                                <span
                                  className={
                                    item.provenance.status === 'verified'
                                      ? 'text-[#34d399]'
                                      : item.provenance.status === 'needs_review'
                                        ? 'text-[#fbbf24]'
                                        : 'text-[#f87171]'
                                  }
                                >
                                  {statusBadgeLabelCs(item.provenance.status)}
                                </span>
                              </td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* B. Řezné odpočty a úhly */}
                  <div className="overflow-x-auto border border-[#2d3340] bg-[#181b22]">
                    <div className="border-b border-[#2d3340] bg-[#14161c] px-3 py-2 text-[10.5px] font-bold uppercase tracking-wider text-[#f1f5f9]">
                      Řezné odpočty a úhly
                    </div>
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="border-b border-[#2d3340] bg-[#14161c] text-[10px] uppercase text-[#94a3b8]">
                        <tr>
                          <th className="px-2 py-1.5">Typ spoje</th>
                          <th className="px-2 py-1.5">Úhel L (°)</th>
                          <th className="px-2 py-1.5">Úhel P (°)</th>
                          <th className="px-2 py-1.5">Odpočet (mm)</th>
                          <th className="px-2 py-1.5">Katalog</th>
                          <th className="px-2 py-1.5">Revize</th>
                          <th className="px-2 py-1.5">Str.</th>
                          <th className="px-2 py-1.5">Ověřil</th>
                          <th className="px-2 py-1.5">Datum</th>
                          <th className="px-2 py-1.5">Stav</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2d3340]/50">
                        {activeBundle.cutAnglesAndDeductions.map((entry) => (
                          <tr key={entry.jointKind} className="hover:bg-[#1f2430]">
                            <td className="px-2 py-1 font-medium text-[#e2e8f0]">{entry.labelCs}</td>
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                step="0.5"
                                value={entry.angleStartDeg ?? ''}
                                placeholder="missing"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      angleStartDeg: parseOptionalNumber(e.target.value),
                                    }),
                                  )
                                }
                                className="w-16 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#0098ff]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                step="0.5"
                                value={entry.angleEndDeg ?? ''}
                                placeholder="missing"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      angleEndDeg: parseOptionalNumber(e.target.value),
                                    }),
                                  )
                                }
                                className="w-16 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#0098ff]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                step="0.1"
                                value={entry.deductionMm ?? ''}
                                placeholder="missing"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      deductionMm: parseOptionalNumber(e.target.value),
                                    }),
                                  )
                                }
                                className="w-20 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#0098ff]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={entry.provenance.catalogName ?? ''}
                                placeholder="Katalog"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      catalogName: e.target.value,
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={entry.provenance.catalogRevision ?? ''}
                                placeholder="Rev."
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      catalogRevision: e.target.value,
                                    }),
                                  )
                                }
                                className="w-20 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                min={1}
                                value={entry.provenance.page ?? ''}
                                placeholder="str."
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      page: parseOptionalInt(e.target.value),
                                    }),
                                  )
                                }
                                className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={entry.provenance.verifiedBy ?? ''}
                                placeholder="Ověřil"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      verifiedBy: e.target.value,
                                      status: 'verified',
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={entry.provenance.verifiedAt ?? ''}
                                placeholder="YYYY-MM-DD"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleCutAngle(activeBundle, entry.jointKind, {
                                      verifiedAt: e.target.value,
                                      status: 'verified',
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                              />
                            </td>
                            <td className="whitespace-nowrap px-2 py-1 font-mono text-[10px]">
                              <span
                                className={
                                  entry.provenance.status === 'verified'
                                    ? 'text-[#34d399]'
                                    : entry.provenance.status === 'needs_review'
                                      ? 'text-[#fbbf24]'
                                      : 'text-[#f87171]'
                                }
                              >
                                {statusBadgeLabelCs(entry.provenance.status)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* C. Zasklívací tabulka */}
                  <div className="overflow-x-auto border border-[#2d3340] bg-[#181b22]">
                    <div className="flex items-center justify-between border-b border-[#2d3340] bg-[#14161c] px-3 py-2">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#f1f5f9]">
                        Zasklívací tabulka (tloušťka skla → lišta + těsnění + podložka)
                      </span>
                      <button
                        type="button"
                        onClick={() => setBundleDraft(addBundleGlazingRow(activeBundle))}
                        className="inline-flex cursor-pointer items-center gap-1 border border-[#2d3340] bg-[#181b22] px-2 py-0.5 text-[10.5px] font-semibold text-[#38bdf8] hover:border-[#0098ff]"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Přidat rozsah skla</span>
                      </button>
                    </div>
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="border-b border-[#2d3340] bg-[#14161c] text-[10px] uppercase text-[#94a3b8]">
                        <tr>
                          <th className="px-2 py-1.5">Min (mm)</th>
                          <th className="px-2 py-1.5">Max (mm)</th>
                          <th className="px-2 py-1.5">Zaskl. lišta</th>
                          <th className="px-2 py-1.5">Vnější guma</th>
                          <th className="px-2 py-1.5">Vnitřní guma</th>
                          <th className="px-2 py-1.5">Podložka</th>
                          <th className="px-2 py-1.5">Str.</th>
                          <th className="px-2 py-1.5">Ověřil</th>
                          <th className="px-2 py-1.5">Stav</th>
                          <th className="px-2 py-1.5"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2d3340]/50">
                        {activeBundle.glazingTable.map((row) => (
                          <tr key={row.id} className="hover:bg-[#1f2430]">
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                min={1}
                                value={row.glassThicknessMinMm ?? ''}
                                placeholder="min"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      glassThicknessMinMm: parseOptionalNumber(e.target.value),
                                    }),
                                  )
                                }
                                className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#0098ff]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                min={1}
                                value={row.glassThicknessMaxMm ?? ''}
                                placeholder="max"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      glassThicknessMaxMm: parseOptionalNumber(e.target.value),
                                    }),
                                  )
                                }
                                className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#0098ff]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={row.glazingBeadCode ?? ''}
                                placeholder="missing"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      glazingBeadCode: e.target.value,
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={row.outerGasketCode ?? ''}
                                placeholder="missing"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      outerGasketCode: e.target.value,
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={row.innerGasketCode ?? ''}
                                placeholder="missing"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      innerGasketCode: e.target.value,
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={row.settingBlockCode ?? ''}
                                placeholder="volitelné"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      settingBlockCode: e.target.value,
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="number"
                                min={1}
                                value={row.provenance.page ?? ''}
                                placeholder="str."
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      page: parseOptionalInt(e.target.value),
                                    }),
                                  )
                                }
                                className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#cbd5e1]"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={row.provenance.verifiedBy ?? ''}
                                placeholder="Ověřil"
                                onChange={(e) =>
                                  setBundleDraft(
                                    updateBundleGlazingRow(activeBundle, row.id, {
                                      verifiedBy: e.target.value,
                                      verifiedAt: row.provenance.verifiedAt ?? todayIso,
                                      status: 'verified',
                                    }),
                                  )
                                }
                                className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                              />
                            </td>
                            <td className="whitespace-nowrap px-2 py-1 font-mono text-[10px]">
                              <span
                                className={
                                  row.provenance.status === 'verified'
                                    ? 'text-[#34d399]'
                                    : row.provenance.status === 'needs_review'
                                      ? 'text-[#fbbf24]'
                                      : 'text-[#f87171]'
                                }
                              >
                                {statusBadgeLabelCs(row.provenance.status)}
                              </span>
                            </td>
                            <td className="px-2 py-1 text-right">
                              <button
                                type="button"
                                title="Odstranit řádek"
                                onClick={() => setBundleDraft(removeBundleGlazingRow(activeBundle, row.id))}
                                className="cursor-pointer p-1 text-[#64748b] hover:text-[#f87171]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* D. Maximální rozměry, hmotnost a délky tyčí */}
                  <div className="overflow-x-auto border border-[#2d3340] bg-[#181b22]">
                    <div className="border-b border-[#2d3340] bg-[#14161c] px-3 py-2 text-[10.5px] font-bold uppercase tracking-wider text-[#f1f5f9]">
                      Maximální rozměry křídla, hmotnost a katalogové délky tyčí
                    </div>
                    <table className="w-full border-collapse text-left text-[11px]">
                      <thead className="border-b border-[#2d3340] bg-[#14161c] text-[10px] uppercase text-[#94a3b8]">
                        <tr>
                          <th className="px-2 py-1.5">Parametr</th>
                          <th className="px-2 py-1.5">Hodnota</th>
                          <th className="px-2 py-1.5">Katalog</th>
                          <th className="px-2 py-1.5">Revize</th>
                          <th className="px-2 py-1.5">Str.</th>
                          <th className="px-2 py-1.5">Ověřil</th>
                          <th className="px-2 py-1.5">Datum</th>
                          <th className="px-2 py-1.5">Stav</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2d3340]/50">
                        {(
                          [
                            ['maxSashWidthMm', 'Maximální šířka křídla (mm)'],
                            ['maxSashHeightMm', 'Maximální výška křídla (mm)'],
                            ['maxSashWeightKg', 'Maximální hmotnost křídla (kg)'],
                            ['maxGlassAreaM2', 'Maximální plocha skla (m²)'],
                          ] as const
                        ).map(([key, label]) => {
                          const field = activeBundle.limits[key];
                          return (
                            <tr key={key} className="hover:bg-[#1f2430]">
                              <td className="px-2 py-1 font-medium text-[#e2e8f0]">{label}</td>
                              <td className="px-2 py-1">
                                <input
                                  type="number"
                                  step="0.1"
                                  value={field.value ?? ''}
                                  placeholder="missing"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleLimitField(activeBundle, key, {
                                        value: parseOptionalNumber(e.target.value),
                                      }),
                                    )
                                  }
                                  className="w-28 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#0098ff]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={field.provenance.catalogName ?? ''}
                                  placeholder="Katalog"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleLimitField(activeBundle, key, { catalogName: e.target.value }),
                                    )
                                  }
                                  className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={field.provenance.catalogRevision ?? ''}
                                  placeholder="Rev."
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleLimitField(activeBundle, key, { catalogRevision: e.target.value }),
                                    )
                                  }
                                  className="w-20 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="number"
                                  min={1}
                                  value={field.provenance.page ?? ''}
                                  placeholder="str."
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleLimitField(activeBundle, key, {
                                        page: parseOptionalInt(e.target.value),
                                      }),
                                    )
                                  }
                                  className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={field.provenance.verifiedBy ?? ''}
                                  placeholder="Ověřil"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleLimitField(activeBundle, key, {
                                        verifiedBy: e.target.value,
                                        status: 'verified',
                                      }),
                                    )
                                  }
                                  className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                                />
                              </td>
                              <td className="px-2 py-1">
                                <input
                                  type="text"
                                  value={field.provenance.verifiedAt ?? ''}
                                  placeholder="YYYY-MM-DD"
                                  onChange={(e) =>
                                    setBundleDraft(
                                      updateBundleLimitField(activeBundle, key, {
                                        verifiedAt: e.target.value,
                                        status: 'verified',
                                      }),
                                    )
                                  }
                                  className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                                />
                              </td>
                              <td className="whitespace-nowrap px-2 py-1 font-mono text-[10px]">
                                <span
                                  className={
                                    field.provenance.status === 'verified'
                                      ? 'text-[#34d399]'
                                      : field.provenance.status === 'needs_review'
                                        ? 'text-[#fbbf24]'
                                        : 'text-[#f87171]'
                                  }
                                >
                                  {statusBadgeLabelCs(field.provenance.status)}
                                </span>
                              </td>
                            </tr>
                          );
                        })}

                        <tr className="hover:bg-[#1f2430]">
                          <td className="px-2 py-1 font-medium text-[#e2e8f0]">
                            Délky skladových tyčí (mm, oddělené čárkou)
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={activeBundle.barLengthsMm.value?.join(', ') ?? ''}
                              placeholder="např. 6500"
                              onChange={(e) =>
                                setBundleDraft(
                                  updateBundleBarLengths(activeBundle, {
                                    value: parseBarLengthsInput(e.target.value),
                                  }),
                                )
                              }
                              className="w-28 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#0098ff]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={activeBundle.barLengthsMm.provenance.catalogName ?? ''}
                              placeholder="Katalog"
                              onChange={(e) =>
                                setBundleDraft(
                                  updateBundleBarLengths(activeBundle, { catalogName: e.target.value }),
                                )
                              }
                              className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={activeBundle.barLengthsMm.provenance.catalogRevision ?? ''}
                              placeholder="Rev."
                              onChange={(e) =>
                                setBundleDraft(
                                  updateBundleBarLengths(activeBundle, { catalogRevision: e.target.value }),
                                )
                              }
                              className="w-20 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="number"
                              min={1}
                              value={activeBundle.barLengthsMm.provenance.page ?? ''}
                              placeholder="str."
                              onChange={(e) =>
                                setBundleDraft(
                                  updateBundleBarLengths(activeBundle, {
                                    page: parseOptionalInt(e.target.value),
                                  }),
                                )
                              }
                              className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono tabular-nums text-[#cbd5e1]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={activeBundle.barLengthsMm.provenance.verifiedBy ?? ''}
                              placeholder="Ověřil"
                              onChange={(e) =>
                                setBundleDraft(
                                  updateBundleBarLengths(activeBundle, {
                                    verifiedBy: e.target.value,
                                    status: 'verified',
                                  }),
                                )
                              }
                              className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                            />
                          </td>
                          <td className="px-2 py-1">
                            <input
                              type="text"
                              value={activeBundle.barLengthsMm.provenance.verifiedAt ?? ''}
                              placeholder="YYYY-MM-DD"
                              onChange={(e) =>
                                setBundleDraft(
                                  updateBundleBarLengths(activeBundle, {
                                    verifiedAt: e.target.value,
                                    status: 'verified',
                                  }),
                                )
                              }
                              className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                            />
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 font-mono text-[10px]">
                            <span
                              className={
                                activeBundle.barLengthsMm.provenance.status === 'verified'
                                  ? 'text-[#34d399]'
                                  : activeBundle.barLengthsMm.provenance.status === 'needs_review'
                                    ? 'text-[#fbbf24]'
                                    : 'text-[#f87171]'
                              }
                            >
                              {statusBadgeLabelCs(activeBundle.barLengthsMm.provenance.status)}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: MONTÁŽ A NORMY */}
          {activeTab === 'mounting' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2d3340] bg-[#181b22] p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-[#94a3b8]">Vydání balíku:</span>
                    <input
                      type="text"
                      value={mountingNormsPack.edition}
                      onChange={(e) =>
                        setMountingNormsPackDraft(
                          updateMountingPackMeta(mountingNormsPack, { edition: e.target.value }),
                        )
                      }
                      className="w-48 border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#f1f5f9]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-[#94a3b8]">Účinnost od:</span>
                    <input
                      type="text"
                      value={mountingNormsPack.effectiveFrom ?? ''}
                      placeholder="YYYY-MM-DD"
                      onChange={(e) =>
                        setMountingNormsPackDraft(
                          updateMountingPackMeta(mountingNormsPack, { effectiveFrom: e.target.value }),
                        )
                      }
                      className="w-32 border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#f1f5f9]"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSaveMountingPack()}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-[#0098ff] bg-[#0098ff] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0284c7]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Uložit balík Montáž a normy</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-[#2d3340] bg-[#181b22]">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="border-b border-[#2d3340] bg-[#14161c] text-[10px] uppercase text-[#94a3b8]">
                    <tr>
                      <th className="px-2 py-2">Oblast / Pravidlo</th>
                      <th className="px-2 py-2">Oper.</th>
                      <th className="px-2 py-2">Hodnota</th>
                      <th className="px-2 py-2">Jedn.</th>
                      <th className="px-2 py-2">Zdroj</th>
                      <th className="px-2 py-2">Vydání</th>
                      <th className="px-2 py-2">Účinnost</th>
                      <th className="px-2 py-2">Ověřil</th>
                      <th className="px-2 py-2">Stav</th>
                      <th className="px-2 py-2">Akce</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2d3340]/50">
                    {mountingNormsPack.rules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-[#1f2430]">
                        <td className="px-2 py-1.5">
                          <div className="font-semibold text-[#f1f5f9]">
                            {MOUNTING_NORM_CATEGORY_LABELS_CS[rule.category]}
                          </div>
                          <div className="text-[10px] text-[#94a3b8]">{rule.titleCs}</div>
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={rule.operator ?? 'required'}
                            onChange={(e) =>
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, {
                                  operator: e.target.value as typeof rule.operator,
                                }),
                              )
                            }
                            className="border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                          >
                            {NORM_RULE_OPERATORS.map((op) => (
                              <option key={op} value={op}>
                                {op}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={rule.value === null ? '' : String(rule.value)}
                            placeholder="prázdné"
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              const num = Number(raw.replace(',', '.'));
                              const nextVal =
                                !raw
                                  ? null
                                  : rule.operator === '<=' || rule.operator === '>='
                                    ? Number.isFinite(num)
                                      ? num
                                      : raw
                                    : raw;
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, { value: nextVal }),
                              );
                            }}
                            className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#0098ff]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={rule.unit ?? ''}
                            placeholder="—"
                            onChange={(e) =>
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, { unit: e.target.value }),
                              )
                            }
                            className="w-14 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={rule.source ?? ''}
                            placeholder="ČSN..."
                            onChange={(e) =>
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, { source: e.target.value }),
                              )
                            }
                            className="w-28 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={rule.edition ?? ''}
                            placeholder="2024"
                            onChange={(e) =>
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, { edition: e.target.value }),
                              )
                            }
                            className="w-20 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={rule.effectiveFrom ?? ''}
                            placeholder="YYYY-MM-DD"
                            onChange={(e) =>
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, {
                                  effectiveFrom: e.target.value,
                                }),
                              )
                            }
                            className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 font-mono text-[#cbd5e1]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            value={rule.verifiedBy ?? ''}
                            placeholder="Jméno"
                            onChange={(e) =>
                              setMountingNormsPackDraft(
                                updateMountingRule(mountingNormsPack, rule.id, { verifiedBy: e.target.value }),
                              )
                            }
                            className="w-24 border border-[#2d3340] bg-[#14161c] px-1.5 py-0.5 text-[#cbd5e1]"
                          />
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[10px]">
                          <span
                            className={
                              rule.verificationStatus === 'verified'
                                ? 'text-[#34d399]'
                                : rule.verificationStatus === 'needs_review'
                                  ? 'text-[#fbbf24]'
                                  : 'text-[#f87171]'
                            }
                          >
                            {rule.verificationStatus === 'verified'
                              ? 'ověřeno'
                              : rule.verificationStatus === 'needs_review'
                                ? 'ke kontrole'
                                : 'neověřeno'}
                          </span>
                        </td>
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => void handleVerifyMountingRule(rule.id, rule.verifiedBy)}
                            className="cursor-pointer whitespace-nowrap border border-[#10b981]/50 bg-[#0d241c] px-2 py-0.5 text-[10px] font-semibold text-[#6ee7b7] hover:bg-[#10b981] hover:text-[#042f2e]"
                          >
                            Ověřit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="border border-[#f59e0b]/35 bg-[#271f0f] px-3 py-2 text-[11px] text-[#fde68a]">
                Hodnoty norem aplikace nevymýšlí. Bez ověřené hodnoty je výsledek vždy „nelze posoudit“. Statiku střešních prvků aplikace neposuzuje ani neschvaluje.
              </div>
            </div>
          )}

          {/* TAB 3: PŘIPOJOVACÍ SPÁRA A DILATACE */}
          {activeTab === 'joint' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2d3340] bg-[#181b22] p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-[#94a3b8]">Vydání sady spár:</span>
                    <input
                      type="text"
                      value={connectionJointPack.edition}
                      onChange={(e) =>
                        setConnectionJointPackDraft(
                          updateConnectionJointPackMeta(connectionJointPack, { edition: e.target.value }),
                        )
                      }
                      className="w-48 border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#f1f5f9]"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-[#94a3b8]">Účinnost od:</span>
                    <input
                      type="text"
                      value={connectionJointPack.effectiveFrom ?? ''}
                      placeholder="YYYY-MM-DD"
                      onChange={(e) =>
                        setConnectionJointPackDraft(
                          updateConnectionJointPackMeta(connectionJointPack, {
                            effectiveFrom: e.target.value,
                          }),
                        )
                      }
                      className="w-32 border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#f1f5f9]"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSaveJointPack()}
                  className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 border border-[#0098ff] bg-[#0098ff] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0284c7]"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Uložit normy spáry a dilatace</span>
                </button>
              </div>

              <div className="space-y-3">
                {connectionJointPack.presets.map((preset) => {
                  const alphaDisplay =
                    preset.alphaPerK !== null ? String(Math.round(preset.alphaPerK * 1e6 * 1000) / 1000) : '';
                  return (
                    <div
                      key={preset.id}
                      className="border border-[#2d3340] bg-[#181b22] p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2d3340] pb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#f1f5f9]">{preset.nameCs}</span>
                          <span
                            className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              preset.verificationStatus === 'verified'
                                ? 'border-[#10b981]/50 bg-[#0d241c] text-[#34d399]'
                                : preset.verificationStatus === 'needs_review'
                                  ? 'border-[#f59e0b]/50 bg-[#271f0f] text-[#fcd34d]'
                                  : 'border-[#ef4444]/50 bg-[#2a1215] text-[#f87171]'
                            }`}
                          >
                            {preset.verificationStatus === 'verified'
                              ? 'ověřeno'
                              : preset.verificationStatus === 'needs_review'
                                ? 'ke kontrole'
                                : 'neověřeno'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleVerifyJointPreset(preset.id, preset.verifiedBy)}
                          className="cursor-pointer whitespace-nowrap shrink-0 border border-[#10b981] bg-[#0d241c] px-3 py-1 text-[10.5px] font-bold text-[#6ee7b7] hover:bg-[#10b981] hover:text-[#042f2e]"
                        >
                          Ověřit normu spáry
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[10.5px] sm:grid-cols-6">
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">α [10⁻⁶/K]</span>
                          <input
                            type="number"
                            step="0.1"
                            value={alphaDisplay}
                            placeholder="prázdné"
                            onChange={(e) => {
                              const n = parseOptionalNumber(e.target.value);
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  alphaPerK: n !== null && n > 0 ? n * 1e-6 : null,
                                }),
                              );
                            }}
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">T_install [°C]</span>
                          <input
                            type="number"
                            value={preset.tInstallC ?? ''}
                            placeholder="prázdné"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  tInstallC: parseOptionalNumber(e.target.value),
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">T_min [°C]</span>
                          <input
                            type="number"
                            value={preset.tMinC ?? ''}
                            placeholder="prázdné"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  tMinC: parseOptionalNumber(e.target.value),
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">T_max [°C]</span>
                          <input
                            type="number"
                            value={preset.tMaxC ?? ''}
                            placeholder="prázdné"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  tMaxC: parseOptionalNumber(e.target.value),
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Spára min [mm]</span>
                          <input
                            type="number"
                            step="0.5"
                            value={preset.minJointWidthMm ?? ''}
                            placeholder="prázdné"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  minJointWidthMm: parseOptionalNumber(e.target.value),
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Spára max [mm]</span>
                          <input
                            type="number"
                            step="0.5"
                            value={preset.maxJointWidthMm ?? ''}
                            placeholder="prázdné"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  maxJointWidthMm: parseOptionalNumber(e.target.value),
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Pohyb pásky [%]</span>
                          <input
                            type="number"
                            step="1"
                            value={preset.maxSealantMovementPct ?? ''}
                            placeholder="prázdné"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  maxSealantMovementPct: parseOptionalNumber(e.target.value),
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#0098ff]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Zdroj</span>
                          <input
                            type="text"
                            value={preset.source ?? ''}
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  source: e.target.value,
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 text-[#cbd5e1]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Vydání</span>
                          <input
                            type="text"
                            value={preset.edition ?? ''}
                            placeholder="2024"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  edition: e.target.value,
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#cbd5e1]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Účinnost od</span>
                          <input
                            type="text"
                            value={preset.effectiveFrom ?? ''}
                            placeholder="YYYY-MM-DD"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  effectiveFrom: e.target.value,
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#cbd5e1]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Ověřil</span>
                          <input
                            type="text"
                            value={preset.verifiedBy ?? ''}
                            placeholder="Jméno Příjmení"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  verifiedBy: e.target.value,
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 text-[#cbd5e1]"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[#94a3b8]">Datum ověření</span>
                          <input
                            type="text"
                            value={preset.verifiedAt ?? ''}
                            placeholder="YYYY-MM-DD"
                            onChange={(e) =>
                              setConnectionJointPackDraft(
                                updateConnectionJointPreset(connectionJointPack, preset.id, {
                                  verifiedAt: e.target.value,
                                }),
                              )
                            }
                            className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#cbd5e1]"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
