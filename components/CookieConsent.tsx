
import React, { useState, useEffect } from 'react';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';

export const CookieConsent: React.FC = () => {
    const [isVisible, setIsVisible] = useState(false);
    const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);

    useEffect(() => {
        const consent = localStorage.getItem('dirole_lgpd_consent');
        if (!consent) {
            const timer = setTimeout(() => setIsVisible(true), 1500);
            return () => clearTimeout(timer);
        }
    }, []);

    const handleChoice = (choice: 'accepted' | 'essential') => {
        localStorage.setItem('dirole_lgpd_consent', choice);
        setIsVisible(false);
    };

    if (!isVisible && !isPrivacyOpen) return null;

    return (
        <>
            {isVisible && (
                <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] left-4 right-4 z-[450] animate-slide-up">
                    <div className="bg-[#1a0b2e]/95 backdrop-blur-xl border border-white/10 rounded-[2rem] p-6 shadow-[0_20px_50px_rgba(0,0,0,0.5)] flex flex-col sm:flex-row items-center gap-5 max-w-4xl mx-auto">
                        <div className="flex-1 space-y-2 text-center sm:text-left">
                            <h3 className="text-white font-black text-sm uppercase tracking-widest flex items-center justify-center sm:justify-start gap-2">
                                <i className="fas fa-shield-alt text-dirole-primary"></i>
                                Privacidade & LGPD
                            </h3>
                            <p className="text-[10px] text-slate-400 font-bold leading-relaxed uppercase tracking-tight">
                                UTILIZAMOS COOKIES E SUA LOCALIZAÇÃO PARA O "TERMÔMETRO DO ROLÊ" (LEI 13.709/18). LEIA NOSSA{' '}
                                <button
                                    type="button"
                                    onClick={() => setIsPrivacyOpen(true)}
                                    className="text-white border-b border-dirole-primary hover:text-dirole-primary transition-colors uppercase font-black"
                                >
                                    POLÍTICA DE PRIVACIDADE
                                </button>.
                            </p>
                        </div>
                        <div className="flex gap-2.5 w-full sm:w-auto">
                            <button
                                type="button"
                                onClick={() => handleChoice('essential')}
                                className="flex-1 sm:px-5 py-3.5 bg-white/5 text-slate-300 border border-white/10 font-black text-[10px] uppercase tracking-[0.15em] rounded-2xl hover:bg-white/10 active:scale-95 transition-all"
                            >
                                Essenciais
                            </button>
                            <button
                                type="button"
                                onClick={() => handleChoice('accepted')}
                                className="flex-1 sm:px-7 py-3.5 bg-white text-black font-black text-[10px] uppercase tracking-[0.2em] rounded-2xl hover:bg-slate-200 active:scale-95 transition-all shadow-lg"
                            >
                                Aceitar
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />
        </>
    );
};
