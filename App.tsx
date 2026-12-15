import { useState, useEffect } from 'react';
import { MobileLayout } from './layouts/MobileLayout';
import { User } from './types';
import { getCurrentSession, supabase } from './services/authService';
import { getUserProfile, syncUserProfile } from './services/mockService';
import { OfflineBanner } from './components/OfflineBanner';
import { AppDialogHost } from './components/AppDialogHost';

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isEmailUnverified, setIsEmailUnverified] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);

  // GLOBAL AUTH CHECK + SINGLE REALTIME AUTH STATE LISTENER (handles OAuth PKCE & PASSWORD_RECOVERY)
  useEffect(() => {
    let isMounted = true;

    const syncFromSession = async (authUser: { id: string; email?: string; email_confirmed_at?: string | null; user_metadata?: Record<string, unknown> }) => {
      const meta = authUser.user_metadata || {};
      const synced = await syncUserProfile(authUser.id, {
        email: authUser.email || '',
        name: (meta.name as string) || (meta.full_name as string) || authUser.email?.split('@')[0] || 'Usuário',
        nickname: meta.nickname as string | undefined,
        avatar: (meta.avatar as string) || (meta.avatar_url as string) || (meta.picture as string),
        gender: meta.gender as string | undefined,
        age: meta.age as string | undefined,
      });
      if (isMounted) {
        if (synced) setUser(synced);
        const unverified = !authUser.email_confirmed_at;
        setIsEmailUnverified(unverified);
        if (unverified) setVerificationEmail(authUser.email || '');
      }
      // Clean OAuth query params (?code=...) after successful login
      if (window.location.search.includes('code=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
        setIsLoading(false);
        return;
      }
      if (session?.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED')) {
        const authUser = session.user;
        // Defer DB queries outside onAuthStateChange callback to avoid Supabase auth lock deadlocks
        setTimeout(async () => {
          if (!isMounted) return;
          await syncFromSession(authUser);
          if (isMounted) setIsLoading(false);
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setIsEmailUnverified(false);
        setIsPasswordRecovery(false);
        localStorage.removeItem('dirole_user_profile');
        if (isMounted) setIsLoading(false);
      }
    });

    const initAuth = async () => {
      try {
        if (window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery')) {
          setIsPasswordRecovery(true);
        }

        const localProfile = getUserProfile();
        if (localProfile && isMounted) setUser(localProfile);

        // Preserve guest profiles or cached sessions while offline
        if (localProfile?.id?.startsWith('guest_') || !navigator.onLine) {
          return;
        }

        const isOAuthCallback = window.location.search.includes('code=') || window.location.hash.includes('access_token=');
        const session = await getCurrentSession({ throwOnNetworkError: true });
        if (!isMounted) return;

        if (session) {
          setIsEmailUnverified(!session.emailVerification);
          if (!session.emailVerification) setVerificationEmail(session.email);
          const synced = await syncUserProfile(session.userId, {
            email: session.email,
            name: session.name,
          });
          if (synced && isMounted) setUser(synced);
        } else if (!isOAuthCallback) {
          setUser(null);
          setIsEmailUnverified(false);
          localStorage.removeItem('dirole_user_profile');
        }
      } catch (e) {
        console.warn('Auth check failed (keeping local profile if available):', e);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    initAuth();

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-[#0f0518] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <>
      <OfflineBanner />
      <AppDialogHost />
      <MobileLayout
        preloadedUser={user}
        initialEmailUnverified={isEmailUnverified}
        initialVerificationEmail={verificationEmail}
        isPasswordRecovery={isPasswordRecovery}
        onPasswordRecoveryComplete={() => setIsPasswordRecovery(false)}
      />
    </>
  );
}

export default App;