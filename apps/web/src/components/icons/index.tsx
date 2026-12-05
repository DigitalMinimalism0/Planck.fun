import type { ReactNode, SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

/**
 * Line icons on a 24 grid, drawn like the brand: straight ends, sharp corners, and on some icons one solid cell,
 * the square that leaves the P of the mark. Decorative: the text next to them says the same.
 */
const icon = (body: ReactNode) => function Icon({ size = 20, ...rest }: IconProps) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true" focusable="false" {...rest}>{body}</svg>;
};
/** One solid cell. */
const Cell = ({ x, y, s = 3 }: { x: number; y: number; s?: number }) => <rect x={x} y={y} width={s} height={s} fill="currentColor" stroke="none" />;

export const IconSearch = icon(<><circle cx="10.5" cy="10.5" r="6.25" /><path d="m15.2 15.2 4.8 4.8" /></>);
export const IconGrid = icon(<path d="M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z" />);
export const IconList = icon(<><path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10" /><Cell x={4} y={5} /><Cell x={4} y={10.5} /><Cell x={4} y={16} /></>);
export const IconCopy = icon(<><path d="M8.5 8.5h11v11h-11z" /><path d="M15.5 8.5v-4h-11v11h4" /></>);
export const IconCheck = icon(<path d="m5.5 12.5 4 4 9-9" strokeWidth={2.2} />);
export const IconCross = icon(<path d="m6.5 6.5 11 11m0-11-11 11" strokeWidth={2.2} />);
export const IconUpload = icon(<><path d="M12 15.5V5.5m-4 4 4-4 4 4" /><path d="M4.5 14.5v5h15v-5" /></>);
export const IconLock = icon(<><path d="M5 10.5h14v9.5H5z" /><path d="M8.25 10.5V7.75a3.75 3.75 0 0 1 7.5 0v2.75" /><Cell x={10.5} y={13.75} /></>);
export const IconBack = icon(<path d="M19 12H5.5m5.5-5.5L5.5 12l5.5 5.5" />);
export const IconPlus = icon(<path d="M12 5.5v13M5.5 12h13" />);
export const IconArrow = icon(<path d="M6 5v7.5h12m-4-4 4 4-4 4" />);
/** Launch: a cell with four smaller cells flying off. */
export const IconSpark = icon(<><Cell x={8.5} y={8.5} s={7} /><Cell x={17.5} y={3.5} s={3} /><Cell x={3.5} y={17.5} s={3} /><Cell x={18.5} y={17.5} s={2} /><Cell x={4} y={4} s={2} /></>);
export const IconDown = icon(<path d="m6.5 9.5 5.5 5.5 5.5-5.5" />);
export const IconCoin = icon(<><circle cx="12" cy="12" r="8.25" /><circle cx="12" cy="12" r="4" /><Cell x={10.5} y={10.5} /></>);
export const IconMenu = icon(<path d="M4.5 8.5h15M4.5 15.5h15" />);

/** The vault key: a key whose bit is a cell. */
export const IconKey = icon(<><circle cx="8" cy="12" r="3.75" /><path d="M11.75 12H20v3.5" /><Cell x={15} y={13.5} /></>);
/** The vault itself: a safe with its dial. */
export const IconVault = icon(<><path d="M4 5h16v14H4z" /><path d="M4 19v1.5M20 19v1.5" /><circle cx="12" cy="12" r="3.5" /><Cell x={10.5} y={10.5} /></>);
export const IconWallet = icon(<><path d="M4 6.5h14v3M4 6.5v12h16v-9H4" /><Cell x={14.5} y={12.5} /></>);
/** Verify: a lens with a tick. */
export const IconVerify = icon(<><circle cx="10.5" cy="10.5" r="6.25" /><path d="m15.2 15.2 4.8 4.8" /><path d="m7.75 10.75 2 2 3.5-3.5" /></>);
/** A signature: a strip of cells under a line. */
export const IconSign = icon(<><path d="M4.5 9.5c2-3 3.5-3 4 0s2 3 4 0 3-3 4.5-1 2 1.5 2.5 1" /><Cell x={4} y={15} s={2.5} /><Cell x={8} y={15} s={2.5} /><Cell x={12} y={15} s={2.5} /><Cell x={17.5} y={15} s={2.5} /></>);
export const IconShield = icon(<><path d="M12 3.5 19 6v6c0 4.25-3 7-7 8.5C8 19 5 16.25 5 12V6z" /><Cell x={10.5} y={10.5} /></>);
export const IconThief = icon(<><circle cx="12" cy="8" r="3.75" /><path d="M5 20c.75-4 3.5-6 7-6s6.25 2 7 6" /><path d="M7.5 7.25h9" strokeWidth={2.6} /></>);
export const IconChain = icon(<><path d="M10 14 14 10" /><path d="M8.5 11 6 13.5a3.5 3.5 0 0 0 5 5l2.5-2.5M15.5 13 18 10.5a3.5 3.5 0 0 0-5-5L10.5 8" /></>);
export const IconOut = icon(<path d="M10 5H5v14h14v-5M13.5 4.5h6v6m0-6L11 13" />);
export const IconFile = icon(<><path d="M6 3.5h8.5l3.5 3.5v13.5H6z" /><path d="M14 3.5V7.5h4" /><Cell x={8.75} y={12} s={2} /><Cell x={11.75} y={12} s={2} /><Cell x={8.75} y={15.5} s={2} /></>);
export const IconFee = icon(<><ellipse cx="12" cy="7" rx="6.5" ry="2.5" /><path d="M5.5 7v5c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V7M5.5 12v5c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5v-5" /></>);
export const IconPlay = icon(<path d="M7.5 5v14l11-7z" />);
/** Watch a coin. Filled when it is on the list. */
export const IconStar = icon(<path d="m12 3.6 2.55 5.5 6 .75-4.4 4.15 1.15 5.95L12 17l-5.3 2.95 1.15-5.95-4.4-4.15 6-.75z" />);
/** Share: three cells and the lines between them. */
export const IconShare = icon(<><path d="m7 11.2 9.5-4.6M7 12.8l9.5 4.6" /><Cell x={3.5} y={10} s={4} /><Cell x={16} y={3.5} s={4} /><Cell x={16} y={16.5} s={4} /></>);
export const IconReset = icon(<path d="M5.5 12a6.5 6.5 0 1 0 2-4.7M5.5 4.5v3.5H9" />);

/** A P built from squares. One square leaves its corner. Same cells as art/make.py. */
export const MARK: [number, number, number][] = [
  ...['####.', '##.##', '##.##', '####.', '##...', '##...'].flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [[x, y, 1] as [number, number, number]] : []))),
  [4.16, -0.16, 0.62], [5.12, -1.02, 0.36],
];
export function LogoMark({ size = 28, ...rest }: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.6 -1.3 7.2 7.6" width={size} height={size} fill="currentColor" shapeRendering="crispEdges" aria-hidden="true" focusable="false" {...rest}>
      {MARK.map(([x, y, k], i) => <rect key={i} x={x} y={y} width={k} height={k} />)}
    </svg>
  );
}
