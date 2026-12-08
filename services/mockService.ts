import { supabase, SUPABASE_AVATARS_BUCKET } from './supabaseClient';
import { showAlert } from './dialogService';
import { Location, LocationType, Review, User, FriendUser, FriendshipStatus, Badge, Invite, LocationEvent, GalleryItem, Report, Route, MapBounds, ActivityFeedItem } from '../types';
import { DEFAULT_LOCATION_IMAGES, LEVEL_THRESHOLDS } from '../constants';

export { supabase };

// --- HELPERS ---

const safeJsonParse = <T>(val: unknown, fallback: T): T => {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'object') return val as T;
    if (typeof val === 'string') {
        try {
            return JSON.parse(val) as T;
        } catch {
            return fallback;
        }
    }
    return fallback;
};

const PUBLIC_PROFILE_COLUMNS = 'id, user_id, name, nickname, avatar, points, xp, level, gender, badges';

const escapeLikeFilter = (value: string) =>
    value.trim().replace(/[,().*\\]/g, '').replace(/[%_]/g, '').trim();

const mapProfileRowToUser = (row: any): User => ({
    id: row.user_id || row.id,
    name: row.name || 'Usuário',
    nickname: row.nickname || '',
    email: row.email || undefined,
    avatar: row.avatar || '😎',
    points: Number(row.points) || 0,
    xp: Number(row.xp) || 0,
    level: Number(row.level) || 1,
    gender: row.gender || 'Outro',
    badges: safeJsonParse<Badge[]>(row.badges, []),
    favorites: safeJsonParse<string[]>(row.favorites, []),
});

const determineOpenStatus = (type: LocationType): { isOpen: boolean; hours: string } => {
    const hour = new Date().getHours();
    let isOpen = false;
    let hours = '';

    switch (type) {
        case LocationType.BALADA:
            isOpen = hour >= 22 || hour < 6;
            hours = '22:00 - 06:00';
            break;
        case LocationType.PUB:
        case LocationType.BAR:
            isOpen = hour >= 17 || hour < 2;
            hours = '17:00 - 02:00';
            break;
        case LocationType.RESTAURANTE:
            isOpen = (hour >= 11 && hour < 15) || (hour >= 18 && hour < 23);
            hours = '11:00-15:00 • 18:00-23:00';
            break;
        default:
            isOpen = hour >= 9 && hour < 20;
            hours = '09:00 - 20:00';
    }
    return { isOpen, hours };
};

const mapLocationRow = (doc: any, userLat?: number, userLng?: number): Location => {
    const type = (doc.type as LocationType) || LocationType.BAR;
    const { isOpen: defaultOpen, hours } = determineOpenStatus(type);
    const parsedStats = safeJsonParse<any>(doc.stats, {});
    const lat = doc.latitude ?? doc.lat ?? 0;
    const lng = doc.longitude ?? doc.lng ?? 0;

    return {
        id: doc.id,
        name: doc.name,
        address: doc.address || 'Endereço não informado',
        type,
        latitude: lat,
        longitude: lng,
        imageUrl: doc.image_url || DEFAULT_LOCATION_IMAGES[type] || DEFAULT_LOCATION_IMAGES[LocationType.OUTRO],
        verified: Boolean(doc.verified),
        votesForVerification: doc.votes_for_verification ?? 0,
        isOfficial: Boolean(doc.is_official),
        ownerId: doc.owner_id || undefined,
        officialDescription: doc.official_description || undefined,
        instagram: doc.instagram || undefined,
        whatsapp: doc.whatsapp || undefined,
        isOpen: typeof doc.is_open === 'boolean' ? doc.is_open : defaultOpen,
        openingHours: hours,
        distance:
            userLat !== undefined && userLng !== undefined
                ? calculateDistance(userLat, userLng, lat, lng)
                : undefined,
        stats: {
            avgPrice: parsedStats.avgPrice || 0,
            avgCrowd: parsedStats.avgCrowd || 0,
            avgGender: parsedStats.avgGender || 0,
            avgVibe: parsedStats.avgVibe || 0,
            reviewCount: parsedStats.reviewCount || 0,
            lastUpdated: parsedStats.lastUpdated ? new Date(parsedStats.lastUpdated) : new Date(),
        },
        reviews: [],
    };
};

// --- STORAGE ---

export const uploadFile = async (file: File): Promise<string> => {
    const ext = file.name?.split('.').pop()?.toLowerCase() || 'jpg';
    const safeExt = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) ? ext : 'jpg';
    const filePath = `uploads/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${safeExt}`;

    const { error } = await supabase.storage
        .from(SUPABASE_AVATARS_BUCKET)
        .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type || 'image/jpeg',
        });

    if (error) {
        console.error('[Supabase Storage] Upload failed:', error.message);
        throw error;
    }

    const { data } = supabase.storage.from(SUPABASE_AVATARS_BUCKET).getPublicUrl(filePath);
    return data.publicUrl;
};

export const uploadAvatar = async (userId: string, webPath: string): Promise<string | null> => {
    try {
        const response = await fetch(webPath);
        if (!response.ok) throw new Error(`Falha ao ler imagem local: ${response.status}`);

        const blob = await response.blob();
        const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        const filePath = `${userId}/avatar_${Date.now()}.${ext}`;

        const { error } = await supabase.storage
            .from(SUPABASE_AVATARS_BUCKET)
            .upload(filePath, blob, {
                cacheControl: '3600',
                upsert: true,
                contentType: blob.type || 'image/jpeg',
            });

        if (error) {
            console.error('[Supabase Storage] uploadAvatar failed:', error.message);
            return null;
        }

        const { data } = supabase.storage.from(SUPABASE_AVATARS_BUCKET).getPublicUrl(filePath);
        return data.publicUrl;
    } catch (e: any) {
        console.error('[Supabase Storage] Exception in uploadAvatar:', e?.message || e);
        return null;
    }
};

// --- ROUTES & GEOCODING ---

export const getNearbyRoutes = async (): Promise<Route[]> => [];

