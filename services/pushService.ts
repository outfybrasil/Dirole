import { Capacitor } from '@capacitor/core';
import { supabase } from './supabaseClient';
import { requestNotificationPermission } from './mockService';

/**
 * Registers device push token if a native push plugin is available,
 * or requests Web Notification permission on browser.
 * Safe no-op if Firebase / APNs is not yet configured.
 */
export const registerDevicePushToken = async (userId: string): Promise<boolean> => {
    if (!userId || userId.startsWith('guest_')) return false;

    const platform: 'android' | 'ios' | 'web' = Capacitor.isNativePlatform()
        ? (Capacitor.getPlatform() === 'ios' ? 'ios' : 'android')
        : 'web';

    if (platform === 'web') {
        requestNotificationPermission();
        return false;
    }

    try {
        const capPlugins = (window as unknown as { Capacitor?: { Plugins?: { PushNotifications?: {
            requestPermissions: () => Promise<{ receive: string }>;
            register: () => Promise<void>;
            addListener: (event: string, cb: (data: { value?: string }) => void) => Promise<{ remove: () => void }>;
        } } } }).Capacitor?.Plugins?.PushNotifications;

        if (!capPlugins) return false;

        const perm = await capPlugins.requestPermissions();
        if (perm.receive !== 'granted') return false;

        await capPlugins.addListener('registration', async (tokenData) => {
            if (!tokenData?.value) return;
            await supabase
                .from('device_tokens')
                .upsert(
                    {
                        user_id: userId,
                        token: tokenData.value,
                        platform,
                        updated_at: new Date().toISOString(),
                    },
                    { onConflict: 'user_id,token' }
                );
        });

        await capPlugins.register();
        return true;
    } catch (e) {
        console.warn('[Push] Native registration skipped:', e);
        return false;
    }
};
