import React from 'react';
import { Search, X, SlidersHorizontal } from 'lucide-react';

export default function SearchBar({
  value,
  onChange,
  onClear,
  placeholder = 'Search legal topics, sections, or keywords...',
  onFilterToggle,
  hasActiveFilters = false,
  className = '',
  size = 'md',
  autoFocus = false,
  onSubmit,
}) {
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && onSubmit) {
      onSubmit(value);
    }
  };

  const sizeClasses = {
    sm: 'py-1.5 pl-9 pr-8 text-xs',
    md: 'py-2.5 pl-10 pr-9 text-sm',
    lg: 'py-3.5 pl-11 pr-10 text-base',
  };

  const iconSizes = {
    sm: 'w-3.5 h-3.5 left-3',
    md: 'w-4 h-4 left-3.5',
    lg: 'w-5 h-5 left-4',
  };

  return (
    <div className={`relative flex items-center gap-2 ${className}`}>
      <div className="relative flex-1">
        <div className={`absolute top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 ${iconSizes[size]}`}>
          <Search className="w-full h-full" />
        </div>

        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className={`w-full rounded-xl border border-slate-300 bg-white text-slate-900 shadow-2xs transition-all
            focus:border-[#315E91] focus:outline-none focus:ring-2 focus:ring-[#315E91]/20
            placeholder:text-slate-400 ${sizeClasses[size]}`}
        />

        {value && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {onFilterToggle && (
        <button
          type="button"
          onClick={onFilterToggle}
          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
            hasActiveFilters
              ? 'bg-[#14243A] text-white border-[#14243A]'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
          title="Toggle filters"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span className="hidden sm:inline">Filters</span>
          {hasActiveFilters && (
            <span className="w-2 h-2 rounded-full bg-[#C49A52]" />
          )}
        </button>
      )}
    </div>
  );
}
