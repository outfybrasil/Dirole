import { useEffect, useRef } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { supabase } from '../services/supabaseClient';

interface UseDeepLinksProps {
    addToast: (toast: { title: string; message: string; type: 'success' | 'error' | 'info' | 'system' }) => void;
}

export const useDeepLinks = ({ addToast }: UseDeepLinksProps) => {
    const isProcessingDeepLink = useRef(false);
    const addToastRef = useRef(addToast);
    addToastRef.current = addToast;

    useEffect(() => {
        let isCancelled = false;
        let appListener: { remove: () => Promise<void> } | null = null;

        const setupDeepLinks = async () => {
            const listener = await CapApp.addListener('appUrlOpen', async (data) => {
                const notify = addToastRef.current;

                try {
                    await Browser.close();
                } catch {
                    /* ignore if browser not open */
                }

                if (isProcessingDeepLink.current) return;
                isProcessingDeepLink.current = true;

                try {
                    const url = new URL(data.url);
                    const isAuthCallback =
                        url.host === 'oauth' ||
                        url.host === 'verify-email' ||
                        url.pathname.includes('oauth/callback') ||
                        url.pathname.includes('verify-email');

                    if (!isAuthCallback) {
                        isProcessingDeepLink.current = false;
                        return;
                    }

                    const errorDesc = url.searchParams.get('error_description') || url.searchParams.get('error');
                    if (errorDesc) {
                        notify({
                            title: 'Erro no Login',
                            message: 'Autenticação cancelada ou falhou.',
                            type: 'error',
                        });
                        isProcessingDeepLink.current = false;
                        return;
                    }

                    // 1. PKCE flow (?code=...)
                    const code = url.searchParams.get('code');
                    if (code) {
                        const { error } = await supabase.auth.exchangeCodeForSession(code);
                        if (error) throw error;

                        const isVerify = url.searchParams.get('type') === 'verify' || url.host === 'verify-email';
                        notify({
                            title: isVerify ? 'E-mail Verificado! ✅' : 'Login Sucesso! 🚀',
                            message: isVerify ? 'Sua conta foi ativada com sucesso.' : 'Bem-vindo ao Dirole!',
                            type: 'success',
                        });
                        setTimeout(() => window.location.reload(), 1000);
                        return;
                    }

                    // 2. Implicit hash fallback (#access_token=...&refresh_token=...)
                    if (url.hash) {
                        const hashParams = new URLSearchParams(url.hash.substring(1));
                        const accessToken = hashParams.get('access_token');
                        const refreshToken = hashParams.get('refresh_token');

                        if (accessToken && refreshToken) {
                            const { error } = await supabase.auth.setSession({
                                access_token: accessToken,
                                refresh_token: refreshToken,
                            });
                            if (error) throw error;

                            notify({
                                title: 'Login Sucesso! 🚀',
                                message: 'Bem-vindo ao Dirole!',
                                type: 'success',
                            });
                            setTimeout(() => window.location.reload(), 1000);
                            return;
                        }
                    }

                    isProcessingDeepLink.current = false;
                } catch (e: any) {
                    console.error('[Deep Link] Auth callback failed:', e?.message || e);
                    notify({
                        title: 'Erro na Autenticação',
                        message: 'Falha ao validar sessão. Tente novamente.',
                        type: 'error',
                    });
                    isProcessingDeepLink.current = false;
                }
            });

            if (isCancelled) {
                await listener.remove();
                return;
            }
            appListener = listener;
        };

        setupDeepLinks();

        return () => {
            isCancelled = true;
            if (appListener) {
                appListener.remove();
            }
        };
    }, []);

    // Handle Web OAuth / Verification error query params cleanly
    useEffect(() => {
        const notify = addToastRef.current;
        const urlParams = new URLSearchParams(window.location.search);
        const errorParam = urlParams.get('error_description') || urlParams.get('error');

        if (errorParam) {
            notify({
                title: 'Erro de Autenticação',
                message: errorParam,
                type: 'error',
            });
            window.history.replaceState({}, '', window.location.pathname);
        }
    }, []);
};