export const geocodeAddress = async (
    address: string,
    bias?: { lat: number; lng: number }
): Promise<{ lat: number; lng: number } | null> => {
    try {
        let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1`;
        if (bias) {
            url += `&lat=${bias.lat}&lon=${bias.lng}`;
        }
        const res = await fetch(url);
        if (res.ok) {
            const data = await res.json();
            if (data.features && data.features.length > 0) {
                const coords = data.features[0].geometry.coordinates;
                return { lat: coords[1], lng: coords[0] };
            }
        }
    } catch (e) {
        console.warn('Photon geocode failed:', e);
    }

    try {
        const res = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`
        );
        if (res.ok) {
            const data = await res.json();
            if (data && data.length > 0) {
                return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
            }
        }
    } catch (e) {
        console.warn('Nominatim geocode failed:', e);
    }

    return null;
};

// --- HAPTICS & LOCAL NOTIFICATIONS ---

export const triggerHaptic = (pattern: number | number[] = 10) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
            navigator.vibrate(pattern);
        } catch {
            // ignore
        }
    }
};

export const requestNotificationPermission = async () => {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        return permission === 'granted';
    }
    return false;
};

export const sendLocalNotification = async (title: string, body: string, url: string = '/') => {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
        try {
            if ('serviceWorker' in navigator) {
                const registration = await navigator.serviceWorker.getRegistration();
                if (registration && registration.active) {
                    return await registration.showNotification(title, {
                        body,
                        icon: '/icon-192.png',
                        badge: '/icon-192.png',
                        vibrate: [200, 100, 200],
                        tag: 'dirole-notification',
                        renotify: true,
                        data: { url },
                    } as any);
                }
            }
            const notification = new Notification(title, {
                body,
                icon: '/icon-192.png',
                tag: 'dirole-notification',
                data: { url },
            } as any);
            notification.onclick = () => {
                window.focus();
                notification.close();
            };
        } catch (e) {
            console.warn('Erro ao enviar notificação:', e);
        }
    }
};

// --- BLOCKED USERS ---

export const blockUser = async (blockerId: string, blockedId: string): Promise<boolean> => {
    if (blockerId.startsWith('guest_')) return false;
    try {
        const { error } = await supabase.from('blocked_users').upsert(
            { blocker_id: blockerId, blocked_id: blockedId },
            { onConflict: 'blocker_id,blocked_id' }
        );
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] blockUser failed:', e?.message || e);
        return false;
    }
};

export const getBlockedUsers = async (userId: string): Promise<string[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('blocked_users')
            .select('blocked_id')
            .eq('blocker_id', userId);
        if (error) throw error;
        return (data || []).map((row) => row.blocked_id);
    } catch (e: any) {
        console.warn('[Supabase] getBlockedUsers failed:', e?.message || e);
        return [];
    }
};

// --- USER PROFILE ---

export const isNicknameAvailable = async (nickname: string, excludeUserId?: string): Promise<boolean> => {
    const clean = nickname.trim();
    if (!clean) return false;
    try {
        let query = supabase
            .from('profiles')
            .select('user_id')
            .ilike('nickname', clean)
            .limit(1);

        if (excludeUserId) {
            query = query.neq('user_id', excludeUserId);
        }

        const { data, error } = await query;
        if (error) throw error;
        return !data || data.length === 0;
    } catch (e: any) {
        console.warn('[Supabase] isNicknameAvailable check failed:', e?.message || e);
        return false;
    }
};

export const syncUserProfile = async (authId: string, meta: any): Promise<User | null> => {
    try {
        const { data: existing, error: fetchError } = await supabase
            .from('profiles')
            .select('*')
            .eq('user_id', authId)
            .maybeSingle();

        if (fetchError) throw fetchError;

        if (existing) {
            const updates: Record<string, any> = {};
            if (meta?.nickname && meta.nickname !== existing.nickname) updates.nickname = meta.nickname;
            if (meta?.avatar && (!existing.avatar || existing.avatar === '😎')) updates.avatar = meta.avatar;
            if (meta?.gender && meta.gender !== existing.gender) updates.gender = meta.gender;

            let finalRow = existing;
            if (Object.keys(updates).length > 0) {
                updates.updated_at = new Date().toISOString();
                const { data: updated, error: updateError } = await supabase
                    .from('profiles')
                    .update(updates)
                    .eq('user_id', authId)
                    .select('*')
                    .single();
                if (!updateError && updated) {
                    finalRow = updated;
                }
            }

            const user = mapProfileRowToUser(finalRow);
            localStorage.setItem('dirole_user_profile', JSON.stringify(user));
            return user;
        }

        // Create profile if it doesn't exist yet
        const newProfile = {
            user_id: authId,
            name: meta?.name || meta?.email?.split('@')[0] || 'Usuário',
            nickname: meta?.nickname || null,
            email: meta?.email || null,
            avatar: meta?.avatar || '😎',
            gender: meta?.gender || 'Outro',
            points: 0,
            xp: 0,
            level: '1',
            badges: [],
            favorites: [],
        };

        const { data: created, error: createError } = await supabase
            .from('profiles')
            .insert(newProfile)
            .select('*')
            .single();

        if (createError) throw createError;

        const user = mapProfileRowToUser(created);
        localStorage.setItem('dirole_user_profile', JSON.stringify(user));
        return user;
    } catch (e: any) {
        console.error('[Supabase] syncUserProfile failed:', e?.message || e);
        return getUserProfile();
    }
};

export const updateUserProfile = async (
    userId: string,
    data: Partial<User>
): Promise<{ success: boolean; error?: string }> => {
    try {
        if (data.nickname) {
            const available = await isNicknameAvailable(data.nickname, userId);
            if (!available) {
                return { success: false, error: 'Este apelido já está em uso.' };
            }
        }

        const payload: Record<string, any> = { updated_at: new Date().toISOString() };
        if (data.name !== undefined) payload.name = data.name;
        if (data.nickname !== undefined) payload.nickname = data.nickname;
        if (data.avatar !== undefined) payload.avatar = data.avatar;
        if (data.gender !== undefined) payload.gender = data.gender;
        if (data.badges !== undefined) payload.badges = data.badges;
        if (data.favorites !== undefined) payload.favorites = data.favorites;

        const { data: updated, error } = await supabase
            .from('profiles')
            .update(payload)
            .eq('user_id', userId)
            .select('*')
            .single();

        if (error) throw error;

        if (updated) {
            const user = mapProfileRowToUser(updated);
            localStorage.setItem('dirole_user_profile', JSON.stringify(user));
        }
        return { success: true };
    } catch (e: any) {
        console.error('[Supabase] updateUserProfile failed:', e?.message || e);
        return { success: false, error: e?.message || 'Erro ao atualizar perfil.' };
    }
};

