import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import DiarySearchScreen from '@/app/diary-search';
import type { Meal } from '@/db/schema';
import { addEntry, deleteEntry, searchEntries } from '@/repositories/diary';
import { searchNotes, setNote } from '@/repositories/notes';
import type { Db } from '@/repositories/types';
import { useSession } from '@/stores/session';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  resetRouterMock();
});

function add(
  localDate: string,
  name: string,
  { meal = 'breakfast', grams = 150, userId = TEST_USER, hour = 9 } = {} as {
    meal?: Meal;
    grams?: number | null;
    userId?: string;
    hour?: number;
  },
) {
  return addEntry(db, {
    userId,
    localDate,
    eatenAt: `${localDate}T${String(hour).padStart(2, '0')}:00:00.000Z`,
    meal,
    foodRef: null,
    name,
    grams,
    kcal: 330,
    protein: 20,
    fat: 10,
    carbs: 30,
    method: 'manual',
  });
}

describe('searchEntries', () => {
  it('finds names whatever their case or ё, newest day first, by every word', async () => {
    await add('2026-11-20', 'Сырники со сметаной');
    await add('2026-12-01', 'СЫРНИКИ');
    await add('2026-12-01', 'сырники с мёдом', { hour: 7 });
    await add('2026-12-02', 'Мёд');
    await add('2026-12-03', 'Овсянка');
    await add('2026-12-04', 'Сырники', { userId: 'someone-else' });
    const gone = await add('2026-12-05', 'Сырники');
    await deleteEntry(db, gone.id);

    const names = async (query: string) =>
      (await searchEntries(db, TEST_USER, query)).entries.map((e) => [e.localDate, e.name]);
    expect(await names('  сЫрники ')).toEqual([
      ['2026-12-01', 'СЫРНИКИ'],
      ['2026-12-01', 'сырники с мёдом'],
      ['2026-11-20', 'Сырники со сметаной'],
    ]);
    expect(await names('мед')).toEqual([
      ['2026-12-02', 'Мёд'],
      ['2026-12-01', 'сырники с мёдом'],
    ]);
    expect(await names('сметана сырник')).toEqual([]);
    expect(await names('сметаной сырник')).toEqual([['2026-11-20', 'Сырники со сметаной']]);
    expect(await names('   ')).toEqual([]);
  });

  it('returns the newest ones up to the limit and says there were more', async () => {
    for (let day = 1; day <= 5; day++) await add(`2026-12-0${day}`, 'Кефир');
    const { entries, more } = await searchEntries(db, TEST_USER, 'кефир', 3);
    expect(entries.map((e) => e.localDate)).toEqual(['2026-12-05', '2026-12-04', '2026-12-03']);
    expect(more).toBe(true);
    expect((await searchEntries(db, TEST_USER, 'кефир', 5)).more).toBe(false);
  });
});

describe('DiarySearchScreen', () => {
  const search = async (text: string) => {
    await fireEvent.changeText(screen.getByLabelText('Что найти в дневнике'), text);
    await fireEvent.press(screen.getByRole('button', { name: 'Найти' }));
  };

  it('lists matching entries with their day and meal, and opens one', async () => {
    const older = await add('2025-03-08', 'Торт Наполеон', { meal: 'snack', grams: 120 });
    await add('2026-12-01', 'Торт Наполеон', { meal: 'dinner', grams: null });
    await add('2026-12-02', 'Борщ', { meal: 'lunch' });
    await renderWithApp(<DiarySearchScreen />, db);
    expect(screen.getByRole('button', { name: 'Найти' })).toBeDisabled();

    await search('торт');
    expect(await screen.findByText('Найдено записей: 2')).toBeTruthy();
    expect(screen.queryByText('Борщ')).toBeNull();
    expect(screen.getByText(/^1 декабря, .* · Ужин$/)).toBeTruthy();
    expect(screen.getByText('330 ккал')).toBeTruthy();
    // A day of another year shows the year.
    expect(screen.getByText(/^8 марта 2025 г\., .* · Перекус$/)).toBeTruthy();
    expect(screen.getByText('120 г · 330 ккал')).toBeTruthy();

    await fireEvent.press(screen.getByText(/^8 марта 2025/));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/entry/[id]', params: { id: older.id } });
  });

  it('says when nothing is found', async () => {
    await add('2026-12-02', 'Борщ', { meal: 'lunch' });
    await renderWithApp(<DiarySearchScreen />, db);
    await fireEvent.changeText(screen.getByLabelText('Что найти в дневнике'), 'пицца');
    await fireEvent(screen.getByLabelText('Что найти в дневнике'), 'submitEditing');
    expect(await screen.findByText('В дневнике нет записей и заметок «пицца».')).toBeTruthy();
  });
});

describe('searchNotes', () => {
  it('finds notes by every word whatever the case or ё, newest day first', async () => {
    await setNote(db, TEST_USER, '2026-11-20', 'Болела голова после ужина');
    await setNote(db, TEST_USER, '2026-12-01', 'Ёлка, гости. Голова не болела');
    await setNote(db, TEST_USER, '2026-12-02', 'Тренировка');
    await setNote(db, 'someone-else', '2026-12-03', 'Голова болела');
    await setNote(db, TEST_USER, '2026-12-04', 'Болела голова');
    await setNote(db, TEST_USER, '2026-12-04', null); // removed

    const days = async (query: string) =>
      (await searchNotes(db, TEST_USER, query)).notes.map((n) => n.localDate);
    expect(await days('голова болела')).toEqual(['2026-12-01', '2026-11-20']);
    expect(await days('ЕЛКА')).toEqual(['2026-12-01']);
    expect(await days('  ')).toEqual([]);
    expect(await searchNotes(db, TEST_USER, 'голова', 1)).toMatchObject({ more: true });
  });
});

describe('DiarySearchScreen with notes', () => {
  beforeEach(() => useSession.setState({ selectedDate: null }));
  afterEach(() => useSession.setState({ selectedDate: null }));

  it("lists matching notes apart from entries and opens the note's day", async () => {
    await add('2026-12-01', 'Торт Наполеон', { meal: 'dinner' });
    await setNote(db, TEST_USER, '2026-11-28', 'День рождения, торт и шампанское');
    await renderWithApp(<DiarySearchScreen />, db);

    await fireEvent.changeText(screen.getByLabelText('Что найти в дневнике'), 'торт');
    await fireEvent.press(screen.getByRole('button', { name: 'Найти' }));
    expect(await screen.findByText('Найдено записей: 1')).toBeTruthy();
    expect(screen.getByText('Найдено заметок: 1')).toBeTruthy();
    expect(screen.getByText('Записи')).toBeTruthy();
    expect(screen.getByText('Заметки к дням')).toBeTruthy();

    await fireEvent.press(screen.getByText('День рождения, торт и шампанское'));
    expect(useSession.getState().selectedDate).toBe('2026-11-28');
    expect(router.dismissTo).toHaveBeenCalledWith('/');
  });

  it('shows notes alone without section titles', async () => {
    await setNote(db, TEST_USER, '2026-11-28', 'Отравление, ел мало');
    await renderWithApp(<DiarySearchScreen />, db);
    await fireEvent.changeText(screen.getByLabelText('Что найти в дневнике'), 'отравление');
    await fireEvent.press(screen.getByRole('button', { name: 'Найти' }));
    expect(await screen.findByText('Найдено заметок: 1')).toBeTruthy();
    expect(screen.queryByText('Заметки к дням')).toBeNull();
    expect(screen.queryByText(/Найдено записей/)).toBeNull();
  });
});
