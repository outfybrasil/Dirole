// Modo leve: em aparelhos fracos desliga só os efeitos visuais mais caros
// (desfoque de fundo, brilhos desfocados e animações em loop). Layout, cores,
// fotos e funcionalidades continuam iguais. Aparelhos bons não são afetados.

export type PerfMode = 'auto' | 'lite' | 'full';

const STORAGE_KEY = 'dirole_perf_mode';

export const getPerfModePreference = (): PerfMode => {
    try {
        const v = localStorage.getItem(STORAGE_KEY);
        return v === 'lite' || v === 'full' ? v : 'auto';
    } catch {
        return 'auto';
    }
};

export const isLowEndDevice = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const nav = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
    };
    const memory = nav.deviceMemory; // GB (Chrome/Android WebView)
    const cores = nav.hardwareConcurrency;
    const androidMatch = /Android (\d+)/i.exec(nav.userAgent);
    const androidVersion = androidMatch ? Number(androidMatch[1]) : null;

    if (memory !== undefined && memory <= 3) return true;
    if (cores !== undefined && cores <= 4) return true;
    if (androidVersion !== null && androidVersion < 10) return true;
    if (nav.connection?.saveData) return true;
    return false;
};

export const isLiteMode = (): boolean => {
    const pref = getPerfModePreference();
    if (pref === 'lite') return true;
    if (pref === 'full') return false;
    return isLowEndDevice();
};

export const applyPerfMode = () => {
    document.documentElement.classList.toggle('lite', isLiteMode());
};

export const setPerfModePreference = (mode: PerfMode) => {
    try {
        if (mode === 'auto') localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, mode);
    } catch {
        /* ignore */
    }
    applyPerfMode();
};
