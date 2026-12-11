/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FormMessage } from '@/components/ui/form-message';
import { initialFormState } from '@/lib/form-state';

describe('basic application rendering', () => {
  it('renders a button with its label', () => {
    render(<Button type="submit">Sign in</Button>);
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('renders the honest empty state', () => {
    render(<EmptyState title="No study data yet" description="The study modules are not built." />);
    expect(screen.getByText('No study data yet')).toBeInTheDocument();
    expect(screen.getByText('The study modules are not built.')).toBeInTheDocument();
  });

  it('renders nothing for an idle form', () => {
    const { container } = render(<FormMessage state={initialFormState} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('announces an error message', () => {
    render(<FormMessage state={{ status: 'error', message: 'The email or password is not correct.' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The email or password is not correct.');
  });

  it('renders field details under the message', () => {
    render(
      <FormMessage
        state={{
          status: 'error',
          message: 'Check the form values.',
          details: { email: ['Enter a valid email address.'] },
        }}
      />,
    );
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
  });
});
