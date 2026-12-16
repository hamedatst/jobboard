import { useState } from 'react';
import type { FormMessage } from '../../hooks/useForm';
import { isUnauthenticated } from '../../lib/requestErrors';
import type { ActiveSession } from './useSession';

interface SessionActionOptions<Input, Result> {
  /** Sends the change with the user's token. */
  perform: (accessToken: string, input: Input) => Promise<Result>;
  /** Applies the saved result (e.g. updates the list) and returns the confirmation to show. */
  onSuccess: (result: Result, input: Input) => string;
  /** The message for a failed change; HTTP 401 ends the session instead. */
  describeFailure: (error: unknown) => FormMessage;
}

/**
 * A change to one item of a list, such as closing a job or reviewing an application. One
 * change runs at a time; the result is a confirmation or a failure message, and an expired
 * login ends the session.
 */
export function useSessionAction<Input, Result>(
  session: ActiveSession,
  { perform, onSuccess, describeFailure }: SessionActionOptions<Input, Result>,
) {
  const [pending, setPending] = useState<Input | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [failure, setFailure] = useState<FormMessage | null>(null);

  function run(input: Input): void {
    if (pending !== null) {
      return;
    }
    setPending(input);
    setConfirmation(null);
    setFailure(null);
    void perform(session.accessToken, input)
      .then(
        (result) => {
          setConfirmation(onSuccess(result, input));
        },
        (error: unknown) => {
          if (isUnauthenticated(error)) {
            session.expireSession();
            return;
          }
          setFailure(describeFailure(error));
        },
      )
      .finally(() => {
        setPending(null);
      });
  }

  return { run, pending, confirmation, failure };
}
