import type { ComponentProps } from 'react';
import { Spinner } from './Spinner';
import './Button.css';

type Props = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary';
  size?: 'md' | 'lg';
  fullWidth?: boolean;
  loading?: boolean;
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  className,
  children,
  ...rest
}: Props) {
  const classes = ['button', `button-${variant}`, `button-${size}`, fullWidth && 'button-full', className]
    .filter(Boolean)
    .join(' ');

  return (
    // A loading button is disabled too, so a second click can't send a second request.
    <button className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}
