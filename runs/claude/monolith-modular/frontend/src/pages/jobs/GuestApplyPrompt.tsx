import { useLocation } from 'react-router';

import { APPLY_PANEL_TITLE } from '../../applications/messages';
import { Panel } from '../../components/layout/Panel';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { returnStateFor } from '../../navigation/locationState';
import styles from './GuestApplyPrompt.module.css';

/** Guests are invited to log in (or register) and come back to this job. */
export function GuestApplyPrompt() {
  const location = useLocation();
  // Return to this job after logging in, and keep its way back to the search results.
  const returnState = returnStateFor(location);
  return (
    <Panel title={APPLY_PANEL_TITLE}>
      <p>Log in with a candidate account to apply. New to JobBoard? Create an account first.</p>
      <div className={styles.actions}>
        <ButtonLink to="/login" state={returnState} fullWidth>
          Log in to apply
        </ButtonLink>
        <ButtonLink to="/register" state={returnState} variant="secondary" fullWidth>
          Create an account
        </ButtonLink>
      </div>
    </Panel>
  );
}
