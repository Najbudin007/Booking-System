import type { ReactNode } from 'react';
import './Card.css';

type Props = {
  title: string;
  subtitle?: string;
  aside?: ReactNode;
  children: ReactNode;
};

export function Card({ title, subtitle, aside, children }: Props) {
  return (
    <section className="card">
      <header className="card-header">
        <div>
          <h2 className="card-title">{title}</h2>
          {subtitle && <p className="card-subtitle">{subtitle}</p>}
        </div>
        {aside}
      </header>
      <div className="card-body">{children}</div>
    </section>
  );
}
