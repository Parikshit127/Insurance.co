'use client';

import React from 'react';

const CONTROL =
  'w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-500';

function controlClass(error?: string) {
  return `${CONTROL} ${error ? 'border-red-400' : 'border-slate-300'}`;
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  optional,
  className = '',
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-1 ${className}`}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
        {label}
        {optional && <span className="ml-1 font-normal text-slate-400">optional</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs text-red-700">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  error?: string;
  onValue: (value: string) => void;
};

export function TextInput({ error, onValue, ...props }: InputProps) {
  return (
    <input
      {...props}
      aria-invalid={!!error}
      aria-describedby={error && props.id ? `${props.id}-error` : undefined}
      onChange={(e) => onValue(e.target.value)}
      className={controlClass(error)}
    />
  );
}

/** A rupee amount. Text, not type=number: no spinner, no scroll-wheel changes, no float parsing. */
export function MoneyInput({ error, onValue, ...props }: InputProps) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">₹</span>
      <input
        {...props}
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={!!error}
        onChange={(e) => onValue(e.target.value.replace(/[^0-9.]/g, ''))}
        className={`${controlClass(error)} pl-7 font-mono`}
      />
    </div>
  );
}

export function TextArea({
  error,
  onValue,
  ...props
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & { error?: string; onValue: (value: string) => void }) {
  return <textarea rows={3} {...props} aria-invalid={!!error} onChange={(e) => onValue(e.target.value)} className={controlClass(error)} />;
}

export function Select({
  error,
  onValue,
  children,
  ...props
}: Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> & { error?: string; onValue: (value: string) => void }) {
  return (
    <select {...props} aria-invalid={!!error} onChange={(e) => onValue(e.target.value)} className={controlClass(error)}>
      {children}
    </select>
  );
}

export function Checkbox({
  id,
  label,
  checked,
  onChange,
  error,
}: {
  id: string;
  label: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
        <span>{label}</span>
      </label>
      {error && <p className="mt-1 ml-6 text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function FormSection({ number, title, description, children }: { number?: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-100 px-5 py-3">
        <h3 className="text-sm font-semibold text-slate-900">
          {number && <span className="mr-2 font-mono text-blue-600">{number}</span>}
          {title}
        </h3>
        {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

/** Turns a Zod issue list into `{ 'path.to.field': 'message' }`, first message per field. */
export function issuesByPath(issues: { path: (string | number)[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.join('.');
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
