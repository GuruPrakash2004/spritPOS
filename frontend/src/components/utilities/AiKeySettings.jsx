// Global Settings → Other Settings → AI: the API key (OpenRouter) that Purchase Bill → Import PDF uses to read a supplier's bill.
// The key is encrypted in the browser, stored sealed on the server and never shown again; the model is optional.
// Administrator only (backend: /utilities/ai-key). The save waits for its popup.

import { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { toastStore } from '../common/toastStore';
import { InlineError } from '../common/FormErrorSummary';
import { errorText, getAiKey, saveAiKey, testAiKey } from '../../lib/api';
import { encryptSecret } from '../../lib/secureField';
import { field, label, panel, primaryButton, secondaryButton } from '../../lib/styles';

/** Renders the AI API key settings. */
export default function AiKeySettings() {
  const [info, setInfo] = useState(null);
  const [key, setKey] = useState('');
  const [model, setModel] = useState('');
  const [rate, setRate] = useState('');   // rupees per US dollar
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);   // { ok, message } of the last Test

  const load = useCallback(() => getAiKey()
    .then(i => { setInfo(i); setModel(i.model === i.default_model ? '' : i.model); setRate(String(i.usd_inr)); setKey(''); setProblem(''); })
    .catch(e => setProblem(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);

  /** Save the key (blank keeps the saved one) and the model. */
  const save = async (remove = false) => {
    if (!remove && !key.trim() && model.trim() === (info.model === info.default_model ? '' : info.model) && Number(rate) === info.usd_inr) return setProblem('Nothing has been changed.');
    const ask = remove ? 'The AI API key will be removed when this closes.' : 'The AI settings will be saved when this closes.';
    if (!(await toastStore.defer('ok', ask, 'Save cancelled. Nothing was changed.'))) return;
    setBusy(true);
    try {
      const sealed = key.trim() ? await encryptSecret(key.trim(), 'ai-key') : '';
      if (!(Number(rate) > 0)) { setProblem('Enter the rupee rate as a number above 0.'); return; }
      await saveAiKey({ key: sealed, model: model.trim(), keep_key: !remove && !sealed, usd_inr: Number(rate) });
      toastStore.add('ok', 'Saved Successfully.');
      await load();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  /** Check the typed key (or the saved one) with OpenRouter; nothing is saved. */
  const test = async () => {
    setBusy(true); setResult(null);
    try {
      const sealed = key.trim() ? await encryptSecret(key.trim(), 'ai-key') : '';
      setResult(await testAiKey({ key: sealed, model: '' }));
    } catch (e) {
      setResult({ ok: false, message: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!info) return problem ? <InlineError message={problem} /> : <p className="text-xs text-stone-500">Loading…</p>;
  return (
    <section className={`${panel} space-y-3 p-4`} aria-label="AI settings">
      <p className="text-[11px] text-stone-500">
        Used by Purchase Bill → Import PDF. The bill's content is sent to OpenRouter to be read. The key is stored encrypted on this server and is never shown again.
      </p>
      {problem && <InlineError message={problem} />}
      <p className="text-xs">
        Status: <b>{info.configured ? (info.source === 'env' ? 'A key is set in the server file (.env)' : 'A key is saved') : 'No key set'}</b>
      </p>
      <label className="block max-w-md">
        <span className={label}>{info.configured ? 'Replace API key' : 'API key'}</span>
        <input type="password" autoComplete="off" value={key} placeholder={info.configured ? 'Leave blank to keep the saved key' : 'sk-or-…'}
          onChange={e => { setKey(e.target.value); setProblem(''); setResult(null); }} className={field} aria-label="AI API key" />
      </label>
      <label className="block max-w-md">
        <span className={label}>Model (optional)</span>
        <input value={model} placeholder={info.default_model} onChange={e => { setModel(e.target.value); setProblem(''); }} className={field} aria-label="AI model" />
      </label>
      {result && <p role="status" className={`text-xs font-semibold ${result.ok ? 'text-emerald-700' : 'text-red-700'}`}>{result.message}</p>}
      <label className="block max-w-md">
        <span className={label}>Rupees per US dollar (to show the AI balance in ₹)</span>
        <input type="number" min="0" step="any" value={rate} onChange={e => { setRate(e.target.value); setProblem(''); }} className={field} aria-label="Rupees per dollar" />
      </label>
      <div className="flex gap-2">
        <button onClick={() => save(false)} disabled={busy} className={primaryButton}><Save size={14} />Save</button>
        <button onClick={test} disabled={busy || (!key.trim() && !info.configured)} className={secondaryButton}>Test key</button>
        {info.configured && info.source === 'settings' && <button onClick={() => save(true)} disabled={busy} className={secondaryButton}>Remove key</button>}
      </div>
    </section>
  );
}