export const getUserProfile = (): User | null => {
    try {
        const stored = localStorage.getItem('dirole_user_profile');
        if (!stored) return null;
        return JSON.parse(stored) as User;
    } catch {
        localStorage.removeItem('dirole_user_profile');
        return null;
    }
};

export const getUserById = async (userId: string): Promise<User | null> => {
    if (!userId || userId.startsWith('guest_')) return null;
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .eq('user_id', userId)
            .maybeSingle();

        if (error || !data) return null;
        return mapProfileRowToUser(data);
    } catch (e: any) {
        console.error('[Supabase] getUserById failed:', e?.message || e);
        return null;
    }
};

export const saveUserProfileLocal = (name: string, avatar: string): User => {
    const guestUser: User = {
        id: `guest_${Date.now()}`,
        name,
        nickname: name,
        avatar,
        points: 0,
        xp: 0,
        level: 1,
        badges: [],
        favorites: [],
    };
    localStorage.setItem('dirole_user_profile', JSON.stringify(guestUser));
    return guestUser;
};

export const updateUserProgress = async (userId: string, pointsToAdd: number) => {
    if (!userId || userId.startsWith('guest_')) return null;

    try {
        const { data: profile, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('user_id', userId)
            .single();

        if (error || !profile) return null;

        const newPoints = (profile.points || 0) + pointsToAdd;
        const newXp = (profile.xp || 0) + pointsToAdd;

        let newLevel = Number(profile.level) || 1;
        for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
            if (newXp >= LEVEL_THRESHOLDS[i].xp) {
                newLevel = LEVEL_THRESHOLDS[i].level;
                break;
            }
        }

        const currentBadges = safeJsonParse<Badge[]>(profile.badges, []);
        const newBadges = [...currentBadges];
        if (!newBadges.some((b) => b.id === 'first_checkin' || b.id === 'first_review')) {
            newBadges.push({
                id: 'first_checkin',
                icon: '🔥',
                name: 'Primeiro Rolê',
                description: 'Fez sua primeira avaliação no Dirole',
                unlockedAt: new Date(),
            });
        }

        const { data: updated, error: updateErr } = await supabase
            .from('profiles')
            .update({
                points: newPoints,
                xp: newXp,
                level: String(newLevel),
                badges: newBadges,
                updated_at: new Date().toISOString(),
            })
            .eq('user_id', userId)
            .select('*')
            .single();

        if (updateErr || !updated) return null;

        const user = mapProfileRowToUser(updated);
        localStorage.setItem('dirole_user_profile', JSON.stringify(user));
        return user;
    } catch (e: any) {
        console.error('[Supabase] updateUserProgress failed:', e?.message || e);
        return null;
    }
};

export const toggleFavorite = async (locationId: string): Promise<User | null> => {
    const current = getUserProfile();
    if (!current) return null;

    const exists = current.favorites.includes(locationId);
    const updatedFavorites = exists
        ? current.favorites.filter((id) => id !== locationId)
        : [...current.favorites, locationId];

    const updatedUser: User = { ...current, favorites: updatedFavorites };
    localStorage.setItem('dirole_user_profile', JSON.stringify(updatedUser));

    if (!current.id.startsWith('guest_')) {
        try {
            const { error } = await supabase
                .from('profiles')
                .update({ favorites: updatedFavorites, updated_at: new Date().toISOString() })
                .eq('user_id', current.id);
            if (error) {
                console.warn('[Supabase] toggleFavorite sync failed:', error.message);
                localStorage.setItem('dirole_user_profile', JSON.stringify(current));
                return current;
            }
        } catch (e) {
            console.warn('[Supabase] toggleFavorite sync failed:', e);
            localStorage.setItem('dirole_user_profile', JSON.stringify(current));
            return current;
        }
    }

    return updatedUser;
};

// --- SOCIAL / FRIENDS ---

export const getSuggestedUsers = (): FriendUser[] => [];

