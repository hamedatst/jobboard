import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { PasswordField } from './PasswordField';

function Field() {
  const [value, setValue] = useState('');
  return <PasswordField label="Password" value={value} onValueChange={setValue} />;
}

describe('password field', () => {
  it('reveals and hides the typed characters with a toggle button', async () => {
    const user = userEvent.setup();
    render(<Field />);
    const input = screen.getByLabelText('Password');
    const toggle = screen.getByRole('button', { name: 'Show password' });

    await user.type(input, 'secret words');
    expect(input).toHaveAttribute('type', 'password');
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveValue('secret words');
  });

  it('places the toggle after the input, in reading and tab order', () => {
    render(<Field />);

    expect(screen.getByLabelText('Password').nextElementSibling).toBe(
      screen.getByRole('button', { name: 'Show password' }),
    );
  });
});
