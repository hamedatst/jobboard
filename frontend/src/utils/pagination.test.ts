import { describe, expect, it } from 'vitest';

import { MAX_PAGE, pageCount, pageRange, paginationItems, parsePageParam } from './pagination';

describe('parsePageParam', () => {
  it.each([
    [null, 1],
    ['', 1],
    ['1', 1],
    ['3', 3],
    ['0', 1],
    ['-2', 1],
    ['2.5', 1],
    ['abc', 1],
    ['1e3', 1],
    [String(MAX_PAGE), MAX_PAGE],
    [String(MAX_PAGE + 1), 1],
    ['99999999999', 1],
  ])('reads %j as page %i', (value, page) => {
    expect(parsePageParam(value)).toBe(page);
  });
});

describe('pageCount', () => {
  it('rounds up and never returns zero', () => {
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(10, 10)).toBe(1);
    expect(pageCount(11, 10)).toBe(2);
  });
});

describe('paginationItems', () => {
  it.each([
    [1, 1, [1]],
    [1, 5, [1, 2, 3, 4, 5]],
    [1, 10, [1, 2, 'gap', 10]],
    [5, 10, [1, 'gap', 4, 5, 6, 'gap', 10]],
    [4, 10, [1, 2, 3, 4, 5, 'gap', 10]],
    [10, 10, [1, 'gap', 9, 10]],
  ])('page %i of %i', (current, count, items) => {
    expect(paginationItems(current, count)).toEqual(items);
  });
});

describe('pageRange', () => {
  it('returns the positions of the records on a page', () => {
    expect(pageRange(1, 10, 10)).toEqual({ first: 1, last: 10 });
    expect(pageRange(3, 10, 3)).toEqual({ first: 21, last: 23 });
  });
});