export const searchUsers = async (query: string, currentUserId: string): Promise<FriendUser[]> => {
    const clean = escapeLikeFilter(query);
    if (!clean) return [];

    try {
        const { data: profiles, error } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .or(`name.ilike.%${clean}%,nickname.ilike.%${clean}%`)
            .neq('user_id', currentUserId)
            .limit(30);

        if (error || !profiles) return [];

        const { data: friendships } = await supabase
            .from('friendships')
            .select('*')
            .or(`requester_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

        const relList = friendships || [];

        return profiles.map((p) => {
            const pUserId = p.user_id || p.id;
            const rel = relList.find(
                (f) =>
                    (f.requester_id === currentUserId && f.receiver_id === pUserId) ||
                    (f.receiver_id === currentUserId && f.requester_id === pUserId)
            );

            let friendshipStatus: FriendshipStatus = FriendshipStatus.NONE;
            if (rel) {
                if (rel.status === 'accepted') {
                    friendshipStatus = FriendshipStatus.ACCEPTED;
                } else if (rel.status === 'pending') {
                    friendshipStatus =
                        rel.requester_id === currentUserId
                            ? FriendshipStatus.PENDING_SENT
                            : FriendshipStatus.PENDING_RECEIVED;
                }
            }

            return {
                ...mapProfileRowToUser(p),
                friendshipStatus,
                friendshipId: rel?.id,
            };
        });
    } catch (e: any) {
        console.error('[Supabase] searchUsers failed:', e?.message || e);
        return [];
    }
};

export const getFriends = async (currentUserId: string): Promise<FriendUser[]> => {
    if (!currentUserId || currentUserId.startsWith('guest_')) return [];

    try {
        const { data: friendships, error } = await supabase
            .from('friendships')
            .select('*')
            .eq('status', 'accepted')
            .or(`requester_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

        if (error || !friendships || friendships.length === 0) return [];

        const friendIdToRel = new Map<string, string>();
        friendships.forEach((f) => {
            const otherId = f.requester_id === currentUserId ? f.receiver_id : f.requester_id;
            friendIdToRel.set(otherId, f.id);
        });

        const friendIds = Array.from(friendIdToRel.keys());
        const { data: profiles, error: profErr } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .in('user_id', friendIds);

        if (profErr || !profiles) return [];

        return profiles.map((p) => ({
            ...mapProfileRowToUser(p),
            friendshipStatus: FriendshipStatus.ACCEPTED,
            friendshipId: friendIdToRel.get(p.user_id || p.id),
        }));
    } catch (e: any) {
        console.error('[Supabase] getFriends failed:', e?.message || e);
        return [];
    }
};

export const sendFriendRequest = async (
    currentUserId: string,
    targetUserId: string
): Promise<{ success: boolean; error?: string }> => {
    if (currentUserId.startsWith('guest_')) {
        return { success: false, error: 'Visitantes não podem adicionar amigos.' };
    }
    if (currentUserId === targetUserId) {
        return { success: false, error: 'Você não pode adicionar a si mesmo.' };
    }

    try {
        const { data: existing } = await supabase
            .from('friendships')
            .select('*')
            .or(
                `and(requester_id.eq.${currentUserId},receiver_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},receiver_id.eq.${currentUserId})`
            )
            .limit(1);

        if (existing && existing.length > 0) {
            const rel = existing[0];
            if (rel.status === 'accepted') return { success: false, error: 'Vocês já são amigos!' };
            if (rel.status === 'pending') {
                return rel.requester_id === currentUserId
                    ? { success: false, error: 'Você já enviou um convite.' }
                    : { success: false, error: 'Você já tem um convite pendente desta pessoa.' };
            }
        }

        const { error } = await supabase.from('friendships').insert({
            requester_id: currentUserId,
            receiver_id: targetUserId,
            status: 'pending',
        });

        if (error) throw error;
        return { success: true };
    } catch (e: any) {
        console.error('[Supabase] sendFriendRequest failed:', e?.message || e);
        return { success: false, error: e?.message || 'Erro ao enviar pedido de amizade.' };
    }
};

export const respondToFriendRequest = async (friendshipId: string, accept: boolean): Promise<boolean> => {
    try {
        if (accept) {
            const { error } = await supabase
                .from('friendships')
                .update({ status: 'accepted', updated_at: new Date().toISOString() })
                .eq('id', friendshipId);
            if (error) throw error;
        } else {
            const { error } = await supabase.from('friendships').delete().eq('id', friendshipId);
            if (error) throw error;
        }
        return true;
    } catch (e: any) {
        console.error('[Supabase] respondToFriendRequest failed:', e?.message || e);
        return false;
    }
};

// --- INVITES ---

export const sendInvites = async (
    fromUser: User,
    friendIds: string[],
    locationId: string,
    locationName: string,
    message?: string
): Promise<boolean> => {
    if (fromUser.id.startsWith('guest_') || friendIds.length === 0) return false;

    try {
        const rows = friendIds.map((friendId) => ({
            from_user_id: fromUser.id,
            to_user_id: friendId,
            location_id: locationId,
            location_name: locationName,
            message: message || 'Bora pro rolê!',
            status: 'pending',
        }));

        const { error } = await supabase.from('invites').insert(rows);
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] sendInvites failed:', e?.message || e);
        return false;
    }
};

export const getPendingInvites = async (userId: string): Promise<Invite[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('invites')
            .select('*')
            .eq('to_user_id', userId)
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data || data.length === 0) return [];

        const senderIds = Array.from(new Set(data.map((i) => i.from_user_id).filter(Boolean)));
        const { data: senders } = senderIds.length > 0
            ? await supabase
                .from('profiles')
                .select('user_id, name, avatar')
                .in('user_id', senderIds)
            : { data: [] };

        const senderMap = new Map((senders || []).map((s) => [s.user_id, s]));

        return data.map((row) => {
            const sender = senderMap.get(row.from_user_id);
            return {
                id: row.id,
                fromUserId: row.from_user_id,
                fromUserName: sender?.name || 'Amigo',
                fromUserAvatar: sender?.avatar || '😎',
                toUserId: row.to_user_id,
                locationId: row.location_id,
                locationName: row.location_name,
                message: row.message,
                status: row.status,
                createdAt: new Date(row.created_at),
            };
        });
    } catch (e: any) {
        console.error('[Supabase] getPendingInvites failed:', e?.message || e);
        return [];
    }
};

export const updateInviteStatus = async (inviteId: string, status: 'accepted' | 'declined'): Promise<boolean> => {
    try {
        const { error } = await supabase.from('invites').update({ status }).eq('id', inviteId);
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] updateInviteStatus failed:', e?.message || e);
        return false;
    }
};

export const getPendingFriendRequests = async (userId: string): Promise<FriendUser[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data: requests, error } = await supabase
            .from('friendships')
            .select('*')
            .eq('receiver_id', userId)
            .eq('status', 'pending')
            .limit(50);

        if (error || !requests || requests.length === 0) return [];

        const requesterIds = requests.map((r) => r.requester_id);
        const { data: profiles } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .in('user_id', requesterIds);

        const reqMap = new Map(requests.map((r) => [r.requester_id, r.id]));

        return (profiles || []).map((p) => ({
            ...mapProfileRowToUser(p),
            friendshipStatus: FriendshipStatus.PENDING_RECEIVED,
            friendshipId: reqMap.get(p.user_id || p.id),
        }));
    } catch (e: any) {
        console.error('[Supabase] getPendingFriendRequests failed:', e?.message || e);
        return [];
    }
};

// --- DISTANCE & EXTERNAL DISCOVERY (OSM / PHOTON) ---

export const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371e3;
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
        Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
};

