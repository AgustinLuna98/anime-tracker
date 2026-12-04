import { beforeEach, expect, it } from 'vitest';
import { readTab, tabKey } from './navigation.ts';

beforeEach(() => localStorage.clear());
it.each([['recs', 'discover'], ['completed', 'list'], ['import', 'import'], ['calendar', 'calendar'], ['otra', 'watching']])(
  'recupera la vista guardada %s como %s', (before, after) => {
    localStorage.setItem(tabKey, before);
    expect(readTab()).toBe(after);
  },
);
