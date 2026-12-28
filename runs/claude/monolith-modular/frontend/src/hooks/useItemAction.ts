import { useState } from 'react';

import { errorMessage } from '../api/client';

interface Outcome {
  itemId: number;
  ok: boolean;
  message: string;
}

export interface ItemAction {
  /** The item whose action is running, if any. */
  pendingId: number | null;
  /** The message of the last successful action, to be announced. */
  successMessage: string | null;
  /** Why the last action on `itemId` failed, if it did. */
  errorFor: (itemId: number) => string | undefined;
  /**
   * Runs `action` for `itemId` unless an action is already running. `action`
   * resolves to the success message; a rejection becomes a user-facing error.
   */
  run: (itemId: number, action: () => Promise<string>) => Promise<void>;
  /** Reports a success without running anything, e.g. when nothing changed. */
  succeed: (itemId: number, message: string) => void;
}

/**
 * State of an action that can be applied to the items of a list one at a time,
 * e.g. closing a job or changing an application's status: which item is busy,
 * and the outcome of the last action (a success message for the whole list,
 * or an error shown next to the item).
 */
export function useItemAction(): ItemAction {
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function run(itemId: number, action: () => Promise<string>) {
    if (pendingId !== null) {
      return;
    }
    setPendingId(itemId);
    setOutcome(null);
    try {
      setOutcome({ itemId, ok: true, message: await action() });
    } catch (error) {
      setOutcome({ itemId, ok: false, message: errorMessage(error) });
    } finally {
      setPendingId(null);
    }
  }

  return {
    pendingId,
    successMessage: outcome?.ok ? outcome.message : null,
    errorFor: (itemId) =>
      outcome && !outcome.ok && outcome.itemId === itemId ? outcome.message : undefined,
    run,
    succeed: (itemId, message) => {
      setOutcome({ itemId, ok: true, message });
    },
  };
}
