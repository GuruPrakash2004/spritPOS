// Shown while the AI reads a supplier's bill PDF (Purchase Bill → Import PDF), from the moment the "will be read by AI" popup closes until the
// review window opens: the animated upload illustration and a terminal-style status line like Claude Code's ("✻ Reading the bill… (12s · esc to cancel)").
// The spinner glyph turns, the verb changes every few seconds and the seconds count up. Esc or Cancel closes it and the answer is thrown away.
// Nothing here is saved: the bill only gets filled when the user applies the review window.

import { useEffect, useState } from 'react';
import Modal from '../../common/Modal';
import IllosUploadsArt from '../../ui/illos-uploads-art';
import { secondaryButton } from '../../../lib/styles';
import { verbAt } from './importLines';

const FRAMES = ['·', '✢', '✳', '∗', '✻', '✽'];
const FRAME_MS = 120;
/** Reduced. */
const reduced = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Renders the import progress component. */
export default function ImportProgress({ fileName, onCancel }) {
  const [seconds, setSeconds] = useState(0);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const clock = window.setInterval(() => setSeconds(s => s + 1), 1000);
    const spin = reduced() ? undefined : window.setInterval(() => setFrame(f => (f + 1) % FRAMES.length), FRAME_MS);
    return () => { window.clearInterval(clock); if (spin) window.clearInterval(spin); };
  }, []);

  return (
    <Modal title="Reading the PDF" onClose={onCancel} footer={<button onClick={onCancel} className={secondaryButton} data-autofocus>Cancel</button>}>
      <IllosUploadsArt className="mx-auto w-full max-w-[340px]" />
      <div role="status" aria-live="polite" className="mt-4 rounded-xl bg-[#1E1B18] px-4 py-3 font-mono text-[13px] leading-6 text-[#F5EFE6]">
        <div>
          <span className="inline-block w-4 text-[#D4A847]" aria-hidden="true">{FRAMES[frame]}</span>
          <span>{verbAt(seconds)}…</span>
          <span className="text-[#A39A8E]"> ({seconds}s · esc to cancel)</span>
        </div>
        <div className="truncate text-[#A39A8E]"><span aria-hidden="true">⎿ </span>{fileName} · nothing is saved yet</div>
      </div>
    </Modal>
  );
}
