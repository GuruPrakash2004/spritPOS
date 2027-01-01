// PasswordReveal: nothing is shown until the admin password is confirmed; Hide clears it again.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PasswordReveal from './PasswordReveal';
import * as api from '../../lib/api';
import * as secure from '../../lib/secureField';

describe('PasswordReveal', () => {
  it('shows the password after the admin password, and hides it again', async () => {
    vi.spyOn(secure, 'encryptSecret').mockResolvedValue('sealed');
    const reveal = vi.spyOn(api, 'revealUserPassword').mockResolvedValue({ user: 'RAVI', password: 'Counter#12' });
    const u = userEvent.setup();
    render(<PasswordReveal user="RAVI" />);
    expect(screen.queryByText('Counter#12')).toBeNull();
    await u.click(screen.getByRole('button', { name: /show password/i }));
    await u.type(screen.getByLabelText('Password'), 'admin{Enter}');
    expect(await screen.findByText('Counter#12')).toBeInTheDocument();
    expect(reveal).toHaveBeenCalledWith('RAVI', 'sealed');
    await u.click(screen.getByRole('button', { name: /hide/i }));
    expect(screen.queryByText('Counter#12')).toBeNull();
  });
});
