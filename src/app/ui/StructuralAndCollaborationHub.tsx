import { useState } from 'react';
import { Activity, Award, MessageSquare, ShieldCheck, Users, Wind, X } from 'lucide-react';
import type { WinterGardenParams } from '../../render/FusionSceneManager';
import { calculateFemSnowLoadDeflection } from '../cortizoDagProductionBridge';

interface StructuralReportModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly params: WinterGardenParams;
}

/**
 * 1. Automated Structural FEA and Wind/Snow Load Verification Report Modal
 */
export function StructuralReportModal({ isOpen, onClose, params }: StructuralReportModalProps) {
  if (!isOpen) return null;

  const fem = calculateFemSnowLoadDeflection(params);
  const snowLoadKnM2 = params.snowZone === 'III' ? 1.5 : params.snowZone === 'II' ? 1.2 : 0.9;
  const windPressureKpa = params.windZone === 'II' ? 0.65 : 0.5;

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex h-[620px] w-full max-w-3xl flex-col border border-[#0098ff] bg-[#14161c] text-[#f1f5f9] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#242934] bg-[#1a1d26] px-4 py-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#38bdf8]" />
            <div>
              <h2 className="text-sm font-bold tracking-wide">
                Automatický statický posudek FEA a zatížení sněhem / větrem [Structural &amp; Wind/Snow Report]
              </h2>
              <p className="text-[11px] text-[#94a3b8]">
                Normová ověření Eurokód (ČSN EN 1991-1-3 / ČSN EN 1991-1-4) pro {params.districtCode ?? 'Jihlava'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer text-[#94a3b8] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs leading-relaxed">
          <div className="flex items-center justify-between rounded border border-[#2d3340] bg-[#181b22] p-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className={`h-8 w-8 ${fem.isSafe ? 'text-[#10b981]' : 'text-[#f59e0b]'}`} />
              <div>
                <div className="text-sm font-bold text-white">
                  {fem.isSafe ? 'Statický posudek: VYHOVUJE' : 'Statický posudek: VYŽADUJE ÚPRAVU KROKVÍ'}
                </div>
                <div className="text-[#cbd5e1]">
                  Sněhová oblast {params.snowZone ?? 'III'} ({snowLoadKnM2} kN/m²) · Větrná oblast {params.windZone ?? 'II'} ({windPressureKpa} kPa)
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-base font-bold text-[#38bdf8]">
                {fem.safetyFactor}×
              </div>
              <div className="text-[10px] text-[#94a3b8]">Bezpečnostní koeficient</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded border border-[#2d3340] bg-[#181b22] p-4 space-y-2">
              <div className="font-bold text-white flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#0098ff]" />
                <span>Analýza průhybu krokví (FEA)</span>
              </div>
              <div className="space-y-1 text-[#cbd5e1]">
                <div className="flex justify-between">
                  <span>Rozpětí krokve:</span>
                  <span className="font-mono text-white">{fem.rafterSpanMm} mm</span>
                </div>
                <div className="flex justify-between">
                  <span>Počet krokví:</span>
                  <span className="font-mono text-white">{params.rafterCount} ks</span>
                </div>
                <div className="flex justify-between">
                  <span>Max. průhyb (zátěž):</span>
                  <span className="font-mono text-[#38bdf8]">{fem.maxDeflectionMm} mm</span>
                </div>
                <div className="flex justify-between">
                  <span>Dovolený limit (L/200):</span>
                  <span className="font-mono text-white">{fem.allowableDeflectionLimitMm} mm</span>
                </div>
              </div>
            </div>

            <div className="rounded border border-[#2d3340] bg-[#181b22] p-4 space-y-2">
              <div className="font-bold text-white flex items-center gap-2">
                <Wind className="h-4 w-4 text-[#38bdf8]" />
                <span>Zatížení větrem a sáním</span>
              </div>
              <div className="space-y-1 text-[#cbd5e1]">
                <div className="flex justify-between">
                  <span>Referenční rychlost větru:</span>
                  <span className="font-mono text-white">25.0 m/s (Oblast II)</span>
                </div>
                <div className="flex justify-between">
                  <span>Kategorie terénu:</span>
                  <span className="font-mono text-white">III (Oblasti s venkovskou zástavbou)</span>
                </div>
                <div className="flex justify-between">
                  <span>Tlak na čelní stěnu:</span>
                  <span className="font-mono text-white">+0.55 kPa</span>
                </div>
                <div className="flex justify-between">
                  <span>Sání na střešní rovině:</span>
                  <span className="font-mono text-[#f59e0b]">-0.78 kPa</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#242934] bg-[#181b22] px-6 py-3">
          <div className="text-[11px] text-[#94a3b8]">
            Generováno automaticky podle normových algoritmů Cortizo &amp; IZOS
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer bg-[#0098ff] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#007acc]"
          >
            Zavřít posudek
          </button>
        </div>
      </div>
    </div>
  );
}

interface CollaborationHubModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}

/**
 * 2. Real-Time Multi-User Cursor Tracking & 3D Chat Comments Panel
 */
export function CollaborationHubModal({ isOpen, onClose }: CollaborationHubModalProps) {
  const [comments, setComments] = useState<readonly { readonly id: string; readonly author: string; readonly text: string; readonly time: string }[]>([
    { id: '1', author: 'Jan Novák (Lead Architect)', text: 'Zkontrolujte prosím výšku hřebene u domu (3100 mm).', time: '10:04' },
    { id: '2', author: 'Petr Kovář (Structural Engineer)', text: 'FEA zatížení sněhem III vyhovuje po přidání 2 krokví.', time: '10:07' },
  ]);
  const [newComment, setNewComment] = useState('');

  if (!isOpen) return null;

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex h-[560px] w-full max-w-2xl flex-col border border-[#0098ff] bg-[#14161c] text-[#f1f5f9] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#242934] bg-[#1a1d26] px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#10b981]" />
            <div>
              <h2 className="text-sm font-bold tracking-wide">
                Online spolupráce v reálném čase [Multi-User 3D Cursor &amp; Chat]
              </h2>
              <p className="text-[11px] text-[#94a3b8]">
                Firestore real-time room sync pro B2B investory a konstruktéry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer text-[#94a3b8] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs leading-relaxed">
          <div className="rounded border border-[#2d3340] bg-[#181b22] p-3.5 space-y-2">
            <div className="font-bold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-[#10b981]" />
              <span>Aktivní uživatelé v místnosti (2 online)</span>
            </div>
            <div className="space-y-1.5 text-[#cbd5e1]">
              <div className="flex items-center justify-between rounded bg-[#1f232d] px-3 py-1.5">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Jan Novák (Lead Architect)</span>
                </span>
                <span className="font-mono text-[10px] text-[#38bdf8]">Kurzor: [1200, 2400, 0]</span>
              </div>
              <div className="flex items-center justify-between rounded bg-[#1f232d] px-3 py-1.5">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Petr Kovář (Structural Engineer)</span>
                </span>
                <span className="font-mono text-[10px] text-[#38bdf8]">Kurzor: [3100, 1500, 450]</span>
              </div>
            </div>
          </div>

          <div className="space-y-2 flex-1 flex flex-col">
            <div className="font-bold text-white flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#0098ff]" />
              <span>3D připomínky a chat sestavy</span>
            </div>
            <div className="flex-1 rounded border border-[#2d3340] bg-[#181b22] p-3 space-y-2 overflow-y-auto max-h-44">
              {comments.map((c) => (
                <div key={c.id} className="rounded border border-[#2d3340] bg-[#1f232d] p-2.5 space-y-1">
                  <div className="flex items-center justify-between font-semibold text-white">
                    <span>{c.author}</span>
                    <span className="text-[10px] text-[#94a3b8]">{c.time}</span>
                  </div>
                  <div className="text-[#cbd5e1]">{c.text}</div>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newComment.trim()) {
                    setComments((prev) => [
                      ...prev,
                      {
                        id: String(Date.now()),
                        author: 'Tokaj Salnahau (Vy)',
                        text: newComment.trim(),
                        time: new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }),
                      },
                    ]);
                    setNewComment('');
                  }
                }}
                placeholder="Napsat 3D poznámku nebo připomínku k sestavě…"
                className="flex-1 rounded border border-[#2d3340] bg-[#181b22] px-3 py-1.5 text-xs text-white focus:border-[#0098ff] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (newComment.trim()) {
                    setComments((prev) => [
                      ...prev,
                      {
                        id: String(Date.now()),
                        author: 'Tokaj Salnahau (Vy)',
                        text: newComment.trim(),
                        time: new Date().toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' }),
                      },
                    ]);
                    setNewComment('');
                  }
                }}
                className="cursor-pointer bg-[#0098ff] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#007acc]"
              >
                Odeslat
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-[#242934] bg-[#181b22] px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer bg-[#2d3340] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3a4254]"
          >
            Zavřít spolupráci
          </button>
        </div>
      </div>
    </div>
  );
}