const mapExternalToLocation = (item: any, source: 'osm' | 'photon'): Location => {
    let lat = 0;
    let lon = 0;
    let name = '';
    let address = '';
    let type = LocationType.BAR;

    if (source === 'osm') {
        lat = item.lat || item.center?.lat;
        lon = item.lon || item.center?.lon;
        name = item.tags?.name || 'Local Sem Nome';

        const street = item.tags?.['addr:street'] || item.tags?.street || '';
        const number = item.tags?.['addr:housenumber'] || '';
        const city = item.tags?.['addr:city'] || item.tags?.city || '';
        const district = item.tags?.['addr:suburb'] || '';

        if (street) {
            address = `${street}${number ? ', ' + number : ''}`;
            if (district) address += ` - ${district}`;
        } else if (district) {
            address = `${district}${city ? ', ' + city : ''}`;
        } else if (city) {
            address = `${city}`;
        } else {
            address = 'Endereço no mapa';
        }

        const rawType = item.tags?.amenity || item.tags?.leisure || item.tags?.shop || item.tags?.cuisine;
        const nameLower = name.toLowerCase();

        if (['nightclub', 'dance', 'stripclub', 'casino'].includes(rawType)) {
            type = LocationType.BALADA;
        } else if (['pub', 'biergarten'].includes(rawType)) {
            type = LocationType.PUB;
        } else if (rawType === 'restaurant' || rawType === 'food_court') {
            type = LocationType.RESTAURANTE;
        } else if (['bar', 'lounge', 'taproom', 'beverages', 'alcohol', 'tobacco'].includes(rawType)) {
            type = LocationType.BAR;
        } else if (nameLower.includes('club') || nameLower.includes('boate')) {
            type = LocationType.BALADA;
        } else if (nameLower.includes('pub')) {
            type = LocationType.PUB;
        } else if (
            nameLower.includes('bistrô') ||
            nameLower.includes('restaurante') ||
            nameLower.includes('grill') ||
            nameLower.includes('pizzaria')
        ) {
            type = LocationType.RESTAURANTE;
        }
    } else {
        lat = item.geometry?.coordinates?.[1];
        lon = item.geometry?.coordinates?.[0];
        name = item.properties?.name || 'Local';
        const p = item.properties || {};
        const street = p.street || p.road || '';
        const number = p.housenumber || '';
        const district = p.district || p.suburb || '';
        const city = p.city || p.town || '';
        if (street) {
            address = `${street}${number ? ', ' + number : ''}`;
            if (district) address += ` - ${district}`;
            else if (city) address += ` - ${city}`;
        } else if (district) {
            address = `${district}${city ? ', ' + city : ''}`;
        } else {
            address = `${city || 'Brasil'}`;
        }
        const osmValue = p.osm_value;
        if (osmValue === 'nightclub' || osmValue === 'dance') type = LocationType.BALADA;
        else if (osmValue === 'pub') type = LocationType.PUB;
        else if (osmValue === 'restaurant') type = LocationType.RESTAURANTE;
    }

    const { isOpen, hours } = determineOpenStatus(type);

    return {
        id: `temp_${source}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        name,
        address,
        type,
        latitude: lat,
        longitude: lon,
        verified: true,
        votesForVerification: 10,
        imageUrl: DEFAULT_LOCATION_IMAGES[type] || DEFAULT_LOCATION_IMAGES[LocationType.OUTRO],
        stats: { avgPrice: 0, avgCrowd: 0, avgGender: 0, avgVibe: 0, reviewCount: 0, lastUpdated: new Date() },
        isOpen,
        openingHours: hours,
        reviews: [],
    };
};

const fetchFromOSM = async (lat: number, lng: number, radius: number = 8000): Promise<Location[]> => {
    const query = `
    [out:json][timeout:12];
    (
      node["amenity"~"bar|pub|nightclub|biergarten|lounge|taproom|restaurant"](around:${radius},${lat},${lng});
      way["amenity"~"bar|pub|nightclub|biergarten|lounge|taproom|restaurant"](around:${radius},${lat},${lng});
    );
    out center 35;
  `;

    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 12000);
    try {
        const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
        const response = await fetch(url, { signal: controller.signal });

        if (!response.ok) return [];
        const text = await response.text();
        if (text.trim().startsWith('<')) return [];
        const data = JSON.parse(text);
        if (!data.elements) return [];

        return data.elements
            .map((el: any) => mapExternalToLocation(el, 'osm'))
            .filter((l: Location) => l.name && l.name !== 'Local Sem Nome' && Number.isFinite(l.latitude) && Number.isFinite(l.longitude));
    } catch {
        return [];
    } finally {
        clearTimeout(id);
    }
};

const fetchFromPhoton = async (lat: number, lng: number): Promise<Location[]> => {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 10000);
    try {
        const [res1, res2] = await Promise.all([
            fetch(`https://photon.komoot.io/api/?q=bar&lat=${lat}&lon=${lng}&limit=10&lang=pt`, { signal: controller.signal }),
            fetch(`https://photon.komoot.io/api/?q=restaurante&lat=${lat}&lon=${lng}&limit=10&lang=pt`, { signal: controller.signal }),
        ]);
        const data1 = res1.ok ? await res1.json() : { features: [] };
        const data2 = res2.ok ? await res2.json() : { features: [] };
        return [...(data1.features || []), ...(data2.features || [])]
            .map((f: any) => mapExternalToLocation(f, 'photon'))
            .filter((l: Location) => Number.isFinite(l.latitude) && Number.isFinite(l.longitude));
    } catch {
        return [];
    } finally {
        clearTimeout(id);
    }
};

// --- LOCATIONS ---

export const searchLocations = async (query: string, userLat: number, userLng: number): Promise<Location[]> => {
    const clean = escapeLikeFilter(query);
    if (!clean) return [];

    try {
        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .or(`name.ilike.%${clean}%,address.ilike.%${clean}%`)
            .limit(40);

        if (error || !data) return [];

        return data
            .map((doc) => mapLocationRow(doc, userLat, userLng))
            .sort((a, b) => (a.distance || 0) - (b.distance || 0));
    } catch (e: any) {
        console.error('[Supabase] searchLocations failed:', e?.message || e);
        return [];
    }
};

export const getLocationsByUser = async (userId: string): Promise<Location[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .eq('owner_id', userId)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];
        return data.map((doc) => mapLocationRow(doc));
    } catch (e: any) {
        console.error('[Supabase] getLocationsByUser failed:', e?.message || e);
        return [];
    }
};

