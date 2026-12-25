import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { SelectField } from './SelectField';
import { TextAreaField } from './TextAreaField';
import { TextField } from './TextField';

describe('form fields', () => {
  it('connect a text input to its label, hint and error', () => {
    const { rerender } = render(
      <TextField label="Email address" hint="We never share it." value="" onChange={vi.fn()} />,
    );

    const input = screen.getByRole('textbox', { name: 'Email address' });
    expect(input).toHaveAccessibleDescription('We never share it.');
    expect(input).not.toHaveAttribute('aria-invalid');

    rerender(
      <TextField
        label="Email address"
        hint="We never share it."
        error="Enter a valid email address."
        value="grace"
        onChange={vi.fn()}
      />,
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('We never share it. Enter a valid email address.');
  });

  it('leave a control without hint or error undescribed', () => {
    render(<TextField label="Location" value="" onChange={vi.fn()} />);

    expect(screen.getByRole('textbox', { name: 'Location' })).not.toHaveAttribute(
      'aria-describedby',
    );
  });

  it('render drop-down lists with their options and errors', () => {
    render(
      <SelectField
        label="Work mode"
        options={[
          { value: '', label: 'Any work mode' },
          { value: 'Remote', label: 'Remote' },
        ]}
        error="Choose a work mode."
        value=""
        onChange={vi.fn()}
      />,
    );

    const select = screen.getByRole('combobox', { name: 'Work mode' });
    expect(select).toHaveAccessibleDescription('Choose a work mode.');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Any work mode',
      'Remote',
    ]);
  });

  it('count the characters of a multi-line field next to its error', () => {
    render(
      <TextAreaField
        label="Cover letter"
        maxCharacters={10}
        error="Use at most 10 characters."
        value="Hello, world"
        onChange={vi.fn()}
      />,
    );

    const textarea = screen.getByRole('textbox', { name: 'Cover letter' });
    expect(textarea).toHaveAccessibleDescription('Use at most 10 characters.');
    expect(screen.getByText('12 / 10')).toHaveTextContent('12 / 10 characters');
  });
});
