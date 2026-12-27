// Logo do mylife (identidade "Arcos"), sempre na cor do texto em volta.

export function Simbolo({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="17" strokeLinecap="round">
      <path d="M17 76V56a16.5 16.5 0 0 1 33 0">
      </path>
      <path d="M50 76V40a16.5 16.5 0 0 1 33 0V76">
      </path>
      </g>
    </svg>
  )
}

export function Logo({ altura = 30 }: { altura?: number }) {
  return (
    <svg viewBox="0 0 334 100" height={altura} width={altura * 3.34} role="img" aria-label="mylife">
      <g fill="none" stroke="currentColor" strokeWidth="17" strokeLinecap="round">
      <path d="M17 76V56a16.5 16.5 0 0 1 33 0">
      </path>
      <path d="M50 76V40a16.5 16.5 0 0 1 33 0V76">
      </path>
      </g>
      <g transform="translate(118 -4.500) scale(.78)">
      <g fill="none" stroke="currentColor" strokeWidth="11">
      <path d="M5.5 100V50M5.5 71a15.5 15.5 0 0 1 31 0V100M36.5 71a15.5 15.5 0 0 1 31 0V100">
      </path>
      <path transform="translate(85 0)" d="M5.5 50V78a16.5 16.5 0 0 0 33 0V50M38.5 78V102a16.5 16.5 0 0 1-16.5 16.5H9">
      </path>
      <path d="M146.5 26V100M170.5 50V100">
      </path>
      <path d="M198.5 100V46.5a14.5 14.5 0 0 1 14.5-14.5H219M186 55.5H218">
      </path>
      <path transform="translate(221 0)" d="M5.5 75H44.5A19.5 19.5 0 1 0 38.8 88.8">
      </path>
      </g>
      <circle cx="170.5" cy="33.5" r="7.5" fill="currentColor">
      </circle>
      </g>
    </svg>
  )
}
