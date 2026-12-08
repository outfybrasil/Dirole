import React, { useEffect, useRef, useState } from 'react';
import { DialogRequest, subscribeDialogs } from '../services/dialogService';

export const AppDialogHost: React.FC = () => {
    const [queue, setQueue] = useState<DialogRequest[]>([]);
    const resolvedSetRef = useRef(new WeakSet<DialogRequest>());

    useEffect(() => {
        return subscribeDialogs((req) => {
            setQueue((prev) => [...prev, req]);
        });
    }, []);

    const current = queue[0] || null;

    const handleClose = (target: DialogRequest | null, confirmed: boolean) => {
        if (!target || resolvedSetRef.current.has(target)) return;
        resolvedSetRef.current.add(target);
        setQueue((prev) => prev.filter((item) => item !== target));
        target.resolve(confirmed);
    };

    useEffect(() => {
        if (!current) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                handleClose(current, current.mode === 'alert');
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [current]);

    if (!current) return null;

    const isDanger = current.variant === 'danger';
    const isSuccess = current.variant === 'success';

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={current.title || 'Aviso'}
            className="fixed inset-0 z-[10000] flex items-center justify-center p-5"
        >
            <div
                className="absolute inset-0 bg-black/75 backdrop-blur-sm animate-fade-in"
                onClick={() => handleClose(current, current.mode === 'alert')}
            />
            <div className="relative w-full max-w-sm bg-[#160b29] border border-white/15 rounded-3xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.85)] animate-scale-in">
                <div className="flex items-center gap-3 mb-3">
                    <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                            isDanger
                                ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                                : isSuccess
                                ? 'bg-green-500/15 text-green-400 border border-green-500/30'
                                : 'bg-dirole-primary/15 text-dirole-primary border border-dirole-primary/30'
                        }`}
                    >
                        <i
                            className={`fas ${
                                isDanger ? 'fa-exclamation-triangle' : isSuccess ? 'fa-check-circle' : 'fa-bell'
                            }`}
                        />
                    </div>
                    <h3 className="text-base font-black text-white tracking-tight">
                        {current.title || 'Dirole'}
                    </h3>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line mb-6">
                    {current.message}
                </p>

                <div className="flex gap-3">
                    {current.mode === 'confirm' && (
                        <button
                            type="button"
                            onClick={() => handleClose(current, false)}
                            className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-bold text-xs uppercase tracking-wider active:scale-95 transition-all"
                        >
                            {current.cancelLabel || 'Cancelar'}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => handleClose(current, true)}
                        className={`flex-1 py-3 rounded-xl font-bold text-xs uppercase tracking-wider text-white shadow-lg active:scale-95 transition-all ${
                            isDanger
                                ? 'bg-red-600 hover:bg-red-500'
                                : 'bg-gradient-to-r from-dirole-primary to-dirole-secondary hover:opacity-95'
                        }`}
                    >
                        {current.confirmLabel || 'OK'}
                    </button>
                </div>
            </div>
        </div>
    );
};
