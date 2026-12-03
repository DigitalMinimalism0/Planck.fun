const REPO = 'https://github.com/PlanckFun/Planck.fun';
/** A commit of REPO. After the quoted sources change, push them, then put the new commit here. */
const COMMIT = '4038853c8dfce4cef1b2c55bc816acfd1639d990';

export const LINKS = {
  x: 'https://x.com/Planckdotfun',
  github: REPO,
  /** Where the quoted code is. */
  source: `${REPO}/tree/${COMMIT}`,
};

export const sourceUrl = (file: string, lines?: [number, number]) => `${REPO}/blob/${COMMIT}/${file}${lines ? `#L${lines[0]}-L${lines[1]}` : ''}`;
