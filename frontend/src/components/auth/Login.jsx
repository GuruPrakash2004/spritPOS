// Sign-in page (legacy frmLogin). Posts to POST /auth/login and hands the returned user
// (role, modules, JWT) and the chosen financial year to App.jsx via onLogin.
// Has its own light/dark toggle and shows the company name from useCompanyProfile().
// On a new install (GET /setup/status: needs_setup) it shows the one-time Database setup instead of the form;
// when the database is set up but can't be reached it says so, with Retry.

import { useState, useEffect, } from 'react';
import { AlertCircle, Database, Eye, EyeOff, Loader2, LogIn, Moon, Sun, Wine } from 'lucide-react';
import { errorText, getSetupStatus, login, setRememberSession, } from '../../lib/api';
import { encryptSecret } from '../../lib/secureField';
import { IMAGES } from '../../constants/images';
import VlqmsLogo from '../layout/VlqmsLogo';
import DevelopedBy from '../layout/DevelopedBy';
import DatabaseSetup from './DatabaseSetup';
import { useCompanyProfile } from '../../hooks/useCompanyProfile';
import CreateAdmin from './CreateAdmin';
import { finYearLabel } from '../../lib/formatters';
import { LiquidDropletWaterfall } from './LoginAnimation';

const RETRY_MS = 20_000;


