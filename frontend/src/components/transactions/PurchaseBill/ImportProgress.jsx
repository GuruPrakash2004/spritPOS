// The loader of the Import PDF popup, shown in its content area while the AI reads a bill: the animated upload illustration and a terminal-style
// status line like Claude Code's ("✻ Reading the bill… (12s · Stop)"). The spinner glyph turns, the verb changes every few seconds and the
// seconds count up. Stop keeps the bills already read. Nothing here is saved: the bill only gets filled when the user adds a reading.

import { useEffect, useState } from 'react';
import IllosUploadsArt from '../../ui/illos-uploads-art';
import { secondaryButton } from '../../../lib/styles';
import { verbAt } from './importLines';

const FRAMES = ['·', '✢', '✳', '∗', '✻', '✽'];
const FRAME_MS = 120;
/** Reduced. */
const reduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Renders the loader. `fileName` is the file being read, `note` e.g. "file 2 of 3"; Stop calls `onCancel`. */
export default function ImportProgress({ fileName, note = '', onCancel }) {
  const [seconds, setSeconds] = useState(0);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const clock = window.setInterval(() => setSeconds(s => s + 1), 1000);
    const spin = reduced() ? undefined : window.setInterval(() => setFrame(f => (f + 1) % FRAMES.length), FRAME_MS);
    return () => { window.clearInterval(clock); if (spin) window.clearInterval(spin); };
  }, []);

  return (
    <div className="mx-auto max-w-md py-6">
      <IllosUploadsArt className="mx-auto w-full max-w-[340px]" />
      <div role="status" aria-live="polite" className="mt-4 rounded-xl bg-[#1E1B18] px-4 py-3 font-mono text-[13px] leading-6 text-[#F5EFE6]">
        <div>
          <span className="inline-block w-4 text-[#D4A847]" aria-hidden="true">{FRAMES[frame]}</span>
          <span>{verbAt(seconds)}…</span>
          <span className="text-[#A39A8E]"> ({seconds}s)</span>
        </div>
        <div className="truncate text-[#A39A8E]"><span aria-hidden="true">⎿ </span>{fileName}{note && ` · ${note}`} · nothing is saved yet</div>
      </div>
      <div className="mt-3 text-center"><button type="button" onClick={onCancel} className={secondaryButton} data-autofocus>Stop</button></div>
    </div>
  );
}
