import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { User } from '../types';
import { getUserDataExport } from '../services/mockService';
import { showAlert } from '../services/dialogService';

interface DataPrivacyModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentUser: User | null;
}

export const DataPrivacyModal: React.FC<DataPrivacyModalProps> = ({ isOpen, onClose, currentUser }) => {
    const [isExporting, setIsExporting] = useState(false);
    const [lgpdConsent, setLgpdConsent] = useState<string>(() =>
        typeof window !== 'undefined' ? (localStorage.getItem('dirole_lgpd_consent') || 'pendente') : 'pendente'
    );

    useEffect(() => {
        if (!isOpen) return;
        setLgpdConsent(localStorage.getItem('dirole_lgpd_consent') || 'pendente');
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [isOpen, onClose]);

    if (!isOpen || !currentUser) return null;

    const handleChangeConsent = (choice: 'accepted' | 'essential') => {
        localStorage.setItem('dirole_lgpd_consent', choice);
        setLgpdConsent(choice);
    };

    const handleDownloadData = async () => {
        setIsExporting(true);
        try {
            const userData = await getUserDataExport(currentUser.id);
            const exportPayload = { ...userData, lgpdConsent };
            const jsonText = JSON.stringify(exportPayload, null, 2);
            const filename = `dirole-meus-dados-${currentUser.id.slice(0, 8)}.json`;

            if (Capacitor.isNativePlatform() && navigator.share) {
                const file = new File([jsonText], filename, { type: 'application/json' });
                if (navigator.canShare && navigator.canShare({ files: [file] })) {
                    await navigator.share({ title: 'Meus Dados — Dirole', files: [file] });
                    return;
                }
            }

            const blob = new Blob([jsonText], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            console.error('[Privacy] Data export failed:', error);
            void showAlert('Não foi possível buscar todos os seus dados. Tente novamente.', { title: 'Falha ao exportar', variant: 'danger' });
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <div role="dialog" aria-modal="true" aria-labelledby="data-privacy-title" className="fixed inset-0 z-[702] flex items-end sm:items-center justify-center pointer-events-none">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] pointer-events-auto transition-opacity" onClick={onClose}></div>
            <div className="bg-[#0f0518] w-full max-w-lg rounded-t-[2.5rem] sm:rounded-[2rem] border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.8)] pointer-events-auto animate-slide-up flex flex-col max-h-[90dvh] overflow-hidden relative isolate">

                {/* Grabber */}
                <div className="absolute top-3 left-1/2 -translate-x-1/2 w-12 h-1 bg-white/20 rounded-full z-50"></div>

                {/* Header */}
                <div className="p-8 pt-10 pb-6 relative z-10 flex justify-between items-center bg-white/[0.02]">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400">
                            <i className="fas fa-database"></i>
                        </div>
                        <div>
                            <h2 id="data-privacy-title" className="text-xl font-black text-white leading-tight tracking-tight uppercase italic">Meus Dados</h2>
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Transparência LGPD</p>
                        </div>
                    </div>
                    <button type="button" aria-label="Fechar meus dados" onClick={onClose} className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400 hover:text-white transition-all active:scale-90">
                        <i className="fas fa-times"></i>
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto px-8 py-4 pb-[max(2rem,env(safe-area-inset-bottom))] custom-scrollbar">
                    <p className="text-xs text-slate-300 mb-6 leading-relaxed">
                        Conforme a Lei Geral de Proteção de Dados (LGPD), você tem total acesso aos dados que armazenamos sobre você e pode alterar seu consentimento a qualquer momento.
                    </p>

                    <div className="space-y-4">
                        <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Identificador Único (ID)</label>
                            <code className="text-xs text-dirole-primary font-mono block break-all">{currentUser.id}</code>
                        </div>

                        <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Nome / Apelido</label>
                            <p className="text-sm text-white font-bold">
                                {currentUser.name}{currentUser.nickname ? ` (@${currentUser.nickname})` : ''}
                            </p>
                        </div>

                        {currentUser.email && (
                            <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">E-mail Cadastrado</label>
                                <p className="text-sm text-white font-bold break-all">{currentUser.email}</p>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-4">
                            <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Consentimento LGPD</label>
                                <span className={`text-xs font-black uppercase px-2 py-1 rounded-md ${
                                    lgpdConsent === 'accepted'
                                        ? 'text-green-400 bg-green-400/10'
                                        : lgpdConsent === 'essential'
                                        ? 'text-blue-400 bg-blue-400/10'
                                        : 'text-amber-400 bg-amber-400/10'
                                }`}>
                                    {lgpdConsent === 'accepted' ? 'Aceito' : lgpdConsent === 'essential' ? 'Essenciais' : 'Pendente'}
                                </span>
                            </div>
                            <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1">Nível / XP</label>
                                <span className="text-xs font-black text-yellow-400 uppercase bg-yellow-400/10 px-2 py-1 rounded-md">
                                    Nível {currentUser.level} • {currentUser.xp || 0} XP
                                </span>
                            </div>
                        </div>

                        <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                            <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-2">Preferência de Cookies / LGPD (Art. 8º §5º)</label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleChangeConsent('essential')}
                                    className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${lgpdConsent === 'essential' ? 'bg-blue-500/20 border-blue-400 text-blue-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'}`}
                                >
                                    Apenas Essenciais
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleChangeConsent('accepted')}
                                    className={`py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${lgpdConsent === 'accepted' ? 'bg-green-500/20 border-green-400 text-green-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'}`}
                                >
                                    Aceitar Todos
                                </button>
                            </div>
                        </div>

                        <div className="border-t border-white/5 pt-4 mt-4 space-y-3">
                            <button
                                type="button"
                                onClick={handleDownloadData}
                                disabled={isExporting}
                                className="flex items-center justify-center gap-2 w-full bg-white text-black hover:bg-slate-200 font-black py-4 rounded-2xl transition-all text-[10px] uppercase tracking-widest active:scale-95"
                            >
                                <i className={`fas ${isExporting ? 'fa-spinner fa-spin' : 'fa-download'}`}></i> {isExporting ? 'Preparando seus dados...' : 'Baixar Meus Dados (JSON)'}
                            </button>
                            <a
                                href="mailto:outfybrasil@gmail.com?subject=Solicitação de Dados LGPD - Dirole"
                                className="flex items-center justify-center gap-2 w-full bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 font-black py-4 rounded-2xl transition-all text-[10px] uppercase tracking-widest border border-blue-500/20"
                            >
                                <i className="fas fa-envelope"></i> Falar com DPO / Cópia Completa
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
