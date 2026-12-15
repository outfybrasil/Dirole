import React, { useEffect, useState } from 'react';
import { LocationCoupon } from '../types';
import QRCode from 'qrcode';

interface CouponVoucherModalProps {
    coupon: LocationCoupon | null;
    locationName: string;
    onClose: () => void;
}

export const CouponVoucherModal: React.FC<CouponVoucherModalProps> = ({ coupon, locationName, onClose }) => {
    const [qrSrc, setQrSrc] = useState<string>('');

    useEffect(() => {
        if (!coupon) return;
        void QRCode.toDataURL(`dirole-coupon:${coupon.code}:${coupon.locationId}`, { width: 240, margin: 2 })
            .then(setQrSrc)
            .catch(() => setQrSrc(''));
    }, [coupon]);

    if (!coupon) return null;

    const expiresText = new Date(coupon.expiresAt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Cupom Dirole"
            className="fixed inset-0 z-[9998] flex items-center justify-center p-5 bg-black/80 backdrop-blur-sm animate-fade-in"
            onClick={onClose}
        >
            <div
                className="w-full max-w-sm bg-[#140924] border border-emerald-400/30 rounded-3xl p-6 text-center shadow-2xl space-y-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black uppercase tracking-wider">
                    🎟️ Cupom Relâmpago Dirole
                </div>
                <div>
                    <h3 className="text-xl font-black text-white">{coupon.title}</h3>
                    <p className="text-xs text-slate-300 mt-1">{locationName}</p>
                    {coupon.description && <p className="text-xs text-slate-400 mt-1">{coupon.description}</p>}
                </div>

                {qrSrc && (
                    <div className="bg-white p-4 rounded-2xl inline-block shadow-lg">
                        <img src={qrSrc} alt={`QR Code ${coupon.code}`} className="w-48 h-48 mx-auto" />
                    </div>
                )}

                <div className="bg-white/5 border border-white/10 rounded-xl py-2.5 px-4">
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Código para o garçom / portaria</span>
                    <span className="text-lg font-mono font-black text-emerald-300 tracking-widest">{coupon.code}</span>
                </div>

                <p className="text-[11px] text-slate-400">Válido até <strong className="text-white">{expiresText}</strong></p>

                <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-3.5 rounded-2xl bg-white text-black font-black text-xs uppercase tracking-widest active:scale-95 transition-all"
                >
                    Fechar Cupom
                </button>
            </div>
        </div>
    );
};
