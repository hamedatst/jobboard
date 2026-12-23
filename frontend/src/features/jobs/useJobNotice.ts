import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { type JobNotice, readJobNotice } from './jobNavigation';

/**
 * The confirmation passed to this page in the history state (e.g. "Job published"). It is
 * shown once: the history entry is replaced without it, so reloading the page or returning to
 * it with Back/Forward does not repeat the message.
 */
export function useJobNotice(): { notice: JobNotice | null; dismissNotice: () => void } {
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState(() => readJobNotice(location.state));

  const clearHistoryState = useEffectEvent(() => {
    if (readJobNotice(location.state)) {
      const { pathname, search, hash } = location;
      void navigate({ pathname, search, hash }, { replace: true, state: null });
    }
  });
  useEffect(() => {
    clearHistoryState();
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);
  return { notice, dismissNotice };
}
