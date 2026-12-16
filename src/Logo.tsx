export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={"logo" + (compact ? " compact" : "")}>
      <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" />
        <path d="M16 25.2s-7.2-4.4-7.2-9.4c0-2.7 2.1-4.6 4.4-4.6 1.4 0 2.3.7 2.8 1.6.5-.9 1.4-1.6 2.8-1.6 2.3 0 4.4 1.9 4.4 4.6 0 5-7.2 9.4-7.2 9.4z" />
      </svg>
      <b>
        give<span>more</span>
      </b>
    </div>
  );
}
