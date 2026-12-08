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

  // GLOBAL AUTH CHECK + REALTIME AUTH STATE LISTENER (handles OAuth PKCE callbacks)
  useEffect(() => {
    let isMounted = true;

    const syncFromSession = async (authUser: { id: string; email?: string; user_metadata?: any }) => {
      const synced = await syncUserProfile(authUser.id, {
        email: authUser.email || '',
        name: authUser.user_metadata?.name || authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'Usuário',
        avatar: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture,
      });
      if (synced && isMounted) {
        setUser(synced);
      }
      // Clean OAuth query params (?code=...) after successful login
      if (window.location.search.includes('code=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (session?.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
        const authUser = session.user;
        // Defer DB queries outside onAuthStateChange callback to avoid Supabase auth lock deadlocks
        setTimeout(async () => {
          if (!isMounted) return;
          await syncFromSession(authUser);
          if (isMounted) setIsLoading(false);
        }, 0);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        localStorage.removeItem('dirole_user_profile');
        if (isMounted) setIsLoading(false);
      }
    });

    const initAuth = async () => {
      try {
        const localProfile = getUserProfile();
        if (localProfile && isMounted) setUser(localProfile);

        // Preserve guest profiles or cached sessions while offline
        if (localProfile?.id?.startsWith('guest_') || !navigator.onLine) {
          return;
        }

        // Wait briefly if OAuth PKCE ?code= is currently being exchanged by Supabase
        const isOAuthCallback = window.location.search.includes('code=') || window.location.hash.includes('access_token=');
        const session = await getCurrentSession({ throwOnNetworkError: true });
        if (!isMounted) return;

        if (session) {
          const synced = await syncUserProfile(session.userId, {
            email: session.email,
            name: session.name,
          });
          if (synced && isMounted) setUser(synced);
        } else if (!isOAuthCallback) {
          setUser(null);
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

  // Native / Mobile View
  // We pass 'user' if we have it, otherwise MobileLayout handles the AuthFlow
  return (
    <>
      <OfflineBanner />
      <AppDialogHost />
      <MobileLayout preloadedUser={user} />
    </>
  );
}

export default App;