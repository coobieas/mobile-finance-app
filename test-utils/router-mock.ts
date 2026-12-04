/**
 * Replacement for the navigation parts of expo-router in screen tests.
 * Use with: jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
 * and call resetRouterMock() in beforeEach, so no test inherits another's return values.
 */
export function routerMock() {
  const actual = jest.requireActual('expo-router');
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    ...actual,
    router: {
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      dismissTo: jest.fn(),
      dismissAll: jest.fn(),
      canGoBack: jest.fn(() => false),
    },
    useLocalSearchParams: jest.fn(() => ({})),
    Redirect: ({ href }: { href: string }) => createElement(Text, null, `redirect:${href}`),
  };
}

/** Clears calls and restores default return values (jest.clearAllMocks keeps the latter). */
export function resetRouterMock() {
  const { router, useLocalSearchParams } = jest.requireMock('expo-router');
  for (const fn of Object.values(router) as jest.Mock[]) fn.mockReset();
  router.canGoBack.mockReturnValue(false);
  useLocalSearchParams.mockReset().mockReturnValue({});
}
