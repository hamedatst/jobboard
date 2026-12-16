import type { FormMessage } from '../../hooks/useForm';
import { Alert } from './Alert';
import { FormErrorAlert } from './FormErrorAlert';
import styles from './ActionFeedback.module.css';

interface ActionFeedbackProps {
  /** Confirmation of a completed change, announced politely. */
  success: { title: string; description?: string } | null;
  /** Why a change failed, announced as an alert. */
  failure: FormMessage | null;
}

/**
 * The outcome of a change made on a list page. The live region is always present, so screen
 * readers announce each new confirmation.
 */
export function ActionFeedback({ success, failure }: ActionFeedbackProps) {
  return (
    <>
      <div role="status" className={styles.status}>
        {success ? (
          <Alert tone="success" title={success.title}>
            {success.description ? <p>{success.description}</p> : null}
          </Alert>
        ) : null}
      </div>
      <FormErrorAlert message={failure} />
    </>
  );
}
