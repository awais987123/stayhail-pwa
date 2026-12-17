import { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: string };

export function Input({ label, className = '', id, ...rest }: InputProps) {
  return (
    <div>
      {label ? (
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
          {label}
        </label>
      ) : null}
      <input
        id={id}
        className={`w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-secondary-text focus:border-primary focus:outline-none ${className}`}
        {...rest}
      />
    </div>
  );
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string };

export function Textarea({ label, className = '', id, ...rest }: TextareaProps) {
  return (
    <div>
      {label ? (
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
          {label}
        </label>
      ) : null}
      <textarea
        id={id}
        className={`w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-secondary-text focus:border-primary focus:outline-none ${className}`}
        {...rest}
      />
    </div>
  );
}
