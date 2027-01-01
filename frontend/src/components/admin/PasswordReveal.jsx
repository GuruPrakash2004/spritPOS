// Edit user (Admin Master): shows the user's current password to an Administrator, after they confirm with the
// admin password. For a user who has forgotten theirs. The password is held only while it is on screen.
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAdminPassword } from '../common/AdminPasswordPrompt';
import { toastStore } from '../common/toastStore';
import { errorText, revealUserPassword } from '../../lib/api';
import { encryptSecret } from '../../lib/secureField';
import { label, secondaryButton } from '../../lib/styles';

/** Current password of `user`: hidden until asked for, hidden again with Hide. */
export default function PasswordReveal({ user }) {
  const [password, setPassword] = useState('');
  const { ask, dialog } = useAdminPassword();

  /** Confirm the admin password, then fetch and show the user's password. */
  const show = async () => {
    const typed = await ask();
    if (!typed) return;
    try {
      const res = await revealUserPassword(user, await encryptSecret(typed, 'admin'));
      setPassword(res.password);
    } catch (error) {
      toastStore.add('error', errorText(error));
    }
  };

  return (
    <div>
      <span className={label}>Current password</span>
      <div className="flex items-center gap-2">
        <output aria-label="Current password" className="min-w-0 flex-1 break-all font-mono text-xs text-stone-900 dark:text-stone-50">{password || '••••••••'}</output>
        <button type="button" onClick={password ? () => setPassword('') : show} className={secondaryButton}>
          {password ? <><EyeOff size={14} />Hide</> : <><Eye size={14} />Show password</>}
        </button>
      </div>
      {dialog}
    </div>
  );
}
