import './Spinner.css';

type Props = {
  label?: string;
};

export function Spinner({ label }: Props) {
  return (
    <span className="spinner" role={label ? 'status' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
  );
}