export const getNearbyRoles = async (lat: number, lng: number, bounds?: MapBounds, radiusKm: number = 10): Promise<Location[]> => {
    try {
        const latDelta = Math.max(0.12, (radiusKm + 1) / 111);
        const lngDelta = Math.max(0.12, (radiusKm + 1) / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
        const minLat = bounds ? Math.min(bounds.south, lat - latDelta) : lat - latDelta;
        const maxLat = bounds ? Math.max(bounds.north, lat + latDelta) : lat + latDelta;
        const minLng = bounds ? Math.min(bounds.west, lng - lngDelta) : lng - lngDelta;
        const maxLng = bounds ? Math.max(bounds.east, lng + lngDelta) : lng + lngDelta;

        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .gte('latitude', minLat)
            .lte('latitude', maxLat)
            .gte('longitude', minLng)
            .lte('longitude', maxLng)
            .order('created_at', { ascending: false })
            .limit(200);

        const dbLocations = !error && data ? data.map((doc) => mapLocationRow(doc, lat, lng)) : [];

        if (dbLocations.length >= 10) {
            return dbLocations.sort((a, b) => (a.distance || 0) - (b.distance || 0));
        }

        // Supplement with OSM/Photon if DB has few venues in this region
        let external = await fetchFromOSM(lat, lng);
        if (external.length === 0) {
            external = await fetchFromPhoton(lat, lng);
        }

        const merged = [...dbLocations];
        external.forEach((ext) => {
            const isDup = merged.some(
                (m) =>
                    m.name.toLowerCase() === ext.name.toLowerCase() ||
                    calculateDistance(m.latitude, m.longitude, ext.latitude, ext.longitude) < 35
            );
            if (!isDup) {
                merged.push({
                    ...ext,
                    distance: calculateDistance(lat, lng, ext.latitude, ext.longitude),
                });
            }
        });

        return merged.sort((a, b) => (a.distance || 0) - (b.distance || 0));
    } catch (e: any) {
        console.error('[Supabase] getNearbyRoles failed:', e?.message || e);
        return [];
    }
};

export const createLocation = async (
    data: Omit<
        Location,
        'id' | 'stats' | 'distance' | 'reviews' | 'verified' | 'votesForVerification' | 'isOpen' | 'openingHours'
    > & { cnpj?: string }
): Promise<Location> => {
    const payload: Record<string, any> = {
        name: data.name,
        address: data.address,
        type: data.type,
        latitude: data.latitude,
        longitude: data.longitude,
        image_url: data.imageUrl || DEFAULT_LOCATION_IMAGES[data.type] || DEFAULT_LOCATION_IMAGES[LocationType.OUTRO],
        verified: false,
        votes_for_verification: 0,
        is_official: Boolean(data.isOfficial),
        owner_id: data.ownerId || null,
        official_description: data.officialDescription || null,
        instagram: data.instagram || null,
        whatsapp: data.whatsapp || null,
        ...(data.cnpj ? { cnpj: data.cnpj } : {}),
    };

    const { data: created, error } = await supabase
        .from('locations')
        .insert(payload)
        .select('*')
        .single();

    if (error || !created) {
        throw error || new Error('Erro ao criar local no Supabase.');
    }

    return mapLocationRow(created);
};

export const verifyLocation = async (id: string, userId?: string): Promise<Location | null> => {
    if (!userId || userId.startsWith('guest_') || id.startsWith('temp_')) return null;
    try {
        const { error: verErr } = await supabase
            .from('verifications')
            .insert({ location_id: id, user_id: userId });
        if (verErr) {
            if (verErr.code === '23505') {
                // User already verified this location — do NOT increment again
                return null;
            }
            throw verErr;
        }

        const { data: loc, error: fetchErr } = await supabase
            .from('locations')
            .select('*')
            .eq('id', id)
            .single();

        if (fetchErr || !loc) return null;

        const newVotes = (loc.votes_for_verification || 0) + 1;
        const verified = loc.verified || newVotes >= 3;

        const { data: updated, error: updErr } = await supabase
            .from('locations')
            .update({ votes_for_verification: newVotes, verified, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select('*')
            .single();

        if (updErr || !updated) return null;
        return mapLocationRow(updated);
    } catch (e: any) {
        console.error('[Supabase] verifyLocation failed:', e?.message || e);
        return null;
    }
};

export const checkVerification = async (locationId: string, userId: string): Promise<boolean> => {
    if (!userId || userId.startsWith('guest_') || locationId.startsWith('temp_')) return false;
    try {
        const { data } = await supabase
            .from('verifications')
            .select('id')
            .eq('location_id', locationId)
            .eq('user_id', userId)
            .maybeSingle();
        return Boolean(data);
    } catch {
        return false;
    }
};

export const requestBusinessClaim = async (locationId: string, userId: string, details: any): Promise<boolean> => {
    try {
        const { error } = await supabase.from('business_claims').insert({
            location_id: locationId,
            user_id: userId,
            cnpj: details.cnpj || '',
            description: details.description || details.officialDescription || '',
            instagram: details.instagram || '',
            whatsapp: details.whatsapp || details.phone || '',
            status: 'pending',
        });
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] requestBusinessClaim failed:', e?.message || e);
        return false;
    }
};

export const updateLocationDetails = async (locationId: string, updates: Partial<Location>): Promise<boolean> => {
    try {
        const payload: Record<string, any> = { updated_at: new Date().toISOString() };
        if (updates.officialDescription !== undefined) payload.official_description = updates.officialDescription;
        if (updates.instagram !== undefined) payload.instagram = updates.instagram;
        if (updates.whatsapp !== undefined) payload.whatsapp = updates.whatsapp;
        if (updates.isOpen !== undefined) payload.is_open = updates.isOpen;
        if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl;

        const { error } = await supabase.from('locations').update(payload).eq('id', locationId);
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] updateLocationDetails failed:', e?.message || e);
        return false;
    }
};

// --- REVIEWS ---

export const getReviewsForLocation = async (locationId: string): Promise<Review[]> => {
    if (locationId.startsWith('temp_')) return [];
    try {
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const currentUser = getUserProfile();
        const blockedIds = currentUser ? await getBlockedUsers(currentUser.id) : [];

        const { data, error } = await supabase
            .from('reviews')
            .select('*')
            .eq('location_id', locationId)
            .gte('created_at', oneDayAgo)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];

        return data
            .filter((r) => !blockedIds.includes(r.user_id))
            .map((r) => ({
                id: r.id,
                locationId: r.location_id,
                userId: r.user_id,
                userName: r.user_name || 'Anônimo',
                userAvatar: r.user_avatar || '😎',
                price: r.price,
                crowd: r.crowd,
                gender: r.gender,
                vibe: r.vibe,
                comment: r.comment || '',
                createdAt: new Date(r.created_at),
            }));
    } catch (e: any) {
        console.error('[Supabase] getReviewsForLocation failed:', e?.message || e);
        return [];
    }
};

