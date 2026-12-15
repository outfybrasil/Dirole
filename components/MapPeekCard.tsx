import React from 'react';
import { Location } from '../types';
import { Thermometer } from './Thermometer';
import { PRICE_RANGE_LABELS, QUEUE_LABELS, ENTRY_LABELS } from '../services/v2Service';
import { DEFAULT_LOCATION_IMAGES } from '../constants';

interface MapPeekCardProps {
    location: Location;
    hasCoupon?: boolean;
    onClose: () => void;
    onOpenDetails: (loc: Location) => void;
    onCheckIn: (loc: Location) => void;
}

export const MapPeekCard: React.FC<MapPeekCardProps> = ({
    location,
    hasCoupon = false,
    onClose,
    onOpenDetails,
    onCheckIn,
}) => {
    const isFeatured = Boolean(location.featuredUntil && new Date(location.featuredUntil).getTime() > Date.now());
    const priceTier = Math.round(location.stats.avgPrice || 0);
    const queueTier = Math.round(location.stats.avgQueue || 0);
    const entryTier = Math.round(location.stats.avgEntry || 0);

    return (
        <div
            role="region"
            aria-label={`Resumo de ${location.name}`}
            className="fixed bottom-[calc(5.2rem+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:max-w-md z-[95] animate-slide-up"
        >
            <div className={`bg-[#140924]/95 backdrop-blur-xl rounded-3xl p-3.5 shadow-[0_16px_50px_rgba(0,0,0,0.75)] border ${isFeatured ? 'border-yellow-400/50' : 'border-white/15'}`}>
                <div className="flex gap-3 items-start">
                    <button
                        type="button"
                        onClick={() => onOpenDetails(location)}
                        className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-800 shrink-0 relative border border-white/10"
                    >
                        <img
                            src={location.imageUrl || DEFAULT_LOCATION_IMAGES[location.type]}
                            alt={location.name}
                            className="w-full h-full object-cover"
                        />
                        {isFeatured && (
                            <span className="absolute top-1 left-1 bg-yellow-400 text-black text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase">
                                ⭐ Destaque
                            </span>
                        )}
                    </button>

                    <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                            <button
                                type="button"
                                onClick={() => onOpenDetails(location)}
                                className="text-left min-w-0 flex-1"
                            >
                                <h3 className="text-base font-black text-white leading-tight truncate flex items-center gap-1.5">
                                    <span className="truncate">{location.name}</span>
                                    {location.isOfficial && <i className="fas fa-check-circle text-dirole-primary text-xs shrink-0"></i>}
                                </h3>
                                <p className="text-xs text-slate-300 truncate mt-0.5">
                                    {location.type}
                                    {typeof location.distance === 'number' && Number.isFinite(location.distance)
                                        ? ` • ${(location.distance / 1000).toFixed(1)} km`
                                        : ''}
                                    {priceTier > 0 && PRICE_RANGE_LABELS[priceTier] ? ` • ${PRICE_RANGE_LABELS[priceTier]}` : ''}
                                </p>
                            </button>
                            <button
                                type="button"
                                aria-label="Fechar resumo"
                                onClick={onClose}
                                className="w-7 h-7 rounded-full bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
                            >
                                <i className="fas fa-times text-xs"></i>
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            <Thermometer stats={location.stats} compact />
                            {hasCoupon && (
                                <span className="text-[10px] font-black px-2 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    🎟️ Cupom
                                </span>
                            )}
                            {queueTier > 0 && QUEUE_LABELS[queueTier] && (
                                <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-white/5 text-slate-200 border border-white/10">
                                    {QUEUE_LABELS[queueTier]}
                                </span>
                            )}
                            {entryTier > 0 && ENTRY_LABELS[entryTier] && (
                                <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-white/5 text-slate-200 border border-white/10">
                                    {ENTRY_LABELS[entryTier]}
                                </span>
                            )}
                            {location.stats.topMusic && (
                                <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-purple-500/20 text-purple-200 border border-purple-400/20">
                                    🎵 {location.stats.topMusic}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-3">
                    <button
                        type="button"
                        onClick={() => onOpenDetails(location)}
                        className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-black uppercase tracking-wider transition-all active:scale-95"
                    >
                        Ver Tudo
                    </button>
                    <button
                        type="button"
                        onClick={() => onCheckIn(location)}
                        className="py-2.5 rounded-xl bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white text-xs font-black uppercase tracking-wider shadow-lg transition-all active:scale-95"
                    >
                        ⚡ Check-in
                    </button>
                </div>
            </div>
        </div>
    );
};
