/** The mark: one person above two others, the last one found. */
export function Logo() {
  return (
    <span translate="no" className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <path d="M12 8v4M6 17v-5h12v5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="12" cy="5.5" r="2.8" fill="currentColor" />
        <circle cx="6" cy="18.5" r="2.8" fill="currentColor" />
        <circle cx="18" cy="18.5" r="2.8" className="fill-highlight" />
      </svg>
      OrgRAG
    </span>
  );
}
