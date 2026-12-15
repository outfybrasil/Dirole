
import React, { useEffect } from 'react';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="privacy-policy-title" className="fixed inset-0 z-[701] flex items-end sm:items-center justify-center pointer-events-none">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] pointer-events-auto transition-opacity" onClick={onClose}></div>
      <div className="bg-[#0f0518] w-full max-w-2xl rounded-t-[2.5rem] sm:rounded-[2rem] border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.8)] pointer-events-auto animate-slide-up flex flex-col max-h-[90dvh] sm:max-h-[85dvh] overflow-hidden relative isolate">

        {/* Grabber Handle */}
        <div className="absolute top-3 left-1/2 -translate-x-1/2 w-12 h-1 bg-white/20 rounded-full z-50"></div>

        {/* HEADER */}
        <div className="p-8 pt-10 pb-6 relative z-10 flex justify-between items-start bg-white/[0.02]">
          <div>
            <h2 id="privacy-policy-title" className="text-2xl font-black text-white leading-tight tracking-tight uppercase italic flex items-center gap-3">
              <i className="fas fa-shield-alt text-dirole-primary"></i>
              Privacidade
            </h2>
            <div className="flex items-center gap-2 mt-1">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                ÚLTIMA ATUALIZAÇÃO: DEZEMBRO DE 2026
              </p>
            </div>
          </div>
          <button type="button" aria-label="Fechar política de privacidade" onClick={onClose} className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400 hover:text-white transition-all active:scale-90">
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-8 space-y-8 relative z-10 custom-scrollbar scroll-smooth">
          <section>
            <p className="text-sm text-slate-300 font-medium leading-relaxed">
              Bem-vindo ao <strong className="text-white">Dirole</strong>. Nós respeitamos sua privacidade e estamos comprometidos em proteger seus dados pessoais. Esta política descreve como coletamos, usamos e compartilhamos suas informações.
            </p>
          </section>

          <section className="space-y-4">
            <h3 className="text-xs font-black text-dirole-primary uppercase tracking-[0.2em]">1. Informações que Coletamos</h3>
            <div className="space-y-3">
              {[
                { label: 'Geolocalização (GPS)', text: 'Coletamos sua localização precisa apenas quando o aplicativo está em uso para exibir locais próximos e permitir check-ins.' },
                { label: 'Câmera e Fotos', text: 'Acesso necessário para escanear QR Codes (Dirole ID) ou enviar fotos para a galeria dos locais.' },
                { label: 'Dados de Cadastro', text: 'Nome, e-mail, idade e foto de perfil para criar sua identidade única na comunidade.' },
                { label: 'Conteúdo Gerado', text: 'Avaliações, comentários e denúncias enviadas são armazenados para funcionamento da rede.' }
              ].map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 shadow-inner">
                  <p className="text-xs font-black text-white uppercase tracking-wider mb-1.5">{item.label}</p>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <h3 className="text-xs font-black text-dirole-primary uppercase tracking-[0.2em]">2. Base Legal, Uso e Armazenamento</h3>
            <div className="p-5 rounded-[1.5rem] bg-indigo-500/[0.04] border border-indigo-500/15 space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                Tratamos seus dados com base na execução do serviço (Art. 7º, V da LGPD) e no seu consentimento livre (Art. 7º, I) para GPS, câmera e stories. O Dirole é destinado a maiores de 18 anos.
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                Seus dados são armazenados com criptografia em trânsito (TLS/HTTPS) em infraestrutura <strong className="text-white">SUPABASE</strong> (PostgreSQL com Row Level Security). Stories expiram e são removidos após 6 horas.
              </p>
            </div>
          </section>

          <section className="space-y-4">
            <h3 className="text-xs font-black text-dirole-primary uppercase tracking-[0.2em]">3. Seus Direitos (LGPD - LEI 13.709/18)</h3>
            <div className="grid grid-cols-1 gap-3">
              {[
                { label: 'Acesso e Correção', text: 'Você pode solicitar uma cópia dos seus dados ou corrigir informações incompletas.' },
                { label: 'Eliminação e Bloqueio', text: 'Direito de excluir seus dados ou suspender o tratamento em casos específicos.' },
                { label: 'Portabilidade', text: 'Solicitar a transferência dos dados em formato JSON diretamente em Meus Dados.' },
                { label: 'Revogação de Consentimento', text: 'Você pode alterar ou retirar sua autorização de uso de dados a qualquer momento em Meus Dados.' }
              ].map((item, idx) => (
                <div key={idx} className="p-4 rounded-2xl bg-indigo-500/[0.04] border border-indigo-500/15">
                  <p className="text-xs font-black text-white uppercase tracking-wider mb-1">{item.label}</p>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>
            <div className="p-5 rounded-[1.5rem] bg-red-500/5 border border-red-500/15 space-y-3 mt-4">
              <div className="flex items-center gap-3 text-red-400">
                <i className="fas fa-trash-alt"></i>
                <p className="text-xs font-black uppercase tracking-widest">Exclusão Permanente</p>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                A exclusão da conta em <span className="text-white font-bold">PERFIL &gt; AJUSTES &gt; EXCLUIR MINHA CONTA PERMANENTEMENTE</span> elimina imediatamente seu perfil, amizades, convites e dados associados dos nossos servidores (conforme Art. 18 da LGPD).
              </p>
            </div>
          </section>

          <section className="space-y-4">
            <h3 className="text-xs font-black text-dirole-primary uppercase tracking-[0.2em]">4. Controlador e Encarregado (DPO)</h3>
            <div className="p-6 rounded-[1.5rem] bg-white/[0.03] border border-white/5 flex flex-col items-center justify-center text-center">
              <p className="text-xs font-bold text-slate-300 uppercase tracking-widest mb-2">CONTROLADOR: OUTFY BRASIL — DIROLE</p>
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-4">CANAL DO ENCARREGADO DE DADOS (DPO) E SUPORTE:</p>
              <a href="mailto:outfybrasil@gmail.com" className="px-6 py-3 rounded-xl bg-white/5 text-dirole-primary font-black text-xs uppercase tracking-widest hover:bg-white/10 transition-all border border-white/10">
                outfybrasil@gmail.com
              </a>
            </div>
          </section>
        </div>

        <div className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] border-t border-white/5 bg-white/[0.02] relative z-20">
          <button
            type="button"
            onClick={onClose}
            className="w-full bg-white text-black font-black py-5 rounded-[1.5rem] shadow-2xl active:scale-95 transition-all text-xs uppercase tracking-[0.2em] hover:bg-slate-200"
          >
            LI E CONCORDO
          </button>
        </div>
      </div>
    </div>
  );
};
