import type { ReactNode } from 'react';
import './Alert.css';

type Props = {
  tone: 'success' | 'error';
  title?: string;
  children: ReactNode;
};

export function Alert({ tone, title, children }: Props) {
  // Errors interrupt a screen reader straight away; other messages wait for a pause.
  return (
    <div className={`alert alert-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <p className="alert-title">{title}</p>}
      <div>{children}</div>
    </div>
  );
}
