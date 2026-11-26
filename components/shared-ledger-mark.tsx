type SharedLedgerMarkProps = {
  size?: number
}

export function SharedLedgerMark({ size = 22 }: SharedLedgerMarkProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M7 22.5 24 9l17 13.5" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11 21v18h26V21" stroke="currentColor" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 25h14v14H17z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M20.5 29h7M20.5 33h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24" cy="19.5" r="2.2" fill="#C9974B" />
    </svg>
  )
}
