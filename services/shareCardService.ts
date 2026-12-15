import QRCode from 'qrcode';
import { Location } from '../types';
import { PRICE_RANGE_LABELS, QUEUE_LABELS, ENTRY_LABELS } from './v2Service';

/**
 * Generates a vertical Instagram-Stories-ready PNG card (720x1280) for a location.
 */
export const shareLocationStoryCard = async (location: Location): Promise<boolean> => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 720, 1280);
    bg.addColorStop(0, '#1a0633');
    bg.addColorStop(0.5, '#0f0518');
    bg.addColorStop(1, '#26083b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 1280);

    // Neon glow circles
    const glow1 = ctx.createRadialGradient(180, 260, 10, 180, 260, 260);
    glow1.addColorStop(0, 'rgba(139, 92, 246, 0.35)');
    glow1.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, 720, 600);

    const glow2 = ctx.createRadialGradient(540, 960, 10, 540, 960, 280);
    glow2.addColorStop(0, 'rgba(236, 72, 153, 0.3)');
    glow2.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 600, 720, 680);

    // Header brand
    ctx.fillStyle = '#a855f7';
    ctx.font = '900 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DIROLE • TERMÔMETRO AO VIVO', 360, 130);

    // Card box
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(60, 210, 600, 760, 44);
    ctx.fill();
    ctx.stroke();

    // Location name
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px sans-serif';
    const shortName = location.name.length > 22 ? `${location.name.slice(0, 21)}…` : location.name;
    ctx.fillText(shortName, 360, 340);

    // Type & address
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 24px sans-serif';
    const shortAddr = (location.address || '').split(',')[0].slice(0, 34);
    ctx.fillText(`${location.type} • ${shortAddr}`, 360, 395);

    // Big thermometer emoji + status
    const vibe = location.stats.avgVibe || 0;
    const crowd = location.stats.avgCrowd || 0;
    const statusEmoji = vibe > 2.3 ? '🔥' : vibe > 1.6 ? '✨' : '🧊';
    const statusText = vibe > 2.3 ? 'BOMBANDO AGORA!' : vibe > 1.6 ? 'VIBE BOA' : 'TRANQUILO';

    ctx.font = '120px sans-serif';
    ctx.fillText(statusEmoji, 360, 560);

    ctx.fillStyle = '#f472b6';
    ctx.font = '900 38px sans-serif';
    ctx.fillText(statusText, 360, 640);

    // Metrics pills
    const crowdLabel = crowd > 2.3 ? 'Lotado' : crowd > 1.6 ? 'Movimentado' : crowd > 0 ? 'Tranquilo' : 'Sem dados';
    const priceLabel = PRICE_RANGE_LABELS[Math.round(location.stats.avgPrice || 0)] || 'Preço N/A';
    const queueLabel = QUEUE_LABELS[Math.round(location.stats.avgQueue || 0)];
    const entryLabel = ENTRY_LABELS[Math.round(location.stats.avgEntry || 0)];

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 26px sans-serif';
    ctx.fillText(`👥 ${crowdLabel}   •   💰 ${priceLabel}`, 360, 730);
    if (queueLabel || entryLabel) {
        ctx.fillStyle = '#c4b5fd';
        ctx.font = '700 24px sans-serif';
        ctx.fillText([queueLabel, entryLabel].filter(Boolean).join('   •   '), 360, 785);
    }
    if (location.stats.topMusic) {
        ctx.fillStyle = '#f9a8d4';
        ctx.font = '700 24px sans-serif';
        ctx.fillText(`🎵 Tocando agora: ${location.stats.topMusic}`, 360, 840);
    }

    // Footer CTA
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px sans-serif';
    ctx.fillText('Veja ao vivo em dirole.app.br', 360, 1080);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 20px sans-serif';
    ctx.fillText('Baixe grátis na Google Play', 360, 1125);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;

    const file = new File([blob], `dirole-${location.name.toLowerCase().replace(/\s+/g, '-')}.png`, { type: 'image/png' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
            title: `${location.name} no Dirole`,
            text: `Olha como está ${location.name} agora no Dirole!`,
            files: [file],
        });
        return true;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
};

/**
 * Generates a printable Table QR Poster PNG for Business Owners to place on tables/counters.
 */
export const downloadTableQrPoster = async (location: Location): Promise<boolean> => {
    const shareUrl = `https://dirole.app.br/?loc=${location.id}`;
    const qrDataUrl = await QRCode.toDataURL(shareUrl, { width: 420, margin: 2 });

    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 1120;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.fillStyle = '#0f0518';
    ctx.fillRect(0, 0, 800, 1120);

    // Border frame
    ctx.strokeStyle = '#8b5cf6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(36, 36, 728, 1048, 36);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DIROLE', 400, 120);

    ctx.fillStyle = '#c084fc';
    ctx.font = '700 22px sans-serif';
    ctx.fillText('AVALIE A VIBE AGORA E GANHE BENEFÍCIOS!', 400, 165);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 34px sans-serif';
    ctx.fillText(location.name.slice(0, 28), 400, 240);

    const qrImg = new Image();
    await new Promise<void>((resolve, reject) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => reject(new Error('QR load failed'));
        qrImg.src = qrDataUrl;
    });

    // White QR container
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(175, 290, 450, 450, 28);
    ctx.fill();
    ctx.drawImage(qrImg, 190, 305, 420, 420);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 24px sans-serif';
    ctx.fillText('Aponte a câmera do celular para fazer check-in,', 400, 820);
    ctx.fillText('ver cupons ativos e postar stories ao vivo!', 400, 855);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 20px sans-serif';
    ctx.fillText('dirole.app.br • O Termômetro do Rolê', 400, 1015);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `plaquinha-dirole-${location.name.toLowerCase().replace(/\s+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
};
