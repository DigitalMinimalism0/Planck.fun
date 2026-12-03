import type { ReactNode, SVGProps } from 'react'

/**
 * Thin-line icons in the manner of a copperplate: 24 grid, 1.1 stroke, one colour, a little ruled shading.
 * They are decorative by default. Give a `title` when an icon stands alone.
 */
export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & {
  size?: number | string
  title?: string
}

export type Icon = (props: IconProps) => ReactNode

function icon(name: string, body: ReactNode): Icon {
  const Component: Icon = ({ size = 24, title, ...rest }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.1}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {body}
    </svg>
  )
  ;(Component as { displayName?: string }).displayName = `Icon${name}`
  return Component
}

/** Engraved shading: finer than the outline. */
const Shade = ({ d }: { d: string }) => <path d={d} strokeWidth={0.6} />

/** A drop between two levels, and the quantum that leaves. */
export const IconEmit = icon(
  'Emit',
  <>
    <path d="M3 5.5h8M3 18.5h8" />
    <path d="M7 5.5v10.2M5.2 13.6 7 15.9l1.8-2.3" />
    <path d="M10.5 12c.8-2.4 1.7-2.4 2.5 0s1.7 2.4 2.5 0 1.7-2.4 2.5 0H21M19.2 10.4 21 12l-1.8 1.6" />
  </>,
)

/** A cavity with a small opening. */
export const IconHohlraum = icon(
  'Hohlraum',
  <>
    <path d="M18.9 10.6a8.6 8.6 0 1 0 0 2.8" />
    <path d="M16.2 11.1a5.8 5.8 0 1 0 0 1.8" />
    <path d="M16.2 11.1l2.7-.5M16.2 12.9l2.7.5M13 12h9" />
    <Shade d="M5.4 6.2 3.2 8.6M7.7 4.6l-2 2M10.4 3.5 8.6 5.3M13 3.5l-1.6 1.7M4.3 10.2l-1.9 2M4.6 12.6l-2 2M5.2 14.7l-1.6 1.7M6.2 16.4l-1.5 1.5M7.7 17.6l-1.4 1.5M9.7 18.1l-1.8 1.8M12.2 18.1l-2.2 2.3M14.6 17.2l-2 2.2" />
  </>,
)

/** A vernier caliper closed on a small thing. */
export const IconMeasure = icon(
  'Measure',
  <>
    <path d="M2.5 5.5h19v4h-19z" />
    <path d="M2.5 9.5v7l3-2.6V9.5M11 9.5v4.4l-3 2.6v-7M11 12.6h5.5V9.5" />
    <Shade d="M13 5.5v2M14.5 5.5v1.4M16 5.5v2M17.5 5.5v1.4M19 5.5v2M11.5 5.5v1.4M10 5.5v2M8.5 5.5v1.4M7 5.5v2M5.5 5.5v1.4M12.4 12.6v-1.4M13.6 12.6v-1.4M14.8 12.6v-1.4" />
    <circle cx="6.75" cy="12.6" r="1.25" />
  </>,
)

/** A prism and its fan of rays. */
export const IconSpectrum = icon(
  'Spectrum',
  <>
    <path d="M10 5.2 16 16.5H4z" />
    <path d="M1.5 12.6 6.6 11M6.6 11h6.5" />
    <Shade d="M13.1 11l9.4.9M13.1 11l9.4 2.5M13.1 11l9.4 4.1M13.1 11l9.2 5.8M13.1 11l8.8 7.4" />
    <Shade d="M11.6 10.3 9.2 6.8M13.8 14.4l-1.2 2.1M12.6 13.2l-1.9 3.3" />
  </>,
)

/** A bound journal, open. */
export const IconAnnalen = icon(
  'Annalen',
  <>
    <path d="M12 6.4C9.6 4.9 6.4 4.6 2.8 5v13c3.6-.4 6.8-.1 9.2 1.4 2.4-1.5 5.6-1.8 9.2-1.4V5c-3.6-.4-6.8-.1-9.2 1.4zM12 6.4v13" />
    <Shade d="M5 8.2c1.8-.1 3.4.1 4.8.7M5 10.6c1.8-.1 3.4.1 4.8.7M5 13c1.8-.1 3.4.1 4.8.7M5 15.4c1.2-.1 2.2 0 3.2.2M19 8.2c-1.8-.1-3.4.1-4.8.7M19 10.6c-1.8-.1-3.4.1-4.8.7M19 13c-1.8-.1-3.4.1-4.8.7" />
  </>,
)