export const submitReview = async (review: Review, locationContext?: Location): Promise<boolean> => {
    try {
        if (!review.userId || review.userId.startsWith('guest_')) {
            void showAlert('Faça login para enviar avaliações!', { title: 'Login necessário' });
            return false;
        }

        let finalLocationId = review.locationId;

        // If location is temporary (from OSM/Photon), persist it in Supabase first
        if (finalLocationId.startsWith('temp_') && locationContext) {
            const created = await createLocation({
                name: locationContext.name,
                address: locationContext.address,
                type: locationContext.type,
                latitude: locationContext.latitude,
                longitude: locationContext.longitude,
                imageUrl: locationContext.imageUrl,
            });
            finalLocationId = created.id;
        }

        // Prevent duplicate review by same user within 24h
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: existing } = await supabase
            .from('reviews')
            .select('id')
            .eq('location_id', finalLocationId)
            .eq('user_id', review.userId)
            .gte('created_at', oneDayAgo)
            .limit(1);

        if (existing && existing.length > 0) {
            void showAlert('Você já avaliou este local nas últimas 24 horas.', { title: 'Avaliação recente' });
            return false;
        }

        const { error: insertErr } = await supabase.from('reviews').insert({
            location_id: finalLocationId,
            user_id: review.userId,
            user_name: review.userName,
            user_avatar: review.userAvatar,
            price: review.price,
            crowd: review.crowd,
            vibe: review.vibe,
            gender: review.gender,
            comment: review.comment || '',
        });

        if (insertErr) throw insertErr;

        // Update XP/points and recalculate 6-hour rolling stats
        await updateUserProgress(review.userId, 10);

        const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
        const { data: recentReviews, error: reviewsErr } = await supabase
            .from('reviews')
            .select('crowd, vibe, price, gender')
            .eq('location_id', finalLocationId)
            .gte('created_at', sixHoursAgo)
            .limit(500);

        if (!reviewsErr && recentReviews) {
            const count = recentReviews.length;
            const avgCrowd = count ? recentReviews.reduce((acc, r) => acc + (r.crowd || 0), 0) / count : 0;
            const avgVibe = count ? recentReviews.reduce((acc, r) => acc + (r.vibe || 0), 0) / count : 0;
            const avgPrice = count ? recentReviews.reduce((acc, r) => acc + (r.price || 0), 0) / count : 0;
            const avgGender = count ? recentReviews.reduce((acc, r) => acc + (r.gender || 0), 0) / count : 0;

            await supabase
                .from('locations')
                .update({
                    stats: {
                        avgCrowd,
                        avgVibe,
                        avgPrice,
                        avgGender,
                        reviewCount: count,
                        lastUpdated: new Date().toISOString(),
                    },
                    updated_at: new Date().toISOString(),
                })
                .eq('id', finalLocationId);
        }

        triggerHaptic([50, 50]);
        return true;
    } catch (e: any) {
        console.error('[Supabase] submitReview failed:', e?.message || e);
        return false;
    }
};

// --- LEADERBOARD ---

export const getLeaderboard = async (
    scope: 'global' | 'friends' = 'global',
    currentUserId?: string
): Promise<User[]> => {
    try {
        if (scope === 'friends' && currentUserId && !currentUserId.startsWith('guest_')) {
            const friends = await getFriends(currentUserId);
            const me = await getUserById(currentUserId);
            const all = me ? [...friends, me] : friends;
            return all.sort((a, b) => b.points - a.points);
        }

        const { data, error } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .order('points', { ascending: false })
            .limit(50);

        if (error || !data) return [];
        return data.map(mapProfileRowToUser);
    } catch (e: any) {
        console.error('[Supabase] getLeaderboard failed:', e?.message || e);
        return [];
    }
};

export const generateMockActivity = (): ActivityFeedItem | null => null;

export const getRecentActivity = async (limit: number = 20): Promise<(ActivityFeedItem & { createdAt: Date; locationName?: string })[]> => {
    try {
        const { data, error } = await supabase
            .from('reviews')
            .select('id, user_name, user_avatar, comment, vibe, crowd, created_at, location_id, locations(name)')
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error || !data) return [];

        return data.map((row: any) => {
            const locName = row.locations?.name || 'um rolê';
            const userName = row.user_name || 'Alguém';
            const text = row.comment
                ? `${userName} em ${locName}: "${row.comment}"`
                : `${userName} fez check-in em ${locName}`;

            return {
                id: row.id,
                text,
                avatar: row.user_avatar || '😎',
                type: row.comment ? 'review' : 'checkin',
                createdAt: new Date(row.created_at),
                locationName: locName,
            };
        });
    } catch (e: any) {
        console.error('[Supabase] getRecentActivity failed:', e?.message || e);
        return [];
    }
};

export const getEventsForLocation = async (location: Location): Promise<LocationEvent[]> => {
    if (!location?.id || location.id.startsWith('temp_')) return [];
    try {
        const { data, error } = await supabase
            .from('location_events')
            .select('*')
            .eq('location_id', location.id)
            .order('date', { ascending: true })
            .limit(20);
        if (error || !data) return [];
        return data.map((row) => ({
            id: row.id,
            title: row.title,
            date: row.date ? new Date(row.date) : new Date(),
            category: row.category || 'Show',
            description: row.description || '',
            imageUrl: row.image_url || undefined,
        }));
    } catch {
        return [];
    }
};

