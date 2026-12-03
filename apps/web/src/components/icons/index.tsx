import type { ReactNode, SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

/** Plain line icons, 24 grid. Decorative: the text next to them says the same. */
const icon = (body: ReactNode) => function Icon({ size = 20, ...rest }: IconProps) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>{body}</svg>;
};

export const IconSearch = icon(<><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>);
export const IconGrid = icon(<path d="M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z" />);
export const IconList = icon(<path d="M4 6h16M4 12h16M4 18h16" />);
export const IconCopy = icon(<><path d="M8.5 8.5h11v11h-11z" /><path d="M15.5 8.5v-4h-11v11h4" /></>);
export const IconCheck = icon(<path d="m5 12.5 4.5 4.5L19 7" strokeWidth={2.6} />);
export const IconCross = icon(<path d="M6 6l12 12M18 6 6 18" strokeWidth={2.6} />);
export const IconUpload = icon(<path d="M12 16V5m-4.5 4L12 4.5 16.5 9M4.5 15v4.5h15V15" />);
export const IconLock = icon(<><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>);
export const IconBack = icon(<path d="M19 12H5m6-6-6 6 6 6" />);
export const IconPlus = icon(<path d="M12 5v14M5 12h14" />);

/** An electron cloud with six lobes, two large and four small. */
export function LogoMark({ size = 32, ...rest }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-100 -116 200 232"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d="M0 -7C-11.899999999999999 -30.1 -34 -49.0 -34 -74.2C-34 -98.35 -19.040000000000003 -112 0 -112C19.040000000000003 -112 34 -98.35 34 -74.2C34 -49.0 11.899999999999999 -30.1 0 -7Z"/>
      <path d="M0 7C-11.899999999999999 30.1 -34 49.0 -34 74.2C-34 98.35 -19.040000000000003 112 0 112C19.040000000000003 112 34 98.35 34 74.2C34 49.0 11.899999999999999 30.1 0 7Z"/>
      <path transform="rotate(62)" d="M0 -10C-8.049999999999999 -29.36 -23 -45.2 -23 -66.32C-23 -86.56 -12.88 -98 0 -98C12.88 -98 23 -86.56 23 -66.32C23 -45.2 8.049999999999999 -29.36 0 -10Z"/>
      <path transform="rotate(118)" d="M0 -10C-8.049999999999999 -29.36 -23 -45.2 -23 -66.32C-23 -86.56 -12.88 -98 0 -98C12.88 -98 23 -86.56 23 -66.32C23 -45.2 8.049999999999999 -29.36 0 -10Z"/>
      <path transform="rotate(242)" d="M0 -10C-8.049999999999999 -29.36 -23 -45.2 -23 -66.32C-23 -86.56 -12.88 -98 0 -98C12.88 -98 23 -86.56 23 -66.32C23 -45.2 8.049999999999999 -29.36 0 -10Z"/>
      <path transform="rotate(-62)" d="M0 -10C-8.049999999999999 -29.36 -23 -45.2 -23 -66.32C-23 -86.56 -12.88 -98 0 -98C12.88 -98 23 -86.56 23 -66.32C23 -45.2 8.049999999999999 -29.36 0 -10Z"/>
    </svg>
  )
}
