import { useMemo, useState } from 'react';
import { CheckCircle2, HelpCircle, Save, ShieldAlert } from 'lucide-react';
import type { WinterGardenParams } from '../../render/FusionSceneManager';
import { CORTIZO_SYSTEM_BUNDLES } from '../../data/cortizo/systemBundleCatalog';
import {
  DEFAULT_CONNECTION_JOINT_NORM_PACK,
  evaluateConnectionJointAndDilation,
  type ConnectionJointAssessment,
  type JointFixityMode,
} from '../../engineering/mountingNorms/connectionJointEngine';

export interface ConnectionJointDetailPanelProps {
  readonly params: WinterGardenParams;
  readonly onSaveAssessment: (assessment: ConnectionJointAssessment) => void;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function ConnectionJointDetailPanel({
  params,
  onSaveAssessment,
}: ConnectionJointDetailPanelProps) {
  const [systemId, setSystemId] = useState<string>(params.selectedCortizoSystemId ?? 'cor70');
  const [normId, setNormId] = useState<string>(DEFAULT_CONNECTION_JOINT_NORM_PACK.presets[0]!.id);
  const [profileLengthMm, setProfileLengthMm] = useState<number>(params.widthMm);
  const [nominalJointWidthMm, setNominalJointWidthMm] = useState<number>(15);
  const [fixityMode, setFixityMode] = useState<JointFixityMode>('both_ends_free');
  const eticsThicknessMm = params.eticsThicknessMm ?? 160;

  // Volitelné ruční vstupy — výchozí prázdné (žádné vymyšlené normové hodnoty)
  const [alphaStr, setAlphaStr] = useState('');
  const [tInstallStr, setTInstallStr] = useState('');
  const [tMinStr, setTMinStr] = useState('');
  const [tMaxStr, setTMaxStr] = useState('');
  const [minWidthStr, setMinWidthStr] = useState('');
  const [maxWidthStr, setMaxWidthStr] = useState('');
  const [maxMovePctStr, setMaxMovePctStr] = useState('');
  const [sourceStr, setSourceStr] = useState('');
  const [editionStr, setEditionStr] = useState('');
  const [effectiveFromStr, setEffectiveFromStr] = useState('');
  const [verifiedByStr, setVerifiedByStr] = useState('');
  const [verifiedAtStr, setVerifiedAtStr] = useState('');

  const preset = useMemo(
    () =>
      DEFAULT_CONNECTION_JOINT_NORM_PACK.presets.find((p) => p.id === normId) ??
      DEFAULT_CONNECTION_JOINT_NORM_PACK.presets[0]!,
    [normId],
  );

  const assessment = useMemo(
    () =>
      evaluateConnectionJointAndDilation({
        systemId,
        profileLengthMm,
        nominalJointWidthMm,
        eticsThicknessMm,
        fixityMode,
        preset,
        manualAlphaPerK: (() => {
          const v = parseOptionalNumber(alphaStr);
          return v !== null ? v * 1e-6 : null;
        })(),
        manualTInstallC: parseOptionalNumber(tInstallStr),
        manualTMinC: parseOptionalNumber(tMinStr),
        manualTMaxC: parseOptionalNumber(tMaxStr),
        manualMinJointWidthMm: parseOptionalNumber(minWidthStr),
        manualMaxJointWidthMm: parseOptionalNumber(maxWidthStr),
        manualMaxSealantMovementPct: parseOptionalNumber(maxMovePctStr),
        manualSource: sourceStr.trim() || null,
        manualEdition: editionStr.trim() || null,
        manualEffectiveFrom: effectiveFromStr.trim() || null,
        manualVerifiedBy: verifiedByStr.trim() || null,
        manualVerifiedAt: verifiedAtStr.trim() || null,
      }),
    [
      systemId,
      profileLengthMm,
      nominalJointWidthMm,
      eticsThicknessMm,
      fixityMode,
      preset,
      alphaStr,
      tInstallStr,
      tMinStr,
      tMaxStr,
      minWidthStr,
      maxWidthStr,
      maxMovePctStr,
      sourceStr,
      editionStr,
      effectiveFromStr,
      verifiedByStr,
      verifiedAtStr,
    ],
  );

  // Vizuální šířka spáry v SVG (měřítko čistě pro čitelný schematický řez)
  const jointPx = Math.max(22, Math.min(64, nominalJointWidthMm * 2.2));
  const frameX = 210 + jointPx;
  const wallRightX = 210;
  const eticsWidthPx = Math.max(36, Math.min(90, eticsThicknessMm * 0.42));

  const badgeClass =
    assessment.outcome === 'vyhovuje'
      ? 'border-[#10b981]/60 bg-[#0d241c] text-[#34d399]'
      : assessment.outcome === 'nevyhovuje'
        ? 'border-[#ef4444]/60 bg-[#2a1215] text-[#f87171]'
        : 'border-[#f59e0b]/60 bg-[#271f0f] text-[#fcd34d]';

  const saved = params.connectionJointAssessment;

  return (
    <div className="space-y-3 text-xs">
      {/* Horní stavový banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2d3340] bg-[#181b22] px-3.5 py-2.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold uppercase tracking-wide text-[#f1f5f9]">
              Detail připojovací spáry a dilatace profilů Cortizo
            </span>
            <span className={`inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${badgeClass}`}>
              {assessment.outcome === 'vyhovuje' ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : assessment.outcome === 'nevyhovuje' ? (
                <ShieldAlert className="h-3 w-3" />
              ) : (
                <HelpCircle className="h-3 w-3" />
              )}
              {assessment.outcomeLabelCs}
            </span>
          </div>
          <div className="text-[10.5px] text-[#94a3b8]">
            Vzorec: <span className="font-mono text-[#cbd5e1]">ΔL = α · L₀ · ΔT</span> · Výchozí normové šablony neobsahují vymyšlené hodnoty — bez ručního ověření vrací „nelze posoudit“.
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={() => onSaveAssessment(assessment)}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-[#0098ff] bg-[#0098ff] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0284c7]"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Uložit detail spáry do zakázky</span>
          </button>
          <span className="font-mono text-[10px] text-[#94a3b8]">
            {saved
              ? `Uloženo: ${saved.normId} (${saved.edition ?? 'neověřeno'}) · ${saved.outcomeLabelCs}`
              : 'Zatím neuloženo na zakázce'}
          </span>
        </div>
      </div>

      {/* Vstupy + SVG řez vedle sebe */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Levý panel vstupů */}
        <div className="space-y-3 border border-[#2d3340] bg-[#181b22] p-3 lg:col-span-6">
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <label className="space-y-1">
              <span className="block text-[#94a3b8]">Systém Cortizo</span>
              <select
                value={systemId}
                onChange={(e) => setSystemId(e.target.value)}
                className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[#f1f5f9]"
              >
                {CORTIZO_SYSTEM_BUNDLES.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.verificationStatus})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[#94a3b8]">Vybraná norma</span>
              <select
                value={normId}
                onChange={(e) => setNormId(e.target.value)}
                className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[#f1f5f9]"
              >
                {DEFAULT_CONNECTION_JOINT_NORM_PACK.presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameCs}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[#94a3b8]">Délka profilu L₀ (mm)</span>
              <input
                type="number"
                min={200}
                max={12000}
                value={profileLengthMm}
                onChange={(e) => setProfileLengthMm(Number(e.target.value) || 0)}
                className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#0098ff]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[#94a3b8]">Navržená spára b₀ (mm)</span>
              <input
                type="number"
                min={1}
                max={100}
                step={0.5}
                value={nominalJointWidthMm}
                onChange={(e) => setNominalJointWidthMm(Number(e.target.value) || 0)}
                className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 font-mono text-[#0098ff]"
              />
            </label>

            <label className="col-span-2 space-y-1">
              <span className="block text-[#94a3b8]">Uložení / dilatace konců profilu</span>
              <select
                value={fixityMode}
                onChange={(e) => setFixityMode(e.target.value as JointFixityMode)}
                className="w-full border border-[#2d3340] bg-[#14161c] px-2 py-1 text-[#f1f5f9]"
              >
                <option value="both_ends_free">Oba konce volné (0,5 · ΔL do každé spáry)</option>
                <option value="one_end_fixed">Jeden konec pevně kotvený (1,0 · ΔL do volné spáry)</option>
              </select>
            </label>
          </div>

          <div className="border-t border-[#2d3340] pt-2.5">
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
              Ruční zadání parametrů normy (nepovinné — pro ověřené posouzení vyplnit vše)
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10.5px] sm:grid-cols-3">
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">α [10⁻⁶/K]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={alphaStr}
                  onChange={(e) => setAlphaStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">T_install [°C]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={tInstallStr}
                  onChange={(e) => setTInstallStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">T_min [°C]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={tMinStr}
                  onChange={(e) => setTMinStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">T_max [°C]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={tMaxStr}
                  onChange={(e) => setTMaxStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Spára min [mm]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={minWidthStr}
                  onChange={(e) => setMinWidthStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Spára max [mm]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={maxWidthStr}
                  onChange={(e) => setMaxWidthStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Pohyb pásky [%]</span>
                <input
                  type="text"
                  placeholder="prázdné"
                  value={maxMovePctStr}
                  onChange={(e) => setMaxMovePctStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Zdroj / norma</span>
                <input
                  type="text"
                  placeholder={preset.source ?? 'norma'}
                  value={sourceStr}
                  onChange={(e) => setSourceStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Vydání</span>
                <input
                  type="text"
                  placeholder="RRRR-MM"
                  value={editionStr}
                  onChange={(e) => setEditionStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Účinnost od</span>
                <input
                  type="text"
                  placeholder="YYYY-MM-DD"
                  value={effectiveFromStr}
                  onChange={(e) => setEffectiveFromStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Ověřil (jméno)</span>
                <input
                  type="text"
                  placeholder="Jméno Příjmení"
                  value={verifiedByStr}
                  onChange={(e) => setVerifiedByStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 text-[#e2e8f0]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[#94a3b8]">Datum ověření</span>
                <input
                  type="text"
                  placeholder="YYYY-MM-DD"
                  value={verifiedAtStr}
                  onChange={(e) => setVerifiedAtStr(e.target.value)}
                  className="w-full border border-[#2d3340] bg-[#14161c] px-1.5 py-1 font-mono text-[#e2e8f0]"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Pravý panel: SVG řez 3-úrovňové připojovací spáry */}
        <div className="flex flex-col justify-between border border-[#2d3340] bg-[#0f131a] p-3 lg:col-span-6">
          <svg
            viewBox="0 0 460 245"
            className="h-auto w-full border border-[#2d3340]/60 bg-[#0b0e14]"
            role="img"
            aria-label="Schematický řez 3-úrovňové připojovací spáry a dilatace"
          >
            {/* Popisy stran */}
            <text x="20" y="20" fontSize="10" fill="#38bdf8" fontFamily="monospace" fontWeight="bold">
              EXTERIÉR (déšť / UV / T_min..T_max)
            </text>
            <text x="20" y="232" fontSize="10" fill="#34d399" fontFamily="monospace" fontWeight="bold">
              INTERIÉR (parotěsná rovina)
            </text>

            {/* Zdivo */}
            <rect x="60" y="96" width="150" height="114" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
            <text x="135" y="156" textAnchor="middle" fontSize="11" fill="#e2e8f0" fontFamily="sans-serif" fontWeight="bold">
              Zdivo / ostění
            </text>

            {/* ETICS zateplení */}
            <rect
              x="60"
              y={96 - eticsWidthPx}
              width="150"
              height={eticsWidthPx}
              fill="#1e3a5f"
              stroke="#38bdf8"
              strokeWidth="1"
              strokeDasharray="4 2"
            />
            <text
              x="135"
              y={96 - eticsWidthPx / 2 + 4}
              textAnchor="middle"
              fontSize="9.5"
              fill="#bae6fd"
              fontFamily="monospace"
            >
              ETICS ({eticsThicknessMm} mm)
            </text>

            {/* 3 roviny připojovací spáry */}
            {/* Úroveň 3 — Exteriér */}
            <rect x={wallRightX} y="96" width={jointPx} height="22" fill="#0284c7" fillOpacity="0.65" stroke="#7dd3fc" strokeWidth="1" />
            {/* Úroveň 2 — Středová izolace */}
            <rect x={wallRightX} y="118" width={jointPx} height="68" fill="#ca8a04" fillOpacity="0.4" stroke="#facc15" strokeWidth="1" />
            {/* Úroveň 1 — Interiér */}
            <rect x={wallRightX} y="186" width={jointPx} height="24" fill="#059669" fillOpacity="0.65" stroke="#6ee7b7" strokeWidth="1" />

            {/* Rám Cortizo */}
            <rect x={frameX} y="92" width="140" height="122" fill="#46505d" stroke="#cbd5e1" strokeWidth="1.5" />
            <text x={frameX + 70} y="148" textAnchor="middle" fontSize="11" fill="#f8fafc" fontFamily="sans-serif" fontWeight="bold">
              Rám Cortizo
            </text>
            <text x={frameX + 70} y="164" textAnchor="middle" fontSize="9.5" fill="#bae6fd" fontFamily="monospace">
              {systemId}
            </text>

            {/* Kóta nominální spáry b0 */}
            <line x1={wallRightX} y1="74" x2={frameX} y2="74" stroke="#f59e0b" strokeWidth="1.5" />
            <line x1={wallRightX} y1="68" x2={wallRightX} y2="94" stroke="#f59e0b" strokeWidth="1" strokeDasharray="2 2" />
            <line x1={frameX} y1="68" x2={frameX} y2="90" stroke="#f59e0b" strokeWidth="1" strokeDasharray="2 2" />
            <text x={wallRightX + jointPx / 2} y="64" textAnchor="middle" fontSize="10" fill="#fbbf24" fontFamily="monospace" fontWeight="bold">
              b₀ = {nominalJointWidthMm} mm
            </text>

            {/* Šipka pohybu ΔL */}
            <line x1={frameX + 18} y1="195" x2={frameX + 122} y2="195" stroke="#38bdf8" strokeWidth="1.5" />
            <polygon points={`${frameX + 18},195 ${frameX + 25},191 ${frameX + 25},199`} fill="#38bdf8" />
            <polygon points={`${frameX + 122},195 ${frameX + 115},191 ${frameX + 115},199`} fill="#38bdf8" />
            <text x={frameX + 70} y="188" textAnchor="middle" fontSize="8.5" fill="#7dd3fc" fontFamily="monospace">
              {assessment.expansionPerJointMm !== null && assessment.contractionPerJointMm !== null
                ? `+${assessment.expansionPerJointMm} / -${assessment.contractionPerJointMm} mm`
                : 'ΔL: nelze posoudit'}
            </text>

            {/* Popisy 3 rovin vpravo dole */}
            <g fontSize="8.5" fontFamily="monospace">
              <text x="330" y="34" fill="#7dd3fc">3: Exteriér (paropropustná)</text>
              <text x="330" y="48" fill="#fde047">2: Střed (tepelná izolace)</text>
              <text x="330" y="62" fill="#6ee7b7">1: Interiér (parotěsná)</text>
            </g>
          </svg>

          {/* Číselný souhrn výsledků */}
          <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono text-[10.5px] sm:grid-cols-4">
            <div className="border border-[#2d3340] bg-[#14161c] p-2">
              <div className="text-[9.5px] uppercase text-[#94a3b8]">Celkový pohyb ΔL</div>
              <div className="mt-0.5 text-[#f1f5f9]">
                {assessment.totalMovementRangeMm !== null ? `${assessment.totalMovementRangeMm} mm` : '—'}
              </div>
            </div>
            <div className="border border-[#2d3340] bg-[#14161c] p-2">
              <div className="text-[9.5px] uppercase text-[#94a3b8]">Min. spára (T_max)</div>
              <div className="mt-0.5 text-[#f1f5f9]">
                {assessment.minJointWidthActualMm !== null ? `${assessment.minJointWidthActualMm} mm` : '—'}
              </div>
            </div>
            <div className="border border-[#2d3340] bg-[#14161c] p-2">
              <div className="text-[9.5px] uppercase text-[#94a3b8]">Max. spára (T_min)</div>
              <div className="mt-0.5 text-[#f1f5f9]">
                {assessment.maxJointWidthActualMm !== null ? `${assessment.maxJointWidthActualMm} mm` : '—'}
              </div>
            </div>
            <div className="border border-[#2d3340] bg-[#14161c] p-2">
              <div className="text-[9.5px] uppercase text-[#94a3b8]">Využití pásky</div>
              <div className="mt-0.5 text-[#f1f5f9]">
                {assessment.sealantMovementUsedPct !== null ? `${assessment.sealantMovementUsedPct} %` : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Zjištění / chybějící údaje */}
      <div className="border border-[#2d3340] bg-[#181b22] px-3.5 py-2.5 text-[11px]">
        <div className="mb-1 font-bold uppercase text-[#94a3b8]">Posouzení a upozornění</div>
        <ul className="space-y-0.5 pl-4 text-[#cbd5e1] list-disc">
          {assessment.findingsCs.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
        {assessment.requiredMinJointWidthMm !== null && (
          <div className="mt-1.5 font-mono text-[10.5px] text-[#38bdf8]">
            Minimální doporučená jmenovitá šířka spáry podle zadaných limitů: {assessment.requiredMinJointWidthMm} mm
          </div>
        )}
      </div>
    </div>
  );
}
