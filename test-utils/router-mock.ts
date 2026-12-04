/**
 * Replacement for the navigation parts of expo-router in screen tests.
 * Use with: jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());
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
      canGoBack: jest.fn(() => false),
    },
    useLocalSearchParams: jest.fn(() => ({})),
    Redirect: ({ href }: { href: string }) => createElement(Text, null, `redirect:${href}`),
  };
}
