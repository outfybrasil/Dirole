import React, { useEffect, useState, useCallback } from 'react';
import { getRecentActivity, supabase } from '../services/mockService';
import UserAvatar from './UserAvatar';

interface LiveActivityItem {
    id: string;
    text: string;
    avatar: string;
    type: 'review' | 'checkin' | 'join';
    createdAt: Date;
    locationName?: string;
}

const formatTimeAgo = (date: Date) => {
    const diffMin = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
    if (diffMin < 1) return 'agora';
    if (diffMin < 60) return `há ${diffMin}min`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `há ${diffHours}h`;
    return `há ${Math.floor(diffHours / 24)}d`;
};

export const ActivityFeed: React.FC = () => {
    const [items, setItems] = useState<LiveActivityItem[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [hasError, setHasError] = useState(false);

    const loadActivity = useCallback(async (silent = false) => {
        if (!silent) setIsLoading(true);
        setHasError(false);
        try {
            const data = await getRecentActivity(20);
            setItems(data);
        } catch {
            if (!silent) setHasError(true);
        } finally {
            if (!silent) setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadActivity();

        // Live realtime subscription on new reviews
        const channel = supabase
            .channel('dirole-live-activity')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'reviews' },
                () => {
                    void loadActivity(true);
                }
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [loadActivity]);

    if (isLoading) {
        return (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <i className="fas fa-circle-notch fa-spin text-2xl text-dirole-primary mb-3"></i>
                <p className="text-xs font-bold uppercase tracking-widest">Carregando pulso da cidade...</p>
            </div>
        );
    }

    if (hasError) {
        return (
            <div className="flex flex-col items-center justify-center py-20 px-8 text-center">
                <p className="text-sm font-bold text-slate-300 mb-3">Não foi possível carregar o feed ao vivo.</p>
                <button
                    type="button"
                    onClick={() => { void loadActivity(); }}
                    className="px-5 py-2.5 rounded-xl bg-dirole-primary text-white text-xs font-black uppercase tracking-wider"
                >
                    Tentar novamente
                </button>
            </div>
        );
    }

    if (items.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-20 px-8 text-center animate-fade-in">
                <div className="w-20 h-20 bg-gradient-to-br from-dirole-primary/20 to-dirole-secondary/20 rounded-[2rem] flex items-center justify-center text-3xl mb-6">
                    ⚡
                </div>
                <h3 className="text-xl font-black text-white mb-2 tracking-tight uppercase italic">Pulso da Cidade</h3>
                <p className="text-slate-400 text-xs max-w-[260px] leading-relaxed">
                    Nenhum check-in recente ainda. Seja o primeiro a avaliar um rolê no mapa!
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-3 px-4 py-4 pb-28 animate-fade-in">
            {items.map((item) => (
                <div
                    key={item.id}
                    className="bg-white/[0.04] border border-white/10 rounded-2xl p-4 flex items-start gap-3"
                >
                    <UserAvatar avatar={item.avatar} size="sm" className="shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                        <p className="text-sm text-white leading-snug break-words">{item.text}</p>
                        <div className="flex items-center gap-2 mt-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-dirole-primary">
                                {item.type === 'review' ? 'Avaliação' : 'Check-in'}
                            </span>
                            <span className="text-[10px] text-slate-500">•</span>
                            <span className="text-[10px] text-slate-400">{formatTimeAgo(item.createdAt)}</span>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
};
