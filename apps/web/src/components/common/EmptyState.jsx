import React from 'react';
import { Search } from 'lucide-react';
import Button from './Button';

export default function EmptyState({
  icon: Icon = Search,
  title = 'No records found',
  description = 'Try adjusting your search criteria, clearing active filters, or exploring suggested topics.',
  actionLabel,
  onAction,
  className = '',
}) {
  return (
    <div className={`p-8 sm:p-12 text-center rounded-2xl bg-white border border-slate-200/80 shadow-2xs ${className}`}>
      <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center mb-4">
        <Icon className="w-6 h-6 stroke-[1.8]" />
      </div>
      <h3 className="text-base font-semibold text-[#14243A] mb-1">{title}</h3>
      <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed mb-6">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button variant="outline" size="sm" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
