// The wrapper every Analytical Dashboard screen sits in. The module's stylesheets (src/styles/analytics, made by
// scripts/scope-analytics-css.mjs) only apply inside .md-scope, so they cannot change the rest of the app. The wrapper carries
// the module's own data-theme / data-palette / data-font; light or dark follows the app's own choice, palette and font come
// from the module's settings (answered by /analytics/api/me), as the original pages got them from the server.
import { useEffect, useState } from 'react';
import '../../styles/analytics/theme.css';
import '../../styles/analytics/setup-guide.css';
import { analyticsMe } from './analyticsApi';

const DEFAULT_LOOK = { palette: 'amber', font: 'jakarta' };
let knownLook = null;

/** True while the app is in dark mode (the `dark` class on <html>, which follows the toggle in the header). */
function useAppDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

/** The palette and font the module's settings name (kept after the first answer; the amber/jakarta default until then). */
function useLook() {
  const [look, setLook] = useState(knownLook || DEFAULT_LOOK);
  useEffect(() => {
    if (knownLook) return undefined;
    let alive = true;
    Promise.resolve(analyticsMe())
      .then(me => {
        if (!me?.Palette) return;
        knownLook = { palette: me.Palette, font: me.Font || DEFAULT_LOOK.font };
        if (alive) setLook(knownLook);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return look;
}

/** The module's look around its children: the same variables, palette and font as the module's own pages. */
export default function MdScope({ children, className = '' }) {
  const dark = useAppDark();
  const look = useLook();
  return (
    <div className={`md-scope ${className}`} data-theme={dark ? 'dark' : 'light'} data-palette={look.palette} data-font={look.font} data-embed="1">
      {children}
    </div>
  );
}
