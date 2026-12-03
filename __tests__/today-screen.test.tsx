import { render, screen } from '@testing-library/react-native';

import TodayScreen from '@/app/index';
import '@/i18n';

describe('TodayScreen', () => {
  it('shows the four meals', async () => {
    await render(<TodayScreen />);
    for (const label of ['Завтрак', 'Обед', 'Ужин', 'Перекус']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });
});
