import { Alert } from '../../components/ui/Alert';
import type { FormMessage } from '../../hooks/useForm';

/** Announces a problem with the whole form submission, e.g. rejected credentials. */
export function FormErrorAlert({ message }: { message: FormMessage | null }) {
  if (message === null) {
    return null;
  }
  return (
    <Alert tone="danger" title={message.title} role="alert">
      <p>{message.description}</p>
    </Alert>
  );
}
