import React, { useState } from 'react';
import { LoginScreen } from './LoginScreen';
import { VerificationPendingScreen } from './VerificationPendingScreen';
import { InAppToast, ToastData } from './InAppToast';
import { updateUserPassword } from '../services/authService';
import { User } from '../types';

interface AuthFlowProps {
    showSplash: boolean;
    isAuthChecking: boolean;
    currentUser: User | null;
    isEmailUnverified: boolean;
    verificationEmail: string;
    isPasswordRecovery?: boolean;
    onPasswordRecoveryComplete?: () => void;
    onNeedsEmailVerification?: (email: string) => void;
    setCurrentUser: (user: User | null) => void;
    toasts: ToastData[];
    removeToast: (id: string) => void;
}

export const AuthFlow: React.FC<AuthFlowProps> = ({
    showSplash,
    isAuthChecking,
    currentUser,
    isEmailUnverified,
    verificationEmail,
    isPasswordRecovery = false,
    onPasswordRecoveryComplete,
    onNeedsEmailVerification,
    setCurrentUser,
    toasts,
    removeToast
}) => {
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [recoveryError, setRecoveryError] = useState<string | null>(null);
    const [recoveryLoading, setRecoveryLoading] = useState(false);

    const handlePasswordUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        setRecoveryError(null);
        if (newPassword.length < 8) {
            setRecoveryError('A nova senha deve ter pelo menos 8 caracteres.');
            return;
        }
        if (newPassword !== confirmNewPassword) {
            setRecoveryError('As senhas não coincidem.');
            return;
        }
        setRecoveryLoading(true);
        try {
            await updateUserPassword(newPassword);
            setNewPassword('');
            setConfirmNewPassword('');
            onPasswordRecoveryComplete?.();
        } catch (err: unknown) {
            setRecoveryError(err instanceof Error ? err.message : 'Erro ao atualizar a senha.');
        } finally {
            setRecoveryLoading(false);
        }
    };

    if (showSplash || isAuthChecking) {
        return (
            <div className="fixed inset-0 h-[100dvh] w-full bg-[#0f0518] flex flex-col items-center justify-center relative overflow-hidden z-[9999]">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-black to-blue-900/20"></div>
                <div className="z-10 text-center animate-fade-in flex flex-col items-center">
                    <div className="w-48 h-48 mb-6 relative">
                        <div className="absolute inset-0 bg-dirole-primary/40 blur-[80px] animate-pulse"></div>
                        <img
                            src="/og-image.png"
                            alt="Dirole Logo"
                            className="w-full h-full object-contain relative z-10 drop-shadow-[0_0_30px_rgba(139,92,246,0.4)]"
                        />
                    </div>
                    <h1 className="text-7xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-dirole-primary via-dirole-secondary to-orange-400 mb-3 animate-pulse-slow drop-shadow-[0_0_20px_rgba(139,92,246,0.6)] px-4 no-clip">
                        DIROLE
                    </h1>
                    <p className="text-slate-400 font-black tracking-[0.4em] text-[10px] uppercase opacity-90">O Termômetro do Rolê</p>
                    <div className="mt-10 flex justify-center">
                        <div className="w-10 h-10 border-4 border-dirole-primary/30 border-t-dirole-primary rounded-full animate-spin"></div>
                    </div>
                </div>
                <div className="fixed top-[max(1rem,env(safe-area-inset-top))] left-4 right-4 z-[9999] pointer-events-none flex flex-col items-center">
                    {toasts.map(toast => (
                        <InAppToast key={toast.id} toast={toast} onClose={removeToast} />
                    ))}
                </div>
            </div>
        );
    }

    if (isPasswordRecovery) {
        return (
            <div className="fixed inset-0 h-[100dvh] w-full bg-[#0f0518] overflow-y-auto flex flex-col items-center justify-center p-6 z-[9999]">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-black to-blue-900/20 pointer-events-none"></div>
                <form
                    onSubmit={handlePasswordUpdate}
                    className="w-full max-w-sm bg-white/5 border border-white/10 rounded-3xl p-8 text-center shadow-2xl backdrop-blur-md relative z-10 space-y-4"
                >
                    <div className="w-16 h-16 bg-dirole-primary/20 rounded-full flex items-center justify-center mx-auto border border-dirole-primary/40">
                        <i className="fas fa-key text-2xl text-dirole-primary"></i>
                    </div>
                    <h2 className="text-2xl font-bold text-white">Nova Senha</h2>
                    <p className="text-slate-400 text-xs">Escolha uma nova senha com pelo menos 8 caracteres.</p>
                    {recoveryError && (
                        <div className="p-3 rounded-xl text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/30">
                            {recoveryError}
                        </div>
                    )}
                    <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Nova senha (mín. 8 caracteres)"
                        minLength={8}
                        required
                        className="w-full bg-black/40 border border-white/15 rounded-xl p-3.5 text-white text-sm focus:border-dirole-primary focus:outline-none"
                    />
                    <input
                        type="password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Confirmar nova senha"
                        minLength={8}
                        required
                        className="w-full bg-black/40 border border-white/15 rounded-xl p-3.5 text-white text-sm focus:border-dirole-primary focus:outline-none"
                    />
                    <button
                        type="submit"
                        disabled={recoveryLoading}
                        className="w-full bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white font-bold py-3.5 rounded-xl shadow-lg active:scale-95 transition-all disabled:opacity-50"
                    >
                        {recoveryLoading ? <i className="fas fa-circle-notch fa-spin"></i> : 'Salvar Nova Senha'}
                    </button>
                </form>
                <div className="fixed top-[max(1rem,env(safe-area-inset-top))] left-4 right-4 z-[9999] pointer-events-none flex flex-col items-center">
                    {toasts.map(toast => (
                        <InAppToast key={toast.id} toast={toast} onClose={removeToast} />
                    ))}
                </div>
            </div>
        );
    }

    if (isEmailUnverified) {
        return (
            <div className="fixed inset-0 h-[100dvh] w-full bg-[#0f0518] overflow-hidden">
                <VerificationPendingScreen
                    email={verificationEmail}
                    onVerified={() => window.location.reload()}
                />
                <div className="fixed top-[max(1rem,env(safe-area-inset-top))] left-4 right-4 z-[9999] pointer-events-none flex flex-col items-center">
                    {toasts.map(toast => (
                        <InAppToast key={toast.id} toast={toast} onClose={removeToast} />
                    ))}
                </div>
            </div>
        );
    }

    if (!currentUser) {
        return (
            <div className="fixed inset-0 h-[100dvh] w-full bg-[#0f0518] overflow-y-auto safe-scroll">
                <LoginScreen
                    onLoginSuccess={setCurrentUser}
                    onNeedsEmailVerification={onNeedsEmailVerification}
                />
                <div className="fixed top-[max(1rem,env(safe-area-inset-top))] left-4 right-4 z-[9999] pointer-events-none flex flex-col items-center">
                    {toasts.map(toast => (
                        <InAppToast key={toast.id} toast={toast} onClose={removeToast} />
                    ))}
                </div>
            </div>
        );
    }

    return null;
};
