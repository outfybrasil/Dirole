import { useEffect, useRef } from 'react';
import { supabase } from '../services/supabaseClient';
import { getUserProfile } from '../services/mockService';
import { User } from '../types';

interface UseSupabaseRealtimeProps {
    currentUser: User | null;
    setCurrentUser: (user: User | null) => void;
    playNotificationSound: () => void;
    triggerHaptic: () => void;
    addToast: (toast: any) => void;
    sendLocalNotification: (title: string, message: string) => void;
    setIsNotificationsModalOpen: (val: boolean) => void;
    fetchNotificationCount: (userId: string) => Promise<void>;
}

export const useSupabaseRealtime = ({
    currentUser,
    setCurrentUser,
    playNotificationSound,
    triggerHaptic,
    addToast,
    sendLocalNotification,
    setIsNotificationsModalOpen,
    fetchNotificationCount,
}: UseSupabaseRealtimeProps) => {
    const callbacksRef = useRef({
        setCurrentUser,
        playNotificationSound,
        triggerHaptic,
        addToast,
        sendLocalNotification,
        setIsNotificationsModalOpen,
        fetchNotificationCount,
    });
    callbacksRef.current = {
        setCurrentUser,
        playNotificationSound,
        triggerHaptic,
        addToast,
        sendLocalNotification,
        setIsNotificationsModalOpen,
        fetchNotificationCount,
    };

    const userId = currentUser?.id;

    useEffect(() => {
        if (!userId || userId.startsWith('guest_')) {
            return;
        }

        callbacksRef.current.fetchNotificationCount(userId);

        const channel = supabase
            .channel(`dirole-user-${userId}`)
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'friendships',
                    filter: `receiver_id=eq.${userId}`,
                },
                (payload) => {
                    const cb = callbacksRef.current;
                    const row: any = payload.new;
                    if (row?.status === 'pending') {
                        cb.playNotificationSound();
                        cb.triggerHaptic();
                        cb.addToast({
                            title: 'Novo Convite! 📩',
                            message: 'Alguém quer ser seu amigo no Dirole.',
                            type: 'friend_request',
                            actionLabel: 'Ver',
                            action: () => cb.setIsNotificationsModalOpen(true),
                        });
                        cb.sendLocalNotification('🔔 Novo Convite!', 'Você recebeu um novo pedido de amizade!');
                        cb.fetchNotificationCount(userId);
                    }
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'friendships',
                    filter: `requester_id=eq.${userId}`,
                },
                (payload) => {
                    const cb = callbacksRef.current;
                    const row: any = payload.new;
                    if (row?.status === 'accepted') {
                        cb.playNotificationSound();
                        cb.triggerHaptic();
                        cb.addToast({
                            title: 'Convite Aceito! 🤝',
                            message: 'Vocês agora são amigos! Bora dominar o mapa.',
                            type: 'success',
                        });
                        cb.sendLocalNotification('🤝 Amizade Confirmada!', 'Seu convite de amizade foi aceito!');
                        const updated = getUserProfile();
                        if (updated) cb.setCurrentUser(updated);
                    }
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'invites',
                    filter: `to_user_id=eq.${userId}`,
                },
                (payload) => {
                    const cb = callbacksRef.current;
                    const row: any = payload.new;
                    cb.playNotificationSound();
                    cb.triggerHaptic();
                    cb.addToast({
                        title: 'Chamado pro Rolê! 🍻',
                        message: `Convite para ${row?.location_name || 'um local'}.`,
                        type: 'invite',
                        actionLabel: 'Ver',
                        action: () => cb.setIsNotificationsModalOpen(true),
                    });
                    cb.sendLocalNotification('🍻 Chamado pro Rolê!', 'Você foi convidado para sair!');
                    cb.fetchNotificationCount(userId);
                }
            )
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'invites',
                    filter: `from_user_id=eq.${userId}`,
                },
                (payload) => {
                    const cb = callbacksRef.current;
                    const row: any = payload.new;
                    if (row?.status === 'accepted') {
                        cb.playNotificationSound();
                        cb.triggerHaptic();
                        cb.addToast({
                            title: 'Confirmado! 🚀',
                            message: 'Seu convite para o rolê foi aceito.',
                            type: 'success',
                        });
                        cb.sendLocalNotification('🚀 Confirmado!', 'Seu convite para o rolê foi aceito.');
                    }
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [userId]);
};
