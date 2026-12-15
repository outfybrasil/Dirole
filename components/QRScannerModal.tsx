import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { triggerHaptic } from '../services/mockService';

interface QRScannerModalProps {
    isOpen: boolean;
    onClose: () => void;
    onScan: (decodedText: string) => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({ isOpen, onClose, onScan }) => {
    const [scanError, setScanError] = useState<string | null>(null);
    const [isReady, setIsReady] = useState(false);
    const [retryCount, setRetryCount] = useState(0);
    const onScanRef = useRef(onScan);
    onScanRef.current = onScan;

    useEffect(() => {
        if (!isOpen) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen) return;

        let isMounted = true;
        let scannerInstance: Html5Qrcode | null = null;
        let startPromise: Promise<void> | null = null;
        let isScanning = false;

        setScanError(null);
        setIsReady(false);

        const startScanner = async () => {
            await new Promise(r => setTimeout(r, 300));
            if (!isMounted) return;

            try {
                if (!document.getElementById("reader")) {
                    return;
                }

                const scanner = new Html5Qrcode("reader");
                scannerInstance = scanner;
                let hasScanned = false;

                startPromise = scanner.start(
                    { facingMode: "environment" },
                    {
                        fps: 10,
                        qrbox: { width: 250, height: 250 },
                        aspectRatio: 1.0,
                    },
                    (decodedText) => {
                        if (!isMounted || hasScanned) return;
                        hasScanned = true;
                        triggerHaptic();
                        void scanner.stop()
                            .then(() => { try { scanner.clear(); } catch { /* ignore */ } })
                            .catch(() => {})
                            .finally(() => {
                                isScanning = false;
                                if (isMounted) onScanRef.current(decodedText);
                            });
                    },
                    () => {
                        // ignore frame decode errors
                    }
                ).then(() => {
                    isScanning = true;
                    if (isMounted) {
                        setIsReady(true);
                    } else {
                        void scanner.stop().then(() => scanner.clear()).catch(() => {
                            try { scanner.clear(); } catch { /* ignore */ }
                        });
                    }
                });

                await startPromise;
            } catch (err) {
                if (isMounted) {
                    console.warn("Start failed", err);
                    setScanError("Erro ao iniciar câmera. Verifique as permissões do aparelho.");
                }
            }
        };

        void startScanner();

        return () => {
            isMounted = false;
            if (scannerInstance) {
                const instance = scannerInstance;
                if (isScanning) {
                    void instance.stop().then(() => instance.clear()).catch(() => {
                        try { instance.clear(); } catch { /* ignore */ }
                    });
                } else if (!startPromise) {
                    try { instance.clear(); } catch { /* ignore */ }
                }
            }
        };
    }, [isOpen, retryCount]);

    if (!isOpen) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="qr-scanner-title"
            className="fixed inset-0 z-[700] flex items-center justify-center bg-black/90 backdrop-blur-sm animate-fade-in"
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    triggerHaptic();
                    onClose();
                }
            }}
        >
            <div className="relative w-full max-w-md mx-4 bg-[#0f0518] rounded-3xl border border-white/10 shadow-2xl overflow-hidden flex flex-col">

                {/* Header */}
                <div className="p-6 flex justify-between items-center border-b border-white/5 bg-white/5">
                    <h3 id="qr-scanner-title" className="text-white font-black text-lg uppercase tracking-wider italic">Scanner QR</h3>
                    <button
                        type="button"
                        aria-label="Fechar scanner QR"
                        onClick={() => { triggerHaptic(); onClose(); }}
                        className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white active:scale-95 transition-all"
                    >
                        <i className="fas fa-times"></i>
                    </button>
                </div>

                {/* Scanner Area */}
                <div className="p-6 flex-1 flex flex-col items-center justify-center min-h-[380px]">
                    <div className="relative w-full h-[300px] overflow-hidden rounded-2xl border-2 border-dirole-primary/50 shadow-[0_0_30px_rgba(139,92,246,0.2)] bg-black">
                        {/* Dedicated empty container owned exclusively by Html5Qrcode (never render React children inside) */}
                        <div id="reader" className="w-full h-full"></div>
                        {!isReady && !scanError && (
                            <div className="absolute inset-0 flex items-center justify-center text-slate-400 text-sm font-bold pointer-events-none">
                                Iniciando câmera...
                            </div>
                        )}
                    </div>
                    {scanError && (
                        <div className="mt-4 text-center space-y-3">
                            <p className="text-red-400 font-bold text-sm">{scanError}</p>
                            <button
                                type="button"
                                onClick={() => setRetryCount((c) => c + 1)}
                                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-black uppercase tracking-wider transition-all"
                            >
                                Tentar novamente
                            </button>
                        </div>
                    )}
                    <p className="text-slate-400 text-xs font-bold uppercase tracking-widest mt-6 text-center">
                        Aponte a câmera para um código QR
                    </p>
                </div>

            </div>
            <style>{`
                #reader video {
                    object-fit: cover !important;
                    border-radius: 12px;
                    width: 100% !important;
                    height: 100% !important;
                }
            `}</style>
        </div>
    );
};
