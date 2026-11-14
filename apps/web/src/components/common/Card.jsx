import React from 'react';

export default function Card({
  children,
  className = '',
  onClick,
  hover = false,
  bordered = true,
  ...props
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-xl ${bordered ? 'border border-slate-200/90' : ''} shadow-xs ${
        hover ? 'hover:shadow-md hover:border-slate-300 transition-all duration-200 cursor-pointer' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '', action }) {
  return (
    <div className={`px-5 py-4 border-b border-slate-100 flex items-center justify-between ${className}`}>
      <div>{children}</div>
      {action && <div>{action}</div>}
    </div>
  );
}

export function CardTitle({ children, className = '', subtitle }) {
  return (
    <div>
      <h3 className={`text-base font-semibold text-[#14243A] ${className}`}>{children}</h3>
      {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
    </div>
  );
}

export function CardBody({ children, className = '' }) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}

export function CardFooter({ children, className = '' }) {
  return (
    <div className={`px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 rounded-b-xl flex items-center justify-between ${className}`}>
      {children}
    </div>
  );
}
