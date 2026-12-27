import { useLocation } from 'react-router-dom';
import { record } from './api';

export function useNavigationState() {
  const { state }: { state: unknown } = useLocation();
  const data = record(state) ? state : {};
  return {
    listSearch: typeof data.listSearch === 'string' ? data.listSearch : undefined,
    returnToJob: typeof data.returnToJob === 'number' && Number.isSafeInteger(data.returnToJob) && data.returnToJob > 0
      ? data.returnToJob : undefined,
    registeredEmail: typeof data.registeredEmail === 'string' ? data.registeredEmail : undefined,
    notice: typeof data.notice === 'string' ? data.notice : undefined,
    submitted: data.submitted === true,
  };
}
