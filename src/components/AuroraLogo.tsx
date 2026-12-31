interface AuroraLogoProps {
  size?: number
  className?: string
}

export function AuroraLogo({ size = 44, className = '' }: AuroraLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="Aurora AI Camera logo"
    >
      <rect width="64" height="64" rx="18" fill="#0E172A" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="16.5"
        stroke="#38BDF8"
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="20" stroke="#38BDF8" strokeOpacity="0.32" strokeWidth="1.75" />
      <circle cx="32" cy="32" r="14.5" stroke="#38BDF8" strokeWidth="1.75" />
      <path
        d="M32 17L40 30L32 43L24 30Z"
        stroke="#34D399"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeOpacity="0.9"
      />
      <circle cx="32" cy="32" r="5" fill="#070D1A" stroke="#38BDF8" strokeWidth="1.75" />
      <circle cx="32" cy="32" r="1.9" fill="#34D399" />
      <circle cx="46" cy="18" r="1.8" fill="#38BDF8" />
    </svg>
  )
}
