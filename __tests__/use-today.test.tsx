import { act, render, screen } from '@testing-library/react-native';
import { AppState, Text } from 'react-native';

import { msUntilNextDay, useToday } from '@/lib/use-today';

function Today() {
  return <Text testID="today">{useToday()}</Text>;
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('msUntilNextDay', () => {
  it('counts to one second past the next local midnight', () => {
    expect(msUntilNextDay(new Date(2026, 11, 3, 23, 59, 0))).toBe(61_000);
    expect(msUntilNextDay(new Date(2026, 11, 31, 0, 0, 0))).toBe(86_401_000);
  });
});

describe('useToday', () => {
  it('moves to the next day at midnight', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 23, 59, 50) });
    await render(<Today />);
    expect(screen.getByTestId('today')).toHaveTextContent('2026-12-03');
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(screen.getByTestId('today')).toHaveTextContent('2026-12-04');
  });

  it('checks the date again when the app comes back to the foreground', async () => {
    let listener: (state: string) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, cb) => {
      listener = cb as (state: string) => void;
      return { remove: jest.fn() } as never;
    });
    jest.useFakeTimers({ now: new Date(2026, 11, 3, 22, 0) });
    await render(<Today />);
    expect(screen.getByTestId('today')).toHaveTextContent('2026-12-03');

    // The phone slept through the night; timers did not run.
    jest.setSystemTime(new Date(2026, 11, 4, 8, 0));
    await act(async () => listener('active'));
    expect(screen.getByTestId('today')).toHaveTextContent('2026-12-04');
  });
});
