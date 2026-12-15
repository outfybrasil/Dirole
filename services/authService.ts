import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabase } from './supabaseClient';

export { supabase };

const getAppRedirectUrl = (path = '') => {
    const base = (import.meta.env.VITE_APP_URL || window.location.origin).replace(/\/$/, '');
    return path ? `${base}/${path.replace(/^\//, '')}` : base;
};

const getEmailVerificationRedirectUrl = () => {
    if (Capacitor.isNativePlatform()) {
        return getAppRedirectUrl('auth-redirect.html?type=verify');
    }
    return window.location.origin;
};

export const signUpWithEmail = async (
    email: string,
    pass: string,
    name: string,
    extraMeta?: { nickname?: string; avatar?: string; gender?: string; age?: string }
) => {
    try {
        const { data, error } = await supabase.auth.signUp({
            email: email.trim(),
            password: pass,
            options: {
                data: {
                    name,
                    ...(extraMeta?.nickname ? { nickname: extraMeta.nickname } : {}),
                    ...(extraMeta?.avatar ? { avatar: extraMeta.avatar } : {}),
                    ...(extraMeta?.gender ? { gender: extraMeta.gender } : {}),
                    ...(extraMeta?.age ? { age: extraMeta.age } : {}),
                },
                emailRedirectTo: getEmailVerificationRedirectUrl(),
            },
        });

        if (error) throw error;
        console.log('[Auth] Sign up successful');
        return { user: data.user, session: data.session };
    } catch (e: unknown) {
        console.error('[Auth] Sign up error:', e instanceof Error ? e.message : e);
        throw e;
    }
};

export const signInWithEmail = async (email: string, pass: string) => {
    try {
        const { data, error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password: pass,
        });

        if (error) throw error;
        console.log('[Auth] Sign in successful');
        return data.session;
    } catch (e: any) {
        console.error('[Auth] Sign in error:', e.message || e);
        throw e;
    }
};

export const signInWithGoogle = async () => {
    try {
        const isNative = Capacitor.isNativePlatform();

        if (isNative) {
            const redirectTo = 'com.dirole.app://oauth/callback';

            const { data, error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo,
                    skipBrowserRedirect: true,
                },
            });

            if (error) throw error;
            if (!data?.url) throw new Error('URL de autenticação Google não retornada.');

            await Browser.open({ url: data.url, windowName: '_blank' });
            return data;
        } else {
            const { data, error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: window.location.origin,
                },
            });
            if (error) throw error;
            return data;
        }
    } catch (e: any) {
        console.error('[Auth] Google Sign-in initialization error:', e);
        throw e;
    }
};

export const signOut = async () => {
    try {
        await supabase.auth.signOut();
        console.log('[Auth] Logout successful');
    } catch (e: any) {
        console.warn('[Auth] Remote logout failed (clearing local session anyway):', e?.message || e);
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    } finally {
        localStorage.removeItem('dirole_user_profile');
        window.location.reload();
    }
};

export const sendVerificationEmail = async (emailOverride?: string) => {
    try {
        let email = emailOverride?.trim();
        if (!email) {
            const { data } = await supabase.auth.getUser();
            email = data.user?.email;
        }
        if (!email) {
            throw new Error('Não foi possível identificar o e-mail para reenvio.');
        }

        const { error } = await supabase.auth.resend({
            type: 'signup',
            email,
            options: {
                emailRedirectTo: getEmailVerificationRedirectUrl(),
            },
        });
        if (error) throw error;
        console.log('[Auth] Verification email resent');
        return true;
    } catch (e: unknown) {
        console.error('[Auth] Error sending verification email:', e);
        throw e;
    }
};

export const verifyEmail = async (code: string) => {
    try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
        console.log('[Auth] Email verified / session exchanged successfully');
        return true;
    } catch (e: any) {
        console.error('[Auth] Error verifying email:', e);
        throw e;
    }
};

export const sendPasswordResetEmail = async (email: string) => {
    const clean = email.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
        throw new Error('Informe um e-mail válido para recuperar a senha.');
    }
    const redirectTo = Capacitor.isNativePlatform()
        ? getAppRedirectUrl('auth-redirect.html?type=recovery')
        : getAppRedirectUrl();
    const { error } = await supabase.auth.resetPasswordForEmail(clean, {
        redirectTo,
    });
    if (error) throw error;
    return true;
};

export const updateUserPassword = async (newPassword: string) => {
    if (!newPassword || newPassword.length < 8) {
        throw new Error('A nova senha deve ter pelo menos 8 caracteres.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return true;
};

export const deleteCurrentAccount = async () => {
    // Clean user files via official Storage API first (Supabase Cloud blocks direct SQL DELETE on storage.objects)
    try {
        const { data: authData } = await supabase.auth.getUser();
        const userId = authData.user?.id;
        const bucket = import.meta.env.VITE_SUPABASE_AVATARS_BUCKET || 'avatars';
        if (userId) {
            const folders = [userId, `${userId}/uploads`];
            for (const folder of folders) {
                const { data: files } = await supabase.storage.from(bucket).list(folder, { limit: 500 });
                if (files && files.length > 0) {
                    const paths = files
                        .filter((f) => f.id && f.name)
                        .map((f) => `${folder}/${f.name}`);
                    if (paths.length > 0) {
                        await supabase.storage.from(bucket).remove(paths);
                    }
                }
            }
        }
    } catch (storageErr) {
        console.warn('[Auth] Storage cleanup before account deletion had partial failure:', storageErr);
    }

    const { error } = await supabase.rpc('delete_user_account');
    if (error) throw error;
    localStorage.removeItem('dirole_user_profile');
    localStorage.removeItem('dirole_nearby_cache_v1');
    localStorage.removeItem('dirole_ext_cache_v1');
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    return true;
};

export const getCurrentSession = async (options?: { throwOnNetworkError?: boolean }) => {
    try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) {
            const isAuthError = sessionError.status === 401 || sessionError.status === 400;
            if (options?.throwOnNetworkError && !isAuthError) {
                throw sessionError;
            }
            return null;
        }

        const user = sessionData.session?.user;
        if (!user) return null;

        return {
            userId: user.id,
            email: user.email || '',
            name: (user.user_metadata?.name as string) || (user.user_metadata?.full_name as string) || user.email?.split('@')[0] || 'Usuário',
            emailVerification: Boolean(user.email_confirmed_at),
        };
    } catch (e: any) {
        if (options?.throwOnNetworkError) {
            throw e;
        }
        return null;
    }
};
