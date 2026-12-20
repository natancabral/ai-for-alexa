export default function AppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#e11145" />
      <path d="M8 15.5 16 9l8 6.500V23H8z" fill="#fff" />
      <circle cx="16" cy="17.5" r="2.8" fill="#e11145" />
    </svg>
  );
}
