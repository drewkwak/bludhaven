/**
 * Pages outside the workspace (/b, /z, /compare, /findings) open with a full load: they are
 * server-rendered, and a client-side route change into them trips the Trusted Types policy
 * (an innerHTML assignment during the swap), leaving "Something broke while drawing this view".
 */
export const pageLoad = (href: string, replace = false) => {
  leaving = true;
  return replace ? location.replace(href) : location.assign(href);
};
let leaving = false;
/** Whether this page is already on its way to another (a full load was asked for). */
export const isLeaving = () => leaving;