export const IconKey = icon(
  'Key',
  <>
    <circle cx="7" cy="12" r="4.2" />
    <circle cx="7" cy="12" r="1.7" />
    <path d="M11.2 12h10.3M18.4 12v3.6M21 12v2.6M16 12v2" />
    <Shade d="M4.4 10.8 5.8 9M4 12.6l1.4-1.8M4.6 14.2l1-1.2" />
  </>,
)

/** A sheet of numbered words. */
export const IconPhrase = icon(
  'Phrase',
  <>
    <path d="M5 3h11l3 3v15H5zM16 3v3h3" />
    <path d="M7.6 9.5h.1M7.6 12.5h.1M7.6 15.5h.1M13 9.5h.1M13 12.5h.1M13 15.5h.1" strokeWidth={1.4} />
    <Shade d="M9.2 9.5h2.2M9.2 12.5h1.7M9.2 15.5h2.2M14.6 9.5h1.8M14.6 12.5h2.2M14.6 15.5h1.5M8 18.4h8" />
  </>,
)

/** A wax seal, whole. */
export const IconSeal = icon(
  'Seal',
  <>
    <path d="M12 2.9c1.5-.2 2 1 3.4 1.2s2.5.5 2.9 1.9 1.6 1.9 1.8 3.3-.8 2.1-.6 3.5-.3 2.6-1.6 3.2-1.4 1.8-2.8 2.2-2 1.5-3.4 1.4-2-1.2-3.4-1.5-2.7-.6-3-2-1.4-2-1.4-3.5.7-2 .6-3.4.6-2.6 1.9-3 1.6-1.6 3-1.9S10.6 3 12 2.9z" />
    <circle cx="12" cy="11.3" r="5" />
    <path d="M10.4 14.2 12 8.2M9.2 9.5h5M11.1 11.6c1.3-1.2 2.6-.8 2.3.5l-.5 2.1" />
  </>,
)

/** The same seal, broken. */
export const IconUnseal = icon(
  'Unseal',
  <>
    <path d="M10.6 3c-1.3.3-1.9 1.3-3.2 1.7S5 5.7 4.8 7s-1.5 1.7-1.7 3 .6 2 .6 3.2.7 2.3 1.9 2.7 1.3 1.7 2.6 2 1.6.8 2.4 1.1l1-3.3-1.7-2.6 2-2.7L9.8 7z" />
    <path d="M13.9 3.6c1.2.5 2.6.4 3.5 1.6s2.5 1.2 2.9 2.5-.3 2.2.2 3.4.3 2.5-.8 3.4-.8 2-2.1 2.7-1.5 1.6-2.7 1.8l.6-3.4-1.6-2.5 2.1-2.6-2.2-3.2z" />
    <Shade d="M6.2 8.6 8 6.8M5.8 10.9l2.7-2.7M6.4 12.6l2-2M17 8.4l1.6-1.6M16.9 10.7l2.3-2.3M17 13l1.8-1.8" />
  </>,
)

/** From one vessel on to the next. */
export const IconForward = icon(
  'Forward',
  <>
    <path d="M8.6 8.2a4.4 4.4 0 1 0 0 7.6" />
    <circle cx="18" cy="12" r="4.4" />
    <path d="M4 12h8.2M10.5 10.3l1.7 1.7-1.7 1.7" />
    <Shade d="M19.6 9.2l1.2 1.2M18.6 8.9l2.8 2.8M20 13.9l1.2-1.2" />
  </>,
)

export const IconCopy = icon(
  'Copy',
  <>
    <path d="M8 7.5h11.5v13H8z" />
    <path d="M16 7.5v-4H4.5v13H8" />
    <Shade d="M10.5 11h6.5M10.5 14h6.5M10.5 17h4" />
  </>,
)