export const getGalleryForLocation = async (locationId: string): Promise<GalleryItem[]> => {
    if (!locationId || locationId.startsWith('temp_')) return [];
    try {
        const { data, error } = await supabase
            .from('gallery_photos')
            .select('*')
            .eq('location_id', locationId)
            .order('created_at', { ascending: false })
            .limit(30);
        if (error || !data) return [];
        return data.map((row) => ({
            id: row.id,
            imageUrl: row.image_url,
            userName: row.user_name || 'Usuário',
            userAvatar: row.user_avatar || '😎',
            date: new Date(row.created_at),
        }));
    } catch {
        return [];
    }
};

export const uploadGalleryPhoto = async (
    locationId: string,
    user: User,
    file: File
): Promise<GalleryItem | null> => {
    if (!locationId || locationId.startsWith('temp_') || user.id.startsWith('guest_')) return null;
    try {
        const ext = file.name?.split('.').pop()?.toLowerCase() || 'jpg';
        const safeExt = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) ? ext : 'jpg';
        const filePath = `${locationId}/${user.id}_${Date.now()}.${safeExt}`;

        const { error: uploadErr } = await supabase.storage
            .from('gallery')
            .upload(filePath, file, {
                cacheControl: '3600',
                upsert: false,
                contentType: file.type || 'image/jpeg',
            });

        if (uploadErr) throw uploadErr;

        const { data: urlData } = supabase.storage.from('gallery').getPublicUrl(filePath);
        const imageUrl = urlData.publicUrl;

        const { data: row, error: insertErr } = await supabase
            .from('gallery_photos')
            .insert({
                location_id: locationId,
                user_id: user.id,
                user_name: user.nickname || user.name,
                user_avatar: user.avatar || '😎',
                image_url: imageUrl,
            })
            .select('*')
            .single();

        if (insertErr || !row) throw insertErr;

        return {
            id: row.id,
            imageUrl: row.image_url,
            userName: row.user_name || 'Usuário',
            userAvatar: row.user_avatar || '😎',
            date: new Date(row.created_at),
        };
    } catch (e: any) {
        console.error('[Supabase] uploadGalleryPhoto failed:', e?.message || e);
        return null;
    }
};

// --- REPORTS ---

export const submitReport = async (report: Report): Promise<boolean> => {
    try {
        const { error } = await supabase.from('reports').insert({
            target_id: report.targetId,
            target_type: report.targetType,
            reporter_id: report.reporterId || null,
            reason: report.reason.slice(0, 500),
            details: (report.details || '').slice(0, 1000),
            status: 'open',
        });

        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] submitReport failed:', e?.message || e);
        return false;
    }
};

// --- DIROLE STORIES ---

export const createStory = async (
    userId: string,
    userName: string,
    userNickname: string,
    userAvatar: string,
    locationId: string,
    locationName: string,
    photoOrFile: string | File
): Promise<any | null> => {
    if (!userId || userId.startsWith('guest_') || locationId.startsWith('temp_')) return null;
    try {
        const photoUrl = typeof photoOrFile === 'string' ? photoOrFile : await uploadFile(photoOrFile);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 6 * 60 * 60 * 1000);

        const { data, error } = await supabase
            .from('stories')
            .insert({
                user_id: userId,
                user_name: userName,
                user_nickname: userNickname || '',
                user_avatar: userAvatar || '😎',
                location_id: locationId,
                location_name: locationName,
                photo_url: photoUrl,
                viewed_by: [],
                created_at: now.toISOString(),
                expires_at: expiresAt.toISOString(),
            })
            .select('*')
            .single();

        if (error || !data) throw error;

        return {
            id: data.id,
            userId: data.user_id,
            userName: data.user_name,
            userNickname: data.user_nickname,
            userAvatar: data.user_avatar,
            locationId: data.location_id,
            locationName: data.location_name,
            photoUrl: data.photo_url,
            createdAt: new Date(data.created_at),
            expiresAt: new Date(data.expires_at),
            viewedBy: safeJsonParse<string[]>(data.viewed_by, []),
        };
    } catch (e: any) {
        console.error('[Supabase] createStory failed:', e?.message || e);
        return null;
    }
};

export const getStoriesByLocation = async (locationId: string): Promise<any[]> => {
    try {
        const now = new Date().toISOString();
        const { data, error } = await supabase
            .from('stories')
            .select('*')
            .eq('location_id', locationId)
            .gt('expires_at', now)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];

        return data.map((doc) => ({
            id: doc.id,
            userId: doc.user_id,
            userName: doc.user_name,
            userNickname: doc.user_nickname,
            userAvatar: doc.user_avatar,
            locationId: doc.location_id,
            locationName: doc.location_name,
            photoUrl: doc.photo_url,
            createdAt: new Date(doc.created_at),
            expiresAt: new Date(doc.expires_at),
            viewedBy: safeJsonParse<string[]>(doc.viewed_by, []),
        }));
    } catch (e: any) {
        console.error('[Supabase] getStoriesByLocation failed:', e?.message || e);
        return [];
    }
};

export const getStoryCountsByLocations = async (locationIds: string[]): Promise<Record<string, number>> => {
    if (!locationIds || locationIds.length === 0) return {};
    try {
        const now = new Date().toISOString();
        const { data, error } = await supabase
            .from('stories')
            .select('location_id')
            .in('location_id', locationIds)
            .gt('expires_at', now);

        if (error || !data) return {};

        const counts: Record<string, number> = {};
        data.forEach((row) => {
            counts[row.location_id] = (counts[row.location_id] || 0) + 1;
        });
        return counts;
    } catch (e: any) {
        console.error('[Supabase] getStoryCountsByLocations failed:', e?.message || e);
        return {};
    }
};

export const markStoryAsViewed = async (storyId: string, userId: string): Promise<boolean> => {
    if (!userId || userId.startsWith('guest_')) return false;
    try {
        const { data, error } = await supabase.rpc('mark_story_viewed', { p_story_id: storyId });
        if (error) throw error;
        return Boolean(data);
    } catch (e: any) {
        console.error('[Supabase] markStoryAsViewed failed:', e?.message || e);
        return false;
    }
};

export const cleanupExpiredStories = async (): Promise<number> => {
    try {
        const { data, error } = await supabase.rpc('cleanup_expired_stories');
        if (error) return 0;
        return typeof data === 'number' ? data : 0;
    } catch {
        return 0;
    }
};
