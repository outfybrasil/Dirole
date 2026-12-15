import React, { useState } from 'react';
import { triggerHaptic, getUserProfile } from '../services/mockService';
import { saveUserPreferences } from '../services/v2Service';

interface OnboardingModalProps {
    isOpen: boolean;
    onClose: () => void;
}

const PREF_OPTIONS = [
    { id: 'Bar', label: '🍻 Barzinho' },
    { id: 'Balada', label: '🪩 Balada' },
    { id: 'Pub', label: '🎸 Pub / Rock' },
    { id: 'Restaurante', label: '🍽️ Gastronomia' },
    { id: 'Pagode', label: '🥁 Pagode / Samba' },
    { id: 'Eletrônica', label: '🎧 Eletrônica' },
];

const STEPS = [
    {
        title: "BEM-VINDO AO DIROLE",
        subtitle: "O Radar oficial da curtição",
        description: "Descubra o que está acontecendo nos melhores lugares da cidade em tempo real. Sem fakes, só a real da galera.",
        icon: "🚀",
        color: "from-dirole-primary to-dirole-secondary"
    },
    {
        title: "TERMÔMETRO SOCIAL",
        subtitle: "Como está o rolê agora?",
        description: "Veja a Vibe, os Preços e a Lotação de cada lugar antes de sair de casa. Economize tempo e dinheiro.",
        icon: "🔥",
        color: "from-orange-500 to-rose-600"
    },
    {
        title: "CONECTE-SE",
        subtitle: "Sua elite reunida",
        description: "Adicione seus amigos via QR Code e veja em qual rolê eles deram check-in. Nunca mais perca um encontro.",
        icon: "🤝",
        color: "from-blue-500 to-indigo-600"
    },
    {
        title: "GANHE RECOMPENSAS",
        subtitle: "Suba de nível",
        description: "Dê check-in, avalie os locais e ganhe XP. Desbloqueie medalhas exclusivas e domine o ranking da cidade.",
        icon: "🏆",
        color: "from-yellow-400 to-orange-500"
    }
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ isOpen, onClose }) => {
    const [currentStep, setCurrentStep] = useState(0);
    const [selectedPrefs, setSelectedPrefs] = useState<string[]>([]);

    if (!isOpen) return null;

    const totalSteps = STEPS.length + 1; // Last step is Smart Preferences picker
    const isPrefStep = currentStep === STEPS.length;

    const togglePref = (id: string) => {
        triggerHaptic();
        setSelectedPrefs((prev) => prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]);
    };

    const handleFinish = () => {
        const user = getUserProfile();
        if (selectedPrefs.length > 0 && user) {
            void saveUserPreferences(user.id, selectedPrefs);
        }
        localStorage.setItem('dirole_onboarding_seen', 'true');
        onClose();
    };

    const handleNext = () => {
        triggerHaptic();
        if (currentStep < totalSteps - 1) {
            setCurrentStep(prev => prev + 1);
        } else {
            handleFinish();
        }
    };

    const step = STEPS[Math.min(currentStep, STEPS.length - 1)];

    return (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[1000] flex items-center justify-center p-6 sm:p-0">
            <div className="absolute inset-0 bg-[#0f0518]/95 backdrop-blur-xl animate-fade-in"></div>

            <div className="relative w-full max-w-sm flex flex-col items-center text-center animate-scale-in">
                {isPrefStep ? (
                    <>
                        <div className="w-24 h-24 rounded-[2rem] bg-gradient-to-br from-dirole-primary to-dirole-secondary flex items-center justify-center text-5xl shadow-2xl mb-6">
                            ✨
                        </div>
                        <h2 className="text-2xl font-black italic tracking-tight text-white mb-2">
                            O QUE VOCÊ CURTE?
                        </h2>
                        <p className="text-slate-300 text-xs mb-6 px-4">
                            Escolha seus estilos favoritos para personalizarmos os rolês pra você.
                        </p>
                        <div className="grid grid-cols-2 gap-2.5 w-full mb-8">
                            {PREF_OPTIONS.map((opt) => {
                                const active = selectedPrefs.includes(opt.id);
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => togglePref(opt.id)}
                                        className={`py-3.5 px-3 rounded-2xl text-xs font-bold border transition-all ${active
                                            ? 'bg-dirole-primary text-white border-dirole-primary shadow-lg scale-[1.02]'
                                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                                            }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                    </>
                ) : (
                    <>
                        <div className={`w-32 h-32 rounded-[2.5rem] bg-gradient-to-br ${step.color} flex items-center justify-center text-6xl shadow-2xl mb-10 transform transition-all duration-500 scale-110`}>
                            {step.icon}
                        </div>

                        <div className="space-y-4 mb-12">
                            <h2 className="text-3xl font-black italic tracking-tighter text-white">
                                {step.title}
                            </h2>
                            <p className="text-dirole-primary font-black uppercase tracking-[0.2em] text-xs">
                                {step.subtitle}
                            </p>
                            <p className="text-slate-300 text-sm leading-relaxed font-medium px-4">
                                {step.description}
                            </p>
                        </div>
                    </>
                )}

                <div className="flex gap-2 mb-10">
                    {Array.from({ length: totalSteps }).map((_, i) => (
                        <div
                            key={i}
                            className={`h-1.5 rounded-full transition-all duration-300 ${i === currentStep ? 'w-8 bg-dirole-primary' : 'w-2 bg-white/10'}`}
                        ></div>
                    ))}
                </div>

                <button
                    type="button"
                    onClick={handleNext}
                    className="w-full bg-white text-black font-black py-4 rounded-2xl shadow-xl active:scale-95 transition-all text-xs uppercase tracking-[0.2em] hover:bg-slate-200"
                >
                    {isPrefStep ? 'Bora pro Rolê!' : 'Próximo'}
                </button>

                {!isPrefStep && (
                    <button
                        type="button"
                        onClick={handleFinish}
                        className="mt-6 text-xs font-bold text-slate-400 uppercase tracking-widest hover:text-white transition-colors"
                    >
                        Pular Introdução
                    </button>
                )}
            </div>
        </div>
    );
};
