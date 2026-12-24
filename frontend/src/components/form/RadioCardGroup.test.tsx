import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RadioCardGroup } from './RadioCardGroup';

const OPTIONS = [
  { value: 'Candidate', label: 'Candidate', description: 'Find and apply for jobs.' },
  { value: 'Employer', label: 'Employer', description: 'Post jobs and review applicants.' },
] as const;

function renderGroup(error?: string) {
  const onValueChange = vi.fn();
  render(
    <RadioCardGroup
      legend="Account type"
      name="role"
      options={OPTIONS}
      value={null}
      onValueChange={onValueChange}
      error={error}
    />,
  );
  return onValueChange;
}

describe('RadioCardGroup', () => {
  it('labels each option and describes it', () => {
    renderGroup();

    expect(screen.getByRole('group', { name: 'Account type' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Employer' })).toHaveAccessibleDescription(
      'Post jobs and review applicants.',
    );
  });

  it('announces the error with every option, not only with the group', () => {
    renderGroup('Choose an account type.');

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toHaveAccessibleDescription(/Choose an account type\.$/);
    }
    expect(screen.getByRole('group', { name: 'Account type' })).toHaveAccessibleDescription(
      'Choose an account type.',
    );
  });

  it('selects an option by clicking its label', async () => {
    const user = userEvent.setup();
    const onValueChange = renderGroup();

    await user.click(screen.getByText('Candidate'));

    expect(onValueChange).toHaveBeenCalledWith('Candidate');
  });
});
