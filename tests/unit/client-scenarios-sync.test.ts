import { describe, expect, it } from 'vitest';
import {
  CHANGED_AGAIN_MESSAGE,
  CHANGED_MESSAGE,
  NOT_LOADED_MESSAGE,
  createSerialQueue,
  runMoveAside,
  runWrite,
  type Confirmed,
  type Result,
  type ScenariosRequest,
  type SyncContext,
} from '../../src/client/scenarios-sync.js';
import type { Scenario } from '../../src/client/scenarios-model.js';

const A: Scenario = { name: 'A', overrides: { x: 1 } };
const B: Scenario = { name: 'B', overrides: { y: 2 } };
const ok = (scenarios: Scenario[], revision: string): Result => ({
  status: 200,
  scenarios,
  revision,
});
const conflict: Result = { status: 412, scenarios: [], revision: '', error: 'changed' };

function harness(
  initial: Confirmed,
  respond: (...args: Parameters<ScenariosRequest>) => Result,
  current = () => true,
) {
  let state = initial;
  const calls: Array<Parameters<ScenariosRequest>> = [];
  const messages: Array<string | null> = [];
  const context: SyncContext = {
    id: 'c',
    request: async (...args) => {
      calls.push(args);
      return respond(...args);
    },
    confirmed: () => state,
    confirm: (next) => {
      state = next;
    },
    isCurrent: current,
    show: (message) => {
      messages.push(message);
    },
  };
  return { context, calls, messages, state: () => state };
}

const loaded = (
  list: Scenario[],
  revision: string,
  unreadable: string | null = null,
): Confirmed => ({
  id: 'c',
  list,
  revision,
  unreadable,
});

describe('scenario save sync', () => {
  it('sends the confirmed revision and confirms the result', async () => {
    const h = harness(loaded([], 'missing'), () => ok([A], 'r1'));
    await runWrite(h.context, { kind: 'save', name: 'A', overrides: { x: 1 } });
    expect(h.calls[0]?.[1]).toMatchObject({ revision: 'missing', scenarios: [A] });
    expect(h.state()).toMatchObject({ revision: 'r1', list: [A] });
    expect(h.messages).toEqual([null]);
  });

  it('reloads after a 412 and replays the change by name on the fresh list', async () => {
    let puts = 0;
    const h = harness(loaded([], 'missing'), (method, payload) => {
      if (method === 'GET') return ok([A], 'r1');
      puts += 1;
      return puts === 1 ? conflict : ok(payload?.scenarios ?? [], 'r2');
    });
    await runWrite(h.context, { kind: 'save', name: 'B', overrides: { y: 2 } });
    expect(h.calls.map((call) => call[0])).toEqual(['PUT', 'GET', 'PUT']);
    expect(h.calls[2]?.[1]).toMatchObject({ revision: 'r1', scenarios: [A, B] });
    expect(h.state().list).toEqual([A, B]);
  });

  it('does not overwrite a same-named scenario another tab changed; saves a copy instead', async () => {
    const other: Scenario = { name: 'A', overrides: { x: 99 } };
    let puts = 0;
    const h = harness(loaded([A], 'r0'), (method, payload) => {
      if (method === 'GET') return ok([other], 'r1');
      puts += 1;
      return puts === 1 ? conflict : ok(payload?.scenarios ?? [], 'r2');
    });
    await runWrite(h.context, { kind: 'save', name: 'A', overrides: { x: 2 } });
    expect(h.calls[2]?.[1]).toMatchObject({
      revision: 'r1',
      scenarios: [other, { name: 'A (2)', overrides: { x: 2 } }],
    });
    expect(h.messages[0]).toContain('"A (2)"');
  });

  it('still overwrites on replay when the same name was not changed by the other tab', async () => {
    let puts = 0;
    const h = harness(loaded([A], 'r0'), (method, payload) => {
      if (method === 'GET') return ok([A, B], 'r1');
      puts += 1;
      return puts === 1 ? conflict : ok(payload?.scenarios ?? [], 'r2');
    });
    await runWrite(h.context, { kind: 'save', name: 'A', overrides: { x: 2 } });
    expect(h.calls[2]?.[1]).toMatchObject({
      scenarios: [{ name: 'A', overrides: { x: 2 } }, B],
    });
    expect(h.messages).toEqual([null]);
  });

  it('gives up with a message after a second 412', async () => {
    const h = harness(loaded([], 'missing'), (method) =>
      method === 'GET' ? ok([A], 'r1') : conflict,
    );
    await runWrite(h.context, { kind: 'save', name: 'B', overrides: {} });
    expect(h.messages).toEqual([CHANGED_AGAIN_MESSAGE]);
  });

  it('says so when the first load has not finished, and sends nothing', async () => {
    const h = harness({ id: '', list: [], revision: '', unreadable: null }, () => ok([], 'x'));
    await runWrite(h.context, { kind: 'save', name: 'A', overrides: {} });
    expect(h.calls).toEqual([]);
    expect(h.messages).toEqual([NOT_LOADED_MESSAGE]);
  });

  it('does not save over an unreadable file', async () => {
    const h = harness(loaded([], 'bad', 'cannot read'), () => ok([], 'x'));
    await runWrite(h.context, { kind: 'save', name: 'A', overrides: {} });
    expect(h.calls).toEqual([]);
    expect(h.messages).toEqual(['cannot read']);
  });

  it('does not confirm a result for a component that is no longer selected', async () => {
    const h = harness(
      loaded([], 'missing'),
      () => ok([A], 'r1'),
      () => false,
    );
    await runWrite(h.context, { kind: 'save', name: 'A', overrides: { x: 1 } });
    expect(h.state().revision).toBe('missing');
  });
});

describe('scenario move-aside sync', () => {
  it('confirms the fresh empty state after success', async () => {
    const h = harness(loaded([], 'bad', 'cannot read'), () => ok([], 'missing'));
    await runMoveAside(h.context);
    expect(h.calls[0]?.[1]).toMatchObject({ revision: 'bad', moveAside: true });
    expect(h.state()).toMatchObject({ revision: 'missing', unreadable: null });
  });

  it('reloads on a 412 instead of storing an empty revision', async () => {
    const h = harness(loaded([], 'bad', 'cannot read'), (method) =>
      method === 'GET' ? ok([A], 'r9') : conflict,
    );
    await runMoveAside(h.context);
    expect(h.state()).toMatchObject({ revision: 'r9', list: [A] });
    expect(h.messages).toEqual([CHANGED_MESSAGE]);
  });

  it('does nothing when the file is readable', async () => {
    const h = harness(loaded([A], 'r1'), () => ok([], 'x'));
    await runMoveAside(h.context);
    expect(h.calls).toEqual([]);
  });
});

describe('serial queue', () => {
  it('runs jobs in order, one at a time, even after a failure', async () => {
    const enqueue = createSerialQueue();
    const log: string[] = [];
    const slow = enqueue(async () => {
      log.push('a:start');
      await new Promise((done) => setTimeout(done, 10));
      log.push('a:end');
      throw new Error('boom');
    });
    const next = enqueue(async () => {
      log.push('b');
    });
    await expect(slow).rejects.toThrow('boom');
    await next;
    expect(log).toEqual(['a:start', 'a:end', 'b']);
  });
});
