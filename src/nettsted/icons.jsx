// Ikonene på de offentlige sidene. Alle er aria-hidden: teksten ved siden av bærer meningen.

export const Check = () => (
  <svg width="18" height="18" viewBox="0 0 19 19" fill="none" aria-hidden="true">
    <circle cx="9.5" cy="9.5" r="8.4" stroke="currentColor" strokeWidth="1.5" />
    <path d="m5.6 9.8 2.7 2.7 5.1-5.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

// Ett ikon der bare formen skifter: to ikoner ville byttet ut et element rett etter hydreringen
export const PauseEllerSpill = ({ gaar }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
    <path d={gaar ? 'M2 1h2.5v10H2zM7.5 1H10v10H7.5z' : 'M2.5 1v10l8-5z'} />
  </svg>
)