/** Renders the login component. */
export default function Login({ onLogin, notice = '' }) {
  const { company } = useCompanyProfile();
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  // The shop's financial years (newest first), the active one chosen.
  const finYears = (company?.fin_years?.length ? company.fin_years : company?.fy_start ? [{ start: company.fy_start, end: company.fy_end, active: true }] : [])
    .map(y => ({ label: finYearLabel(y.start, y.end), active: y.active, start: y.start, end: y.end })).filter(y => y.label);
  // No choice is offered at sign-in: the year that contains today, else the active one. Only an Administrator
  // changes the years (Company Master → Financial Year(s)).
  const todayDay = new Date().toLocaleDateString('en-CA');
  const finYear = (finYears.find(y => y.start <= todayDay && todayDay <= y.end) || finYears.find(y => y.active) || finYears[0])?.label || '';
  // "Remember me" is always offered; the choice keeps this device signed in until Sign out.
  const [remember, setRemember] = useState(false);
  // One-time Database setup / database offline (backend routers/setup.py).
  const [dbState, setDbState] = useState(null);
  /** Load db state. */
  const loadDbState = () => getSetupStatus().then(setDbState).catch(() => setDbState(null));
  useEffect(() => { loadDbState(); }, []);
  const [editingDb, setEditingDb] = useState(false);
  const setup = !!dbState?.needs_setup;
  const offline = !!dbState && dbState.configured && !dbState.connected && !setup;
  const needsAdmin = !!dbState?.needs_admin && !setup && !offline;
  // While the database is offline there is nobody to sign in: check again every 20 s.
  useEffect(() => {
    if (!offline) return;
    const timer = window.setInterval(loadDbState, RETRY_MS);
    return () => window.clearInterval(timer);
  }, [offline]);
  // Starts with the reason the last session ended, if any (see App.jsx).
  const [error, setError] = useState(notice);
  const [busy, setBusy] = useState(false);

  // Theme toggle state
  const [dark, setDark] = useState(() => {
    return document.documentElement.classList.contains('dark') ||
           (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  /** Submit. */
  const submit = (e) => {
    e.preventDefault();
    if (!user.trim() || !password) return setError('Enter user name and password.');
    setBusy(true);
    setRememberSession(remember);
    // The password leaves the browser only encrypted (lib/secureField.js).
    encryptSecret(password, 'login')
      .then(sealed => login({ user, password: sealed }))
      .then(u => onLogin(u, finYear))
      .catch(err => setError(errorText(err)))
      .finally(() => setBusy(false));
  };

  const inputClass = `w-full rounded-xl border px-4 py-3 text-sm outline-none transition duration-150
    border-[#DCD1C5] bg-[#FFFCF7] text-[#29231F] placeholder:text-[#A69D94]
    hover:border-[#CBBEAF]
    focus:border-[#64283A] focus:ring-[3px] focus:ring-[#64283A]/10
    dark:border-[#2A2A2A] dark:bg-[#1A1A1A] dark:text-stone-50
    dark:placeholder:text-stone-600 dark:hover:border-[#3A3A3A]
    dark:focus:border-[#D4A847] dark:focus:ring-[#D4A847]/20`;

  const labelClass = 'mb-2 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[#70675F] dark:text-stone-400';

  // Sign-in form fields shrink with the window height so the page never scrolls.
  const fitInput = inputClass.replace('py-3', 'py-[clamp(0.4rem,1.4dvh,0.75rem)]');
  const fitLabel = labelClass.replace('mb-2', 'mb-[clamp(0.125rem,0.8dvh,0.5rem)]');

  return (
    <div className="flex h-dvh overflow-hidden font-sans bg-[#F5F1E9] dark:bg-[#0A0A0A] text-[#29231F] dark:text-stone-100 transition-colors duration-250">
      
      {/* â•â•â• TOP-RIGHT THEME SWITCHER â•â•â• */}
      <div className="fixed top-5 right-5 z-50">
        <button
          type="button"
          onClick={() => setDark(!dark)}
          aria-label="Toggle theme"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border
                     bg-[#FFFCF7]/90 border-[#E3D9CD] text-[#70675F] shadow-md
                     hover:text-[#64283A] hover:border-[#64283A]/30
                     dark:bg-[#1C1C1C]/90 dark:border-[#2A2A2A] dark:text-[#D4A847] dark:hover:bg-[#252525]
                     backdrop-blur-md transition active:scale-95"
          title={dark ? 'Switch to Heritage Light' : 'Switch to Dark Luxury'}
        >
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      {/* â•â•â• LEFT — Cinematic Image Panel (Transparent Bottle Container) â•â•â• */}
      <div className="hidden lg:flex lg:w-[58%] relative overflow-hidden bg-[#180E09] dark:bg-[#0A0A0A]">
        {/* Background luxury bar shelves image with 65% visibility */}
        <img
          src={IMAGES.login.hero}
          alt="Luxury Bar Shelves"
          className="absolute inset-0 h-full w-full object-cover object-[center_35%] ken-burns"
          style={{ opacity: 0.65, filter: 'brightness(0.96) saturate(0.96)' }}
        />

        {/* Tailored atmospheric gradients preserving 65% image clarity */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#180E09]/85 via-[#180E09]/40 to-[#180E09]/65
                        dark:from-[#0A0A0A]/85 dark:via-[#0A0A0A]/45 dark:to-[#0A0A0A]/75" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#180E09]/80 via-transparent to-[#180E09]/30
                        dark:from-[#0A0A0A]/85 dark:via-transparent dark:to-[#0A0A0A]/35" />

        {/* Real Liquid Droplet Flow & Splash Dynamics */}
        <LiquidDropletWaterfall />

        {/* Content overlay */}
        <div className="relative z-10 flex flex-col justify-between p-8 xl:p-12 pb-52 xl:pb-60 w-full">
          {/* Top — Custom VLQMS Emblem Logo */}
          <div className="flex items-center gap-3 p-[4px] animate-fadeInUp">
            <VlqmsLogo size="lg" onDark />
          </div>

          {/* Bottom — Hero Typography & Metric Badges */}
          <div className="max-w-[min(32rem,100%)] mb-4">
            <p className="animate-fadeInUp animate-fadeInUp-d1 text-[11px] font-bold tracking-[0.35em] text-[#D3BB89] uppercase">
              Enterprise Resource Planning
            </p>
            <h1 className="animate-fadeInUp animate-fadeInUp-d2 mt-3 font-extrabold text-white leading-[1.1]"
                style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(1.5rem, 2.6vw, 2.75rem)' }}>
              Fast Billing. Accurate Stock.{' '}
              Better Control.
            </h1>
            <p className="animate-fadeInUp animate-fadeInUp-d3 mt-3 text-xs xl:text-sm leading-relaxed text-stone-200/90 max-w-md">
              Monitor inventory, sales, procurement and compliance across your entire
              distillery & retail operation — from warehouse to countertop.
            </p>


          </div>
        </div>
      </div>

      {/* â•â•â• RIGHT — Login Form Panel â•â•â• */}
      <div className="flex min-h-0 flex-1 flex-col bg-[#F5F1E9] dark:bg-[#0A0A0A] transition-colors duration-250">
        {/* Mobile top hero header */}
        <div className="relative h-[clamp(4.5rem,16dvh,12rem)] shrink-0 overflow-hidden lg:hidden">
          <img src={IMAGES.login.hero} alt="" className="absolute inset-0 h-full w-full object-cover opacity-65" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#180E09]/75 via-[#180E09]/40 to-[#F5F1E9] dark:to-[#0A0A0A]" />
          <div className="relative z-10 flex items-center gap-3 p-6">
            <VlqmsLogo size="md" onDark />
          </div>
        </div>

        {/* Form area */}
        <main className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-[clamp(0.5rem,3dvh,3rem)]">
          <div className="w-full max-w-sm">
            {/* Custom VLQMS Crest Logo & Welcome Headline */}
            <div className="mb-[clamp(0.5rem,3dvh,2rem)] hidden flex-col items-center text-center lg:flex animate-fadeInUp">
              <h1 className="text-2xl font-bold tracking-tight text-[#29231F] dark:text-white"
                  style={{ fontFamily: 'var(--font-display)' }}>
                {setup ? 'Set up SpiritPOS' : 'Welcome back'}
              </h1>
              <p className="mt-1 text-xs text-[#70675F] dark:text-stone-400">
                {setup ? 'Connect this shop\'s database once, then sign in.' : `Sign in to SpiritPOS · ${company?.name || 'Company profile'}`}
              </p>
            </div>

            {/* Mobile heading */}
            <div className="mb-[clamp(0.25rem,2dvh,1.5rem)] lg:hidden">
              <h1 className="text-xl font-bold text-[#29231F] dark:text-white"
                  style={{ fontFamily: 'var(--font-display)' }}>Welcome back</h1>
              <p className="mt-1 text-xs text-[#70675F] dark:text-stone-400">
                Sign in to SpiritPOS · {company?.name || 'Company profile'}
              </p>
            </div>

            {setup && <DatabaseSetup inputClass={inputClass} labelClass={labelClass} onDone={loadDbState} />}
            {/* Database and report-files settings: always on offer (open to anyone, no Administrator needed). */}
            {!setup && editingDb && (
              <div className="space-y-4">
                <DatabaseSetup inputClass={inputClass} labelClass={labelClass} change onDone={() => { setEditingDb(false); window.location.reload(); }} onCancel={() => setEditingDb(false)} />   {/* another database: the page starts again, so nothing of the old one stays in the browser */}
                <button type="button" onClick={() => setEditingDb(false)} className="w-full rounded-xl border border-[#DCD1C5] py-2.5 text-xs font-semibold dark:border-[#2A2A2A]">Back to sign in</button>
              </div>
            )}
            {offline && !editingDb && (
              <p role="alert" className="mb-4 flex items-center gap-2 rounded-xl bg-[#9A4B45]/10 px-4 py-3 text-xs font-medium text-[#9A4B45] dark:bg-red-500/10 dark:text-red-400">
                <AlertCircle size={14} className="shrink-0" />Database offline: the SQL Server can't be reached. Sign-in comes back when it does (checked every 20 seconds).
                <button type="button" onClick={loadDbState} className="ml-auto font-semibold underline">Retry</button>
                <button type="button" onClick={() => setEditingDb(true)} className="font-semibold underline">Database settings</button>
              </p>
            )}

            {needsAdmin && <CreateAdmin inputClass={inputClass} labelClass={labelClass} onDone={loadDbState} />}

            {/* Warm Frosted Glass Form Card */}
            {!setup && !offline && !needsAdmin && !editingDb && <form
              onSubmit={submit}
              className="animate-fadeInUp animate-fadeInUp-d2
                         glass-card-login rounded-2xl p-[clamp(1rem,3.2dvh,1.75rem)]
                         border border-[#E3D9CD] dark:border-[#2A2A2A]
                         shadow-[0_20px_50px_rgba(72,53,38,0.08)] dark:shadow-card"
              noValidate
            >
              <div className="space-y-[clamp(0.5rem,2dvh,1.25rem)]">
                <div>
                  <label htmlFor="login-user" className={fitLabel}>User name</label>
                  <input id="login-user" autoFocus value={user} onChange={e => setUser(e.target.value)}
                    className={`${fitInput} uppercase`} autoComplete="username" placeholder="Enter user name" />
                </div>
                <div>
                  <label htmlFor="login-pwd" className={fitLabel}>Password</label>
                  <div className="relative">
                    <input id="login-pwd" type={showPwd ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)}
                      className={`${fitInput} pr-11`} autoComplete="current-password" placeholder="Enter password" aria-invalid={!!error} />
                    <button type="button" onClick={() => setShowPwd(v => !v)} tabIndex={-1}
                      aria-label={showPwd ? 'Hide password' : 'Show password'} title={showPwd ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#70675F] hover:text-[#64283A] dark:text-stone-400 dark:hover:text-[#D4A847]">
                      {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-[#70675F] dark:text-stone-400">
                  <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
                  Remember me on this device (until Sign out)
                </label>
              </div>

              {error && (
                <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-[#9A4B45]/10 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-[#9A4B45] dark:text-red-400">
                  <AlertCircle size={14} className="shrink-0" />{error}
                </p>
              )}

              {/* ── HIGH-CONTRAST LOGIN BUTTON IN BOTH THEMES ── */}
              <button
                type="submit"
                disabled={busy}
                className="mt-[clamp(0.75rem,2.5dvh,1.5rem)] flex w-full items-center justify-center gap-2
                           rounded-xl py-[clamp(0.5rem,1.6dvh,0.875rem)] text-sm font-bold
                           transition duration-150 active:scale-[0.98]
                           disabled:pointer-events-none disabled:opacity-45
                           bg-[#64283A] text-white shadow-[0_4px_16px_rgba(100,40,58,0.25)] hover:bg-[#542030]
                           dark:bg-gradient-to-r dark:from-[#D4A847] dark:via-[#F7D98B] dark:to-[#C8952E]
                           dark:text-[#181106] dark:font-extrabold dark:shadow-[0_0_24px_rgba(212,168,71,0.55)]
                           dark:hover:shadow-[0_0_36px_rgba(212,168,71,0.75)] dark:hover:brightness-110"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
                {busy ? 'Signing in…' : 'Sign in'}
              </button>

              <DevelopedBy className="mt-[clamp(0.5rem,2dvh,1.5rem)]" />
            </form>}

            {!setup && !editingDb && (
              <button type="button" onClick={() => setEditingDb(true)}
                className="mt-4 flex w-full items-center justify-center gap-2 text-xs font-semibold text-[#64283A] underline-offset-2 hover:underline dark:text-[#D4A847]">
                <Database size={13} />Database settings
              </button>
            )}

            {/* Decorative wine icon */}
            <div className="mt-6 flex justify-center animate-float [@media(max-height:760px)]:hidden opacity-20 dark:opacity-15" aria-hidden="true">
              <Wine size={28} className="text-[#B08A45] dark:text-[#D4A847]" />
            </div>
          </div>
        </main>

        <footer className="shrink-0 pb-[clamp(0.25rem,1.5dvh,1.5rem)] text-center text-[11px] text-[#958B81] dark:text-stone-600">
          Softvent SpiritPOS
        </footer>
      </div>
    </div>
  );
}
