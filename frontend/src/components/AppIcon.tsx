export default function AppIcon({ className = "" }: { className?: string }) {
  return (
    <span className={`grid size-10 place-items-center rounded-xl bg-brand text-white ${className}`}>
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" />
      </svg>
    </span>
  );
}
