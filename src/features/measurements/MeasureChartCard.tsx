import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Measurement } from '@/db/schema';
import { formatChange } from '@/features/profile/model';
import { formatNum, formatShortDay } from '@/lib/format';
import { Segmented } from '@/ui/form';
import { LineChart } from '@/ui/line-chart';
import { AppText, Card } from '@/ui/primitives';

import { changesSinceFirst, measureChart, measureKeys, type MeasureKey } from './model';

/**
 * The change of each measurement since the first one, and a chart of one of them. Tapping
 * the chart shows a point's day and value; the full list is the log below.
 */
export function MeasureChartCard({ rows }: { rows: Measurement[] }) {
  const { t, i18n } = useTranslation();
  const changes = changesSinceFirst(rows);
  // A change exists exactly when the measurement was taken twice, which a chart needs too.
  const keys = measureKeys.filter((key) => changes[key] != null);
  const [chosen, setChosen] = useState<MeasureKey>('waistCm');
  const [picked, setPicked] = useState<string | null>(null);
  const key = keys.includes(chosen) ? chosen : keys[0];
  const chart = key ? measureChart(rows, key) : null;
  if (!key || !chart) return null;

  const points = chart.points;
  const pickedIndex = points.findIndex((p) => p.localDate === picked);
  const index = pickedIndex >= 0 ? pickedIndex : points.length - 1;
  const current = points[index];
  const first = points[0];
  const last = points[points.length - 1];
  const cm = (value: number) => formatNum(value, 1);
  const day = (date: string) => formatShortDay(date, i18n.language);
  const values = points.map((p) => p.value);

  return (
    <Card>
      <AppText variant="caption">{t('measurements.changesTitle')}</AppText>
      {keys.map((k) => (
        <AppText key={k} testID={`change-${k}`}>
          {t(`measurements.change.${k}`, { change: formatChange(changes[k]!) })}
        </AppText>
      ))}
      {keys.length > 1 ? (
        <Segmented
          options={keys.map((k) => ({ value: k, label: t(`measurements.names.${k}`) }))}
          value={key}
          onChange={(k) => {
            setChosen(k);
            setPicked(null);
          }}
        />
      ) : null}
      <LineChart
        testID="measure-chart"
        points={points}
        grid={chart.ticks.map((tick, i) => ({
          y: i / (chart.ticks.length - 1),
          label: cm(tick),
        }))}
        selected={index}
        onSelect={(i) => setPicked(points[i]?.localDate ?? null)}
        accessibilityLabel={t('measurements.chartLabel', {
          name: t(`measurements.names.${key}`).toLowerCase(),
          first: cm(first.value),
          firstDay: day(first.localDate),
          last: cm(last.value),
          lastDay: day(last.localDate),
          min: cm(Math.min(...values)),
          max: cm(Math.max(...values)),
        })}
      />
      <AppText variant="caption" accessibilityLiveRegion="polite">
        {t('measurements.point', { day: day(current.localDate), value: cm(current.value) })}
      </AppText>
    </Card>
  );
}