export const IconExternal = icon(
  'External',
  <>
    <path d="M10.5 5.5h-6v14h14v-6" />
    <path d="M11 13 20 4M14.2 4H20v5.8" />
  </>,
)

export const IconCheck = icon('Check', <path d="M4.5 12.8c1.7 1 3 2.6 4 5C11 12 14.6 8 19.5 5.2" />)

export const IconCross = icon('Cross', <path d="M6 6.2 18 18M18 6 6 17.8" />)

/** A magnifying glass, with the glass shaded. */
export const IconSearch = icon(
  'Search',
  <>
    <circle cx="10.2" cy="10.2" r="6.2" />
    <path d="M14.8 14.6 20.6 20.4M14 15.4l.6.6M15.6 13.8l.4.6" />
    <Shade d="M6.6 10.6 10.6 6.6M7.3 12 12 7.3" />
  </>,
)

export const IconUpload = icon(
  'Upload',
  <>
    <path d="M12 15.5V4M8.2 7.6 12 3.8l3.8 3.8" />
    <path d="M4 13.5v6.5h16v-6.5" />
    <Shade d="M6.5 17.8h11" />
  </>,
)

/** A purse with a clasp. */
export const IconWallet = icon(
  'Wallet',
  <>
    <path d="M3.5 7.5h15.5v12H3.5z" />
    <path d="M3.5 7.5 15.8 4v3.5M19 11h2v4.5h-5a2.25 2.25 0 0 1 0-4.5h3" />
    <circle cx="16.4" cy="13.25" r=".5" />
    <Shade d="M5.5 10.2h6.5M5.5 17h8.5" />
  </>,
)

export const IconMenu = icon('Menu', <path d="M3.5 7.5h17M3.5 12h17M3.5 16.5h17" />)

/** Closes a panel. Larger than the cross, which marks a failure. */
export const IconClose = icon('Close', <path d="M4.5 4.5 19.5 19.5M19.5 4.5 4.5 19.5" />)

export const IconArrow = icon('Arrow', <path d="M3 12h18M16.2 7.4c1.2 2 2.7 3.6 4.8 4.6-2.1 1-3.6 2.6-4.8 4.6" />)

/** ħ in a cavity: the bar of the letter is the beam that leaves through the aperture. Same drawing as plates/logo-mark.svg. */
export function LogoMark({ size = 32, title, ...rest }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="currentColor"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      <path d="M49.3 17.4A25 25 0 1 0 53.6 27.4" fill="none" stroke="currentColor" strokeWidth={2} />
      <path d="M15.5 21.4H63V23.4H15.5Z" />
      <path d="M24.4 17.16 30.29 15.75 25.19 35.72C27.65 31.5 30.64 29.12 33.55 29.12C36.8 29.12 38.04 31.59 37.16 35.11L35.04 43.29C34.69 44.61 34.96 45.23 35.66 45.23C36.63 45.23 37.68 44.17 38.92 42.15L39.8 42.68C38.12 45.84 36.1 47.34 33.9 47.34C31.61 47.34 30.73 45.76 31.44 43.03L33.55 34.93C34.08 32.82 33.72 31.76 32.49 31.76C30.38 31.76 26.51 35.81 24.84 40.39L23.16 46.9L19.29 46.9L26.24 18.92L24.22 18.39Z" />
    </svg>
  )
}

export const icons = {
  emit: IconEmit,
  hohlraum: IconHohlraum,
  measure: IconMeasure,
  spectrum: IconSpectrum,
  annalen: IconAnnalen,
  key: IconKey,
  phrase: IconPhrase,
  seal: IconSeal,
  unseal: IconUnseal,
  forward: IconForward,
  copy: IconCopy,
  external: IconExternal,
  check: IconCheck,
  cross: IconCross,
  search: IconSearch,
  upload: IconUpload,
  wallet: IconWallet,
  menu: IconMenu,
  close: IconClose,
  arrow: IconArrow,
} satisfies Record<string, Icon>

export type IconName = keyof typeof icons
