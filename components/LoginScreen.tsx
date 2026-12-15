import React, { useState } from 'react';
import { signUpWithEmail, signInWithEmail, signInWithGoogle, getCurrentSession, sendPasswordResetEmail } from '../services/authService';
import { saveUserProfileLocal, triggerHaptic, syncUserProfile, isNicknameAvailable, uploadFile } from '../services/mockService';
import { User } from '../types';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';
import { RegisterWizard } from './Login/RegisterWizard';

interface LoginScreenProps {
    onLoginSuccess: (user: User) => void;
    onNeedsEmailVerification?: (email: string) => void;
    isModal?: boolean;
    onClose?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess, onNeedsEmailVerification, isModal = false, onClose }) => {
    const [isRegistering, setIsRegistering] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [infoMsg, setInfoMsg] = useState<string | null>(null);
    const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);

    // Form Fields
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [guestName, setGuestName] = useState('');
    const [isGuestInputVisible, setIsGuestInputVisible] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    // EULA
    const [acceptedTerms, setAcceptedTerms] = useState(false);

    const resetForm = () => {
        setErrorMsg(null);
        setInfoMsg(null);
        setPassword('');
        setIsLoading(false);
        setAcceptedTerms(false);
    };

    const handleForgotPassword = async () => {
        setErrorMsg(null);
        setInfoMsg(null);
        if (!email.trim()) {
            setErrorMsg('Digite seu e-mail acima primeiro para receber o link de recuperação.');
            return;
        }
        setIsLoading(true);
        try {
            await sendPasswordResetEmail(email.trim());
            setInfoMsg('Enviamos um link de recuperação para o seu e-mail!');
        } catch (err: any) {
            setErrorMsg(err?.message || 'Não foi possível enviar o e-mail de recuperação.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setErrorMsg(null);
        try {
            await signInWithEmail(email.trim(), password);
            const session = await getCurrentSession();

            // CHECK VERIFICATION
            if (session && session.emailVerification === false) {
                window.location.reload(); // App.tsx will catch this and show VerificationScreen
                return;
            }

            if (session) {
                const user = await syncUserProfile(session.userId, { email: session.email, name: session.name });
                if (user) {
                    onLoginSuccess(user);
                } else {
                    setErrorMsg("Erro ao sincronizar perfil.");
                }
            }
        } catch (error: any) {
            console.error("[Login] Error:", error);
            const msg = String(error?.message || '').toLowerCase();
            if (
                error?.status === 400 && msg.includes('invalid login credentials') ||
                error?.code === 'invalid_credentials'
            ) {
                setErrorMsg("E-mail ou senha incorretos.");
            } else if (msg.includes('email not confirmed') || error?.code === 'email_not_confirmed') {
                setErrorMsg("Confirme seu e-mail antes de fazer login. Verifique sua caixa de entrada.");
            } else if (error?.status === 429 || msg.includes('rate limit')) {
                setErrorMsg("Muitas tentativas. Tente novamente em alguns minutos.");
            } else {
                setErrorMsg(error?.message || "Erro ao fazer login.");
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleGuestSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!guestName.trim()) return;

        if (!acceptedTerms) {
            setErrorMsg("Você deve aceitar os Termos de Uso.");
            return;
        }

        triggerHaptic();
        const guestUser = saveUserProfileLocal(guestName.trim(), '😎');
        onLoginSuccess(guestUser);
    };

    const handleGoogleLogin = async () => {
        try {
            setIsLoading(true);
            triggerHaptic();
            await signInWithGoogle();
        } catch (error: any) {
            console.error("Google Login Error:", error);
            setErrorMsg("Erro ao conectar com Google. Tente novamente.");
            setIsLoading(false);
        }
    };

    return (
        <div className={`${isModal ? 'w-full max-w-lg mx-auto bg-[#0f0518] rounded-[2.5rem] shadow-2xl border border-white/10 relative max-h-[90vh] overflow-y-auto hide-scrollbar' : 'fixed inset-0 z-[9999] bg-[#0f0518] overflow-y-auto safe-scroll'}`}>

            {/* Close Button for Modal */}
            {isModal && onClose && (
                <button
                    onClick={onClose}
                    className="absolute top-6 right-6 z-50 w-8 h-8 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center transition-all text-slate-400 hover:text-white"
                >
                    <i className="fas fa-times"></i>
                </button>
            )}

            <PrivacyPolicyModal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} />

            {/* Background Gradient */}
            <div className={`${isModal ? 'absolute' : 'fixed'} inset-0 bg-gradient-to-br from-purple-900 via-black to-blue-900 pointer-events-none`}></div>

            {/* Wrapper de Conteúdo */}
            <div className={`${isModal ? 'flex flex-col items-center justify-center p-8 sm:p-12 pb-16 min-h-[500px]' : 'min-h-full w-full flex flex-col items-center justify-center p-6 sm:p-10'} relative z-10`}>

                <div className="w-full max-w-sm flex flex-col items-center my-auto transition-all">

                    {/* Header */}
                    <div className="mb-8 sm:mb-10 text-center animate-fade-in-up w-full">
                        <img
                            src="/og-image.png"
                            alt="Logo"
                            className="w-20 h-20 sm:w-24 sm:h-24 mx-auto mb-6 object-contain drop-shadow-[0_0_25px_rgba(124,58,237,0.5)] hover:scale-110 transition-transform duration-500"
                        />
                        <h1 className="text-3xl sm:text-4xl font-[900] italic tracking-tight text-white mb-2 sm:mb-3">
                            {isRegistering ? 'CRIE SUA CONTA' : 'BEM-VINDO'}
                        </h1>
                        <p className="text-slate-400 text-base sm:text-lg font-medium">
                            {isRegistering ? 'Entre para o rolê mais exclusivo.' : 'Faça login para continuar.'}
                        </p>
                    </div>

                    {errorMsg && (
                        <div className="w-full bg-red-500/10 border border-red-500/20 text-red-200 px-5 py-4 rounded-2xl mb-6 flex items-start gap-3 animate-shake">
                            <i className="fas fa-exclamation-circle mt-1 text-red-400"></i>
                            <span className="text-sm font-medium">{errorMsg}</span>
                        </div>
                    )}

                    {/* Google Login Button */}
                    {!isGuestInputVisible && (
                        <>
                            <button
                                type="button"
                                onClick={handleGoogleLogin}
                                disabled={isLoading}
                                className="w-full bg-white text-black font-extrabold py-3.5 sm:py-4 px-6 rounded-2xl flex items-center justify-center gap-3 hover:bg-slate-100 active:scale-95 transition-all shadow-[0_0_30px_rgba(255,255,255,0.15)] mb-6 sm:mb-8 group relative overflow-hidden"
                            >
                                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent translate-x-[-100%] group-hover:animate-shine"></div>
                                <svg className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                    <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/>
                                    <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"/>
                                    <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"/>
                                    <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/>
                                </svg>
                                <span className="text-base sm:text-lg">Continuar com Google</span>
                            </button>

                            <div className="relative w-full text-center mb-6 sm:mb-8">
                                <div className="absolute inset-0 flex items-center">
                                    <div className="w-full border-t border-white/10"></div>
                                </div>
                                <span className="relative bg-[#0f0518] px-4 text-xs sm:text-sm text-slate-500 font-bold uppercase tracking-widest">ou use seu e-mail</span>
                            </div>
                        </>
                    )}

                    {isGuestInputVisible ? (
                        <form onSubmit={handleGuestSubmit} className="w-full space-y-6 animate-slide-up">
                            <div className="text-center mb-2">
                                <p className="text-white font-bold text-lg">Como quer ser chamado?</p>
                            </div>
                            <input
                                type="text"
                                value={guestName}
                                onChange={(e) => setGuestName(e.target.value)}
                                placeholder="Seu Apelido"
                                maxLength={15}
                                autoFocus
                                required
                                className="w-full bg-black/40 border border-white/20 rounded-xl p-4 text-center text-white font-bold text-lg focus:border-dirole-primary focus:outline-none backdrop-blur-sm"
                            />

                            {/* EULA CHECKBOX */}
                            <div className="flex items-start gap-2 px-2">
                                <input
                                    type="checkbox"
                                    id="guestTerms"
                                    checked={acceptedTerms}
                                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                                    className="mt-1 w-4 h-4 rounded border-white/30 bg-black/30 accent-dirole-primary"
                                />
                                <label htmlFor="guestTerms" className="text-xs text-slate-400">
                                    Li e concordo com os <button type="button" onClick={() => setIsPrivacyOpen(true)} className="text-dirole-primary hover:underline font-bold">Termos de Uso e Política de Privacidade</button>.
                                </label>
                            </div>

                            <button type="submit" className="w-full bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white font-bold py-4 rounded-xl shadow-lg active:scale-95 transition-all">
                                Entrar como Visitante
                            </button>
                            <button type="button" onClick={() => setIsGuestInputVisible(false)} className="w-full text-slate-500 text-xs py-2">
                                Voltar
                            </button>
                        </form>
                    ) : (
                        <>
                            {!isRegistering && (
                                <form onSubmit={handleLogin} className="w-full space-y-4 animate-fade-in">
                                    <div>
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            placeholder="Email"
                                            required
                                            className="w-full bg-black/30 border border-white/10 rounded-xl p-4 text-white focus:border-dirole-primary focus:outline-none backdrop-blur-sm"
                                        />
                                    </div>
                                    <div className="relative group">
                                        <input
                                            type={showPassword ? "text" : "password"}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            placeholder="Senha"
                                            required
                                            className="w-full bg-black/30 border border-white/10 rounded-xl p-4 pr-12 text-white focus:border-dirole-primary focus:outline-none backdrop-blur-sm"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white focus:outline-none"
                                        >
                                            <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                        </button>
                                    </div>
                                    <div className="flex justify-end">
                                        <button
                                            type="button"
                                            onClick={handleForgotPassword}
                                            disabled={isLoading}
                                            className="text-xs text-slate-400 hover:text-white transition-colors disabled:opacity-50"
                                        >
                                            Esqueceu a senha?
                                        </button>
                                    </div>

                                    {infoMsg && (
                                        <div className="w-full bg-green-500/10 border border-green-500/20 text-green-300 px-4 py-3 rounded-xl text-xs font-semibold text-center">
                                            {infoMsg}
                                        </div>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={isLoading}
                                        className="w-full bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white font-bold py-4 rounded-xl shadow-lg active:scale-95 transition-all flex items-center justify-center"
                                    >
                                        {isLoading ? <i className="fas fa-circle-notch fa-spin"></i> : 'Entrar'}
                                    </button>

                                    <p className="text-[10px] text-slate-500 text-center mt-3 leading-relaxed px-4">
                                        Ao continuar, você concorda com nossos <button type="button" onClick={() => setIsPrivacyOpen(true)} className="text-slate-400 font-bold hover:underline">Termos de Uso e Política de Privacidade (LGPD)</button>.
                                    </p>

                                    <div className="pt-4 border-t border-white/10 mt-4">
                                        <button
                                            type="button"
                                            onClick={() => setIsGuestInputVisible(true)}
                                            className="w-full text-slate-500 text-xs py-2 hover:text-white"
                                        >
                                            Apenas dar uma olhadinha (Visitante)
                                        </button>
                                    </div>
                                </form>
                            )}

                            {isRegistering && (
                                <RegisterWizard
                                    onBack={() => setIsRegistering(false)}
                                    onOpenPrivacy={() => setIsPrivacyOpen(true)}
                                    isLoading={isLoading}
                                    onComplete={async (data) => {
                                        // Map wizard data to existing state vars for existing logic compatibility if needed, OR just call signUp here
                                        const { email: wEmail, pass: wPass, name: wName, age: wAge, gender: wGender, nickname: wNickname, avatar: wAvatar } = data;

                                        // Calculate actual age from birth year for database storage
                                        const currentYear = new Date().getFullYear();
                                        const parsedYear = parseInt(wAge, 10);
                                        const calculatedAge = Number.isFinite(parsedYear) ? currentYear - parsedYear : 18;

                                        // Set local state just in case existing error logic relies on it? 
                                        // Actually better to just call logic directly using the data from wizard.

                                        // Temporary shim to reuse handleRegister logic structure or rewrite it inline here.
                                        setIsLoading(true);
                                        setErrorMsg(null);

                                        try {
                                            if (wNickname) {
                                                const available = await isNicknameAvailable(wNickname);
                                                if (!available) {
                                                    setErrorMsg("Este apelido já está em uso. Escolha outro.");
                                                    setIsLoading(false);
                                                    return;
                                                }
                                            }

                                            const { session: signUpSession } = await signUpWithEmail(wEmail, wPass, wName, {
                                                nickname: wNickname,
                                                avatar: wAvatar,
                                                gender: wGender,
                                                age: calculatedAge.toString(),
                                            });

                                            const session = signUpSession ? await getCurrentSession() : null;

                                            // Only upload avatar when an authenticated session already exists
                                            let finalAvatar = wAvatar;
                                            if (session && data.avatarFile) {
                                                try {
                                                    finalAvatar = await uploadFile(data.avatarFile);
                                                } catch (uploadErr) {
                                                    console.error("Failed to upload avatar, falling back to emoji", uploadErr);
                                                }
                                            }

                                            if (session) {
                                                const synced = await syncUserProfile(session.userId, {
                                                    name: wName,
                                                    nickname: wNickname,
                                                    email: wEmail,
                                                    avatar: finalAvatar,
                                                    gender: wGender,
                                                    age: calculatedAge.toString()
                                                });
                                                if (session.emailVerification === false && onNeedsEmailVerification) {
                                                    onNeedsEmailVerification(wEmail.trim());
                                                } else if (synced) {
                                                    onLoginSuccess(synced);
                                                }
                                                setIsLoading(false);
                                                return;
                                            }

                                            // Email confirmation required (Supabase already sent the verification link)
                                            setIsLoading(false);
                                            if (onNeedsEmailVerification) {
                                                onNeedsEmailVerification(wEmail.trim());
                                            } else {
                                                setInfoMsg('Conta criada! Verifique seu e-mail para ativar sua conta e fazer login.');
                                                setIsRegistering(false);
                                            }


                                        } catch (error: any) {
                                            console.error(error);
                                            const msg = String(error?.message || '').toLowerCase();
                                            if (msg.includes('already registered') || error?.status === 422 || error?.code === 'user_already_exists') {
                                                setErrorMsg("Este e-mail já está cadastrado.");
                                            } else if (error?.status === 429 || msg.includes('rate limit')) {
                                                setErrorMsg("Muitas tentativas. Tente novamente em alguns minutos.");
                                            } else {
                                                setErrorMsg(error?.message || "Erro ao criar conta.");
                                            }
                                            setIsLoading(false);
                                        }
                                    }}
                                />
                            )}
                        </>
                    )}

                    <div className="mt-8 text-center text-slate-400 text-sm">
                        {isRegistering ? 'Já tem conta?' : 'Não tem conta?'}{' '}
                        <button onClick={() => { resetForm(); setIsGuestInputVisible(false); setIsRegistering(!isRegistering); }} className="text-dirole-primary font-bold hover:underline">
                            {isRegistering ? 'Fazer Login' : 'Cadastre-se'}
                        </button>
                    </div>

                    <div className="mt-4 text-center">
                        <button type="button" onClick={() => setIsPrivacyOpen(true)} className="text-[10px] text-slate-600 hover:text-slate-400">
                            Política de Privacidade
                        </button>
                    </div>

                </div>
            </div>
        </div>
    );
};