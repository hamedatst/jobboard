import { describe, expect, it } from 'vitest';
import { forwardReturnTarget, readLoginPageState, returnTo } from './navigationState';

const JOB_PAGE = { pathname: '/jobs/11', search: '', hash: '' };

describe('login page navigation state', () => {
  it('returns to the page with its router state', () => {
    const state = returnTo({ ...JOB_PAGE, search: '?tab=1', state: { returnSearch: '?page=2' } });

    expect(state).toEqual({ from: '/jobs/11?tab=1', fromState: { returnSearch: '?page=2' } });
  });

  it.each([null, undefined, 'text', ['?page=2']])('ignores router state like %j', (value) => {
    expect(returnTo({ ...JOB_PAGE, state: value })).toEqual({ from: '/jobs/11' });
  });

  it('reads the return target and its state', () => {
    expect(
      readLoginPageState({ from: '/jobs/11', fromState: { returnSearch: '?page=2' } }),
    ).toEqual({ from: '/jobs/11', fromState: { returnSearch: '?page=2' }, notice: null });
  });

  it.each([
    [{ from: 'https://example.com/', fromState: { returnSearch: '?page=2' } }],
    [{ from: '//example.com/jobs', fromState: { returnSearch: '?page=2' } }],
    [{ fromState: { returnSearch: '?page=2' } }],
    [{ from: '/jobs/11', fromState: 'not an object' }],
  ])('drops unusable return targets and state: %j', (value) => {
    const { fromState } = readLoginPageState(value);

    expect(fromState).toBeNull();
  });

  it('passes the return target on between the login and registration pages', () => {
    const fromState = { returnSearch: '?page=2' };

    expect(forwardReturnTarget({ from: '/jobs/11', fromState })).toEqual({
      from: '/jobs/11',
      fromState,
    });
    expect(forwardReturnTarget({ from: '/jobs/11', fromState: null })).toEqual({
      from: '/jobs/11',
    });
    expect(forwardReturnTarget({ from: null, fromState })).toEqual({});
  });
});
