import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { createProjectStore } from '../../domain/project-store';
import type { RecordNews } from '../../runtime/render-protocol';
import { newProject } from '../test-kit';
import type { Activity } from './projection-state';
import { createRecorder } from './record-runtime';
import { RecorderProvider } from './recorder-context';
import { RecordMark } from './RecordMark';

let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function setup() {
  const store = createProjectStore(newProject());
  const output = store.getState().project.projectionArrangement
    .outputDestinations[0]!.id as string;
  const projection = createStore<{
    activity: Readonly<Record<string, Activity>>;
  }>(() => ({ activity: { [output]: 'active' } }));
  let hear: (news: RecordNews) => void = () => undefined;
  const recorder = createRecorder({
    port: {
      start(_id, listener) {
        hear = listener;
      },
      stop: () => undefined,
    },
    api: {
      chooseRecordFile: () => Promise.resolve({ kind: 'chosen', id: 'r' }),
      writeRecord: () => Promise.resolve({ ok: true }),
      finishRecord: () => Promise.resolve({ ok: true }),
    },
    projection,
    names: () => ({ project: 'Show', output: 'Output 1' }),
    now: () => performance.now(),
    date: () => new Date(),
  });
  render(
    <RecorderProvider value={recorder}>
      <header>
        <RecordMark store={store} />
      </header>
    </RecorderProvider>,
  );
  return {
    recorder,
    output,
    started: async () => {
      await act(() => recorder.start(output));
      act(() => {
        hear({ type: 'record-started' });
      });
    },
  };
}

describe('the header’s recording mark', () => {
  it('shows nothing while nothing records', async () => {
    const { recorder, output } = setup();
    expect(screen.queryByRole('button')).toBeNull();
    await act(() => recorder.start(output));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the lit dot and the time while a recording runs', async () => {
    const { started } = setup();
    clock = 5000;
    await started();
    clock = 9000;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    const mark = screen.getByRole('button', {
      name: 'Recording Output 1. Click: show it in Map',
    });
    expect(mark).toHaveTextContent('0:00:04');
    expect(mark).toHaveAttribute(
      'data-tip',
      'Recording Output 1. Click: show it in Map',
    );
    expect(mark.querySelector('.record-dot.lit')).not.toBeNull();
  });

  it('asks Map to show the recorded output on a click', async () => {
    const { started, recorder, output } = setup();
    await started();
    fireEvent.click(screen.getByRole('button'));
    expect(recorder.getState().shown).toEqual({
      destinationId: output,
      ask: 1,
    });
  });
});
