import { render, screen } from '@testing-library/react-native';
import { ThemeProvider } from 'expo-router';
import type { ReactElement } from 'react';

import '@/i18n';
import { Field, Segmented } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { MacroProgress } from '@/ui/progress';
import { colorsFor, lightTheme } from '@/ui/theme';

const renderUi = (ui: ReactElement) =>
  render(<ThemeProvider value={lightTheme}>{ui}</ThemeProvider>);

describe('accessibility of shared components', () => {
  it('marks section titles as headers and keeps their words readable', async () => {
    await renderUi(<SectionTitle>Мои продукты</SectionTitle>);
    const title = screen.getByRole('header');
    expect(title).toHaveTextContent('Мои продукты'); // shown in capitals by style only
  });

  it('reads a field error after its label', async () => {
    await renderUi(<Field label="Вес, г" value="" error="Проверьте вес." />);
    expect(screen.getByLabelText('Вес, г').props.accessibilityHint).toBe('Проверьте вес.');
  });

  it('groups segmented options', async () => {
    await renderUi(
      <Segmented
        options={[
          { value: 'a', label: 'Первый' },
          { value: 'b', label: 'Второй' },
        ]}
        value="a"
        onChange={() => {}}
      />,
    );
    // The group itself is not focusable, so it is checked in the rendered tree.
    expect(JSON.stringify(screen.toJSON())).toContain('"accessibilityRole":"radiogroup"');
    expect(screen.getByRole('radio', { name: 'Первый' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
  });

  it('reads macro progress as one sentence', async () => {
    await renderUi(<MacroProgress label="Белки" eaten={95.4} target={120} color="#000" />);
    expect(screen.getByLabelText('Белки: 95 из 120 г')).toBeTruthy();
  });
});

/** Channels 0–255 and alpha of a #rrggbb, rgb() or rgba() color. */
function parseColor(color: string): [number, number, number, number] {
  if (color.startsWith('#')) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    return [r, g, b, 1];
  }
  const [r, g, b, a = 1] = color.match(/[\d.]+/g)!.map(Number);
  return [r, g, b, a];
}

/** A translucent color as it looks over an opaque one, as rgb(). */
function over(top: string, under: string): string {
  const [r, g, b, alpha] = parseColor(top);
  const base = parseColor(under);
  const mix = [r, g, b].map((v, i) => Math.round(base[i] * (1 - alpha) + v * alpha));
  return `rgb(${mix.join(', ')})`;
}

/** WCAG contrast ratio of two opaque colors. */
function contrast(a: string, b: string): number {
  const luminance = (color: string) => {
    const [r, g, bl] = parseColor(color)
      .slice(0, 3)
      .map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  const ratio = (hi + 0.05) / (lo + 0.05);
  if (!Number.isFinite(ratio)) throw new Error(`Cannot compare ${a} and ${b}`);
  return ratio;
}

describe('theme contrast', () => {
  it.each([false, true])('keeps text readable (dark mode: %s)', (dark) => {
    const all = colorsFor(dark);
    const c = (key: keyof typeof all) => String(all[key]);
    // Which inks are drawn on which surface: grey controls (secondary buttons, segmented
    // options) carry only text, muted and primary.
    const pairs = [
      [c('background'), ['text', 'muted', 'danger', 'warning', 'primary']],
      [c('card'), ['text', 'muted', 'danger', 'warning', 'primary']],
      [over(c('track'), c('background')), ['text', 'muted', 'primary']],
      // Calendar days with entries: kcal over the norm in warning.
      [over(c('track'), c('card')), ['text', 'muted', 'primary', 'warning']],
    ] as const;
    for (const [surface, inks] of pairs) {
      for (const ink of inks) {
        const ratio = contrast(c(ink), surface);
        if (ratio < 4.5) throw new Error(`${ink} on ${surface}: ${ratio.toFixed(2)}`);
      }
    }
    expect(contrast(c('onPrimary'), c('primary'))).toBeGreaterThanOrEqual(4.5);
  });
});
