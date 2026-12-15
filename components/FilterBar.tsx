

import React from 'react';
import { Filters } from '../types';
import { MOOD_PRESETS, Mood } from '../constants';
import { OCCASIONS } from '../services/v2Service';

interface FilterBarProps {
  filters: Filters;
  onChange: (f: Filters) => void;
  onSearch: (query: string) => void;
  onClose?: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({ filters, onChange, onSearch, onClose }) => {

  // Determine active mood based on current filters prop
  const activeMoodId = MOOD_PRESETS.find(m => {
    const p = m.filters;
    const typeMatch = p.types.length === filters.types.length && p.types.every(t => filters.types.includes(t));
    return (
      typeMatch &&
      p.minVibe === filters.minVibe &&
      p.lowCost === filters.lowCost &&
      p.minCrowd === filters.minCrowd &&
      p.maxCrowd === filters.maxCrowd
    );
  })?.id || null;

  const handleMoodClick = (mood: Mood) => {
    if (activeMoodId === mood.id) {
      onChange({
        minVibe: false,
        lowCost: false,
        minCrowd: undefined,
        maxCrowd: undefined,
        types: [],
        maxDistance: filters.maxDistance,
        onlyOpen: filters.onlyOpen
      });
    } else {
      onChange({
        ...mood.filters,
        maxDistance: filters.maxDistance,
        onlyOpen: filters.onlyOpen
      });
    }
  };

  const clearFilters = () => {
    onSearch('');
    onChange({
      minVibe: false,
      lowCost: false,
      minCrowd: undefined,
      maxCrowd: undefined,
      types: [],
      maxDistance: 10,
      onlyOpen: false,
      onlyFavorites: false,
      occasion: undefined,
      neighborhood: undefined,
    });
  };

  const hasActiveFilters = activeMoodId !== null || filters.onlyOpen || Boolean(filters.onlyFavorites) || Boolean(filters.occasion) || filters.maxDistance !== 10;

  return (
    <div className="glass-panel z-20 shadow-[0_20px_50px_rgba(0,0,0,0.6)] rounded-b-[2.5rem] relative overflow-hidden border-t-0">
      {/* Decorative Gradient Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-24 bg-dirole-primary/10 blur-[80px] pointer-events-none"></div>

      {/* MOOD SELECTION HEADER */}
      <div className="px-5 pt-5 pb-1 flex items-center justify-between">
        <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-dirole-primary"></span>
          Filtros de Vibe
        </h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar filtros"
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white flex items-center justify-center transition-all"
          >
            <i className="fas fa-times text-xs"></i>
          </button>
        )}
      </div>

      {/* Mood Chips */}
      <div className="py-3 px-5">
        <div className="flex flex-wrap gap-2 items-center">

          {hasActiveFilters && (
            <button
              type="button"
              aria-label="Limpar filtros"
              onClick={clearFilters}
              className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 flex items-center justify-center animate-fade-in flex-shrink-0 transition-all active:scale-90"
            >
              <i className="fas fa-trash-alt text-xs"></i>
            </button>
          )}

          {/* OPEN NOW BUTTON */}
          <button
            type="button"
            aria-pressed={filters.onlyOpen}
            onClick={() => onChange({ ...filters, onlyOpen: !filters.onlyOpen })}
            className={`px-3.5 py-2.5 rounded-2xl text-[10px] font-black uppercase tracking-wider transition-all border flex items-center gap-2 shadow-lg ${filters.onlyOpen
              ? 'bg-green-500 text-white border-green-400 shadow-[0_0_20px_rgba(34,197,94,0.3)] scale-105'
              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
          >
            <div className={`w-2 h-2 rounded-full ${filters.onlyOpen ? 'bg-white animate-pulse' : 'bg-green-500/50'}`}></div>
            <span>Aberto Agora</span>
          </button>

          {/* FAVORITES BUTTON */}
          <button
            type="button"
            aria-pressed={Boolean(filters.onlyFavorites)}
            onClick={() => onChange({ ...filters, onlyFavorites: !filters.onlyFavorites })}
            className={`px-3.5 py-2.5 rounded-2xl text-[11px] font-black uppercase tracking-wider transition-all border flex items-center gap-2 shadow-lg ${filters.onlyFavorites
              ? 'bg-pink-600 text-white border-pink-400 shadow-[0_0_20px_rgba(236,72,153,0.3)] scale-105'
              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
          >
            <i className="fas fa-heart text-xs"></i>
            <span>Favoritos</span>
          </button>

          {MOOD_PRESETS.map(mood => {
            const isActive = activeMoodId === mood.id;
            return (
              <button
                type="button"
                aria-pressed={isActive}
                key={mood.id}
                onClick={() => handleMoodClick(mood)}
                className={`px-3.5 py-2.5 rounded-2xl text-[10px] font-black uppercase tracking-wider transition-all border flex items-center gap-2 shadow-lg transform ${isActive
                  ? `bg-gradient-to-r ${mood.color} text-white border-transparent shadow-[0_0_20px_rgba(139,92,246,0.4)] scale-105 ring-1 ring-white/20`
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
              >
                <span>{mood.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Occasions */}
      <div className="px-5 pb-3 pt-1">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] block mb-2">Ocasião</span>
        <div className="flex flex-wrap gap-2">
          {OCCASIONS.map((occ) => {
            const active = filters.occasion === occ.id;
            return (
              <button
                key={occ.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...filters, occasion: active ? undefined : occ.id })}
                className={`px-3 py-2 rounded-xl text-[11px] font-bold border transition-all ${active
                  ? 'bg-dirole-primary text-white border-dirole-primary'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
              >
                {occ.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Distance Slider */}
      <div className="px-5 pb-6 pt-3 border-t border-white/5">
        <div className="flex justify-between items-center mb-4">
          <label htmlFor="distance-range-slider" className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-dirole-primary"></span>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
              Raio de Exploração
            </span>
          </label>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-black text-white">{filters.maxDistance}</span>
            <span className="text-[10px] font-bold text-slate-400 uppercase">km</span>
          </div>
        </div>
        <div className="relative flex items-center h-6">
          <input
            id="distance-range-slider"
            type="range"
            min="1"
            max="30"
            step="1"
            aria-label="Raio de exploração em quilômetros"
            value={Math.min(30, Math.max(1, filters.maxDistance))}
            onChange={(e) => onChange({ ...filters, maxDistance: Number(e.target.value) })}
            className="w-full premium-slider h-1.5 rounded-full appearance-none cursor-pointer z-10 transition-all"
          />
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="mt-4 w-full py-3 rounded-2xl bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white text-xs font-black uppercase tracking-widest shadow-lg active:scale-95 transition-all"
          >
            Aplicar Filtros
          </button>
        )}
      </div>
    </div>
  );
};