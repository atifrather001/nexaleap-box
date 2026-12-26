import logoUrl from '../assets/logo.svg';

export function Logo({
  size = 40,
  decorative = false,
  className = ''
}: {
  size?: number;
  decorative?: boolean;
  className?: string;
}): React.JSX.Element {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      className={`logo-img ${className}`}
      alt={decorative ? '' : 'NexaLeap Box'}
      aria-hidden={decorative || undefined}
      draggable={false}
    />
  );
}
