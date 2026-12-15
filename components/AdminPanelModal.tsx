import React, { useEffect, useState, useCallback } from 'react';
import {
    getAdminOverview,
    adminReviewClaim,
    adminSetLocationBoost,
    adminCloseReport,
    AdminOverviewData,
} from '../services/v2Service';
import { triggerHaptic } from '../services/mockService';

interface AdminPanelModalProps {
    isOpen: boolean;
    onClose: () => void;
    onShowToast?: (title: string, message: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({ isOpen, onClose, onShowToast }) => {
    const [data, setData] = useState<AdminOverviewData | null>(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<'claims' | 'reports' | 'boost'>('claims');
    const [boostLocId, setBoostLocId] = useState('');
    const [boostHours, setBoostHours] = useState(24);
    const [boostPro, setBoostPro] = useState(true);
    const [busy, setBusy] = useState(false);

    const refresh = useCallback(async () => {
        setLoading(true);
        const res = await getAdminOverview();
        setData(res);
        setLoading(false);
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        void refresh();
    }, [isOpen, refresh]);

    if (!isOpen) return null;

    return (
        <div role="dialog" aria-modal="true" aria-label="Painel Admin Dirole" className="fixed inset-0 z-[750] flex items-end sm:items-center justify-center">
            <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose}></div>
            <div className="relative bg-[#0f0518] w-full max-w-xl rounded-t-[2.5rem] sm:rounded-[2rem] border border-white/15 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden">
                <div className="p-6 flex items-center justify-between border-b border-white/10 bg-white/[0.02]">
                    <div>
                        <h2 className="text-xl font-black text-white uppercase italic">Painel Admin</h2>
                        <p className="text-[11px] text-purple-300 font-bold">Backoffice Dirole</p>
                    </div>
                    <button
                        type="button"
                        aria-label="Fechar painel admin"
                        onClick={onClose}
                        className="w-10 h-10 rounded-full bg-white/5 text-slate-300 hover:text-white flex items-center justify-center"
                    >
                        <i className="fas fa-times"></i>
                    </button>
                </div>

                {/* KPIs */}
                {data && (
                    <div className="grid grid-cols-3 gap-2 px-6 pt-4">
                        <div className="bg-white/5 rounded-2xl p-3 text-center border border-white/10">
                            <span className="text-xl font-black text-white block">{data.totalUsers}</span>
                            <span className="text-[10px] text-slate-400 uppercase font-bold">Usuários</span>
                        </div>
                        <div className="bg-white/5 rounded-2xl p-3 text-center border border-white/10">
                            <span className="text-xl font-black text-white block">{data.totalLocations}</span>
                            <span className="text-[10px] text-slate-400 uppercase font-bold">Locais</span>
                        </div>
                        <div className="bg-white/5 rounded-2xl p-3 text-center border border-white/10">
                            <span className="text-xl font-black text-dirole-primary block">{data.reviewsToday}</span>
                            <span className="text-[10px] text-slate-400 uppercase font-bold">Check-ins 24h</span>
                        </div>
                    </div>
                )}

                {/* Tabs */}
                <div className="flex gap-1.5 px-6 pt-4">
                    <button
                        type="button"
                        onClick={() => setTab('claims')}
                        className={`flex-1 py-2.5 rounded-xl text-xs font-black uppercase ${tab === 'claims' ? 'bg-dirole-primary text-white' : 'bg-white/5 text-slate-400'}`}
                    >
                        Donos ({data?.pendingClaims.length || 0})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('reports')}
                        className={`flex-1 py-2.5 rounded-xl text-xs font-black uppercase ${tab === 'reports' ? 'bg-red-600 text-white' : 'bg-white/5 text-slate-400'}`}
                    >
                        Denúncias ({data?.openReports.length || 0})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('boost')}
                        className={`flex-1 py-2.5 rounded-xl text-xs font-black uppercase ${tab === 'boost' ? 'bg-yellow-500 text-black' : 'bg-white/5 text-slate-400'}`}
                    >
                        ⭐ Boost / Pro
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-3 pb-[max(2rem,env(safe-area-inset-bottom))]">
                    {loading ? (
                        <div className="py-12 text-center text-slate-400">
                            <i className="fas fa-circle-notch fa-spin text-2xl text-dirole-primary"></i>
                        </div>
                    ) : !data ? (
                        <p className="text-center text-sm text-red-400 py-8">Acesso restrito a administradores.</p>
                    ) : tab === 'claims' ? (
                        data.pendingClaims.length === 0 ? (
                            <p className="text-center text-sm text-slate-400 py-10">Nenhuma reivindicação pendente.</p>
                        ) : (
                            data.pendingClaims.map((c) => (
                                <div key={c.id} className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2">
                                    <div className="flex justify-between items-start gap-2">
                                        <span className="text-xs font-mono text-purple-300 break-all">Local: {c.locationId}</span>
                                        {c.cnpj && <span className="text-[11px] text-slate-300 font-bold shrink-0">CNPJ: {c.cnpj}</span>}
                                    </div>
                                    {c.description && <p className="text-xs text-slate-300">{c.description}</p>}
                                    <p className="text-[11px] text-slate-400">
                                        {[c.instagram && `@${c.instagram}`, c.whatsapp].filter(Boolean).join(' • ')}
                                    </p>
                                    <div className="flex gap-2 pt-2">
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={async () => {
                                                setBusy(true);
                                                triggerHaptic();
                                                const ok = await adminReviewClaim(c.id, true);
                                                setBusy(false);
                                                if (ok) {
                                                    onShowToast?.('Aprovado!', 'Proprietário e Plano Pro ativados.', 'success');
                                                    void refresh();
                                                }
                                            }}
                                            className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase"
                                        >
                                            ✓ Aprovar Pro
                                        </button>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={async () => {
                                                setBusy(true);
                                                const ok = await adminReviewClaim(c.id, false);
                                                setBusy(false);
                                                if (ok) {
                                                    onShowToast?.('Recusado', 'Solicitação recusada.', 'info');
                                                    void refresh();
                                                }
                                            }}
                                            className="px-4 py-2.5 rounded-xl bg-red-500/20 text-red-300 text-xs font-black uppercase"
                                        >
                                            Recusar
                                        </button>
                                    </div>
                                </div>
                            ))
                        )
                    ) : tab === 'reports' ? (
                        data.openReports.length === 0 ? (
                            <p className="text-center text-sm text-slate-400 py-10">Nenhuma denúncia aberta.</p>
                        ) : (
                            data.openReports.map((r) => (
                                <div key={r.id} className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-black text-red-400 uppercase">{r.targetType}: {r.reason}</span>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={async () => {
                                                setBusy(true);
                                                const ok = await adminCloseReport(r.id);
                                                setBusy(false);
                                                if (ok) {
                                                    onShowToast?.('Encerrada', 'Denúncia marcada como resolvida.', 'success');
                                                    void refresh();
                                                }
                                            }}
                                            className="px-3 py-1.5 rounded-lg bg-white/10 text-white text-[11px] font-bold"
                                        >
                                            Encerrar
                                        </button>
                                    </div>
                                    {r.details && <p className="text-xs text-slate-300">{r.details}</p>}
                                    <p className="text-[10px] font-mono text-slate-500 break-all">Alvo: {r.targetId}</p>
                                </div>
                            ))
                        )
                    ) : (
                        <div className="bg-white/5 border border-white/10 rounded-2xl p-5 space-y-4">
                            <p className="text-xs text-slate-300">
                                Ative o <strong>Plano Pro</strong> e/ou <strong>Destaque no Mapa (Pin Dourado)</strong> após confirmar o Pix do estabelecimento.
                            </p>
                            <input
                                type="text"
                                value={boostLocId}
                                onChange={(e) => setBoostLocId(e.target.value)}
                                placeholder="UUID do Local (ex: 4d2f...)"
                                className="w-full bg-black/40 border border-white/15 rounded-xl p-3 text-xs text-white font-mono"
                            />
                            <div className="grid grid-cols-2 gap-2">
                                <label className="flex items-center gap-2 bg-black/30 p-3 rounded-xl border border-white/10 text-xs text-white font-bold">
                                    <input
                                        type="checkbox"
                                        checked={boostPro}
                                        onChange={(e) => setBoostPro(e.target.checked)}
                                        className="accent-yellow-400"
                                    />
                                    Ativar Dirole Pro
                                </label>
                                <select
                                    value={boostHours}
                                    onChange={(e) => setBoostHours(Number(e.target.value))}
                                    className="bg-black/40 border border-white/15 rounded-xl p-3 text-xs text-white font-bold"
                                >
                                    <option value={0}>Sem destaque</option>
                                    <option value={12}>Destaque 12h (1 noite)</option>
                                    <option value={48}>Destaque 48h (Fim de semana)</option>
                                    <option value={168}>Destaque 7 dias</option>
                                    <option value={720}>Destaque 30 dias</option>
                                </select>
                            </div>
                            <button
                                type="button"
                                disabled={busy || !boostLocId.trim()}
                                onClick={async () => {
                                    setBusy(true);
                                    const ok = await adminSetLocationBoost(boostLocId.trim(), boostPro, boostHours);
                                    setBusy(false);
                                    if (ok) {
                                        onShowToast?.('Boost ativado! ⭐', 'O local já está em destaque no mapa.', 'success');
                                        setBoostLocId('');
                                    } else {
                                        onShowToast?.('Erro', 'Verifique o UUID do local.', 'error');
                                    }
                                }}
                                className="w-full py-3.5 rounded-xl bg-yellow-500 text-black font-black text-xs uppercase tracking-widest disabled:opacity-40"
                            >
                                Aplicar Boost / Pro
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
