import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';

import DiaryScreen from '@/app/index';
import NoteScreen from '@/app/note';
import { NOTE_MAX, validateNote } from '@/features/notes/model';
import { toLocalDate } from '@/lib/local-date';
import { getNote, listNotesBetween, setNote } from '@/repositories/notes';
import { saveProfile } from '@/repositories/profile';
import type { Db } from '@/repositories/types';

import { renderWithApp, TEST_USER } from '../test-utils/render';
import { resetRouterMock } from '../test-utils/router-mock';
import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-router', () => require('../test-utils/router-mock').routerMock());

const params = useLocalSearchParams as jest.Mock;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 9, minute));
const DAY = '2026-11-20';
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  jest.clearAllMocks();
  resetRouterMock();
});

describe('note model', () => {
  it('trims the text, treats an empty note as none and limits the length', () => {
    expect(validateNote('  Болела голова \n')).toEqual({ value: 'Болела голова' });
    expect(validateNote(' \n ')).toEqual({ value: null });
    expect(validateNote('а'.repeat(NOTE_MAX))).toEqual({ value: 'а'.repeat(NOTE_MAX) });
    expect(validateNote('а'.repeat(NOTE_MAX + 1))).toEqual({ error: 'too_long' });
  });
});

describe('notes repository', () => {
  it('keeps one note per day, replaces and removes it', async () => {
    await setNote(db, 'u', '2026-12-01', 'Первая', at(0));
    await setNote(db, 'u', '2026-12-03', 'Черновик', at(1));
    await setNote(db, 'u', '2026-12-03', 'Праздник', at(2));
    await setNote(db, 'other', '2026-12-03', 'Чужая', at(3));

    expect(await getNote(db, 'u', '2026-12-03')).toMatchObject({ text: 'Праздник' });
    expect(
      (await listNotesBetween(db, 'u', '2026-12-01', '2026-12-03')).map((n) => n.text),
    ).toEqual(['Первая', 'Праздник']);

    await setNote(db, 'u', '2026-12-03', null, at(4));
    expect(await getNote(db, 'u', '2026-12-03')).toBeNull();
    // Removing a note that is not there changes nothing.
    await setNote(db, 'u', '2026-12-02', null, at(5));
    expect(await listNotesBetween(db, 'u', '2026-12-01', '2026-12-03')).toHaveLength(1);
  });
});

describe('note on the diary', () => {
  const today = toLocalDate();

  beforeEach(async () => {
    await saveProfile(db, {
      userId: TEST_USER,
      sex: 'female',
      birthDate: '1990-01-01',
      heightCm: 168,
      activityLevel: 'light',
      goal: 'maintain',
      targetKcal: 1900,
      proteinG: 100,
      fatG: 60,
      carbsG: 230,
      macrosCustom: false,
    });
  });

  it('offers to add a note to the open day', async () => {
    await renderWithApp(<DiaryScreen />, db);
    await fireEvent.press(await screen.findByText('Добавить заметку'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/note', params: { date: today } });
  });

  it('shows the day’s note and opens it for editing', async () => {
    await setNote(db, TEST_USER, today, 'Праздник у друзей, ели торт');
    await renderWithApp(<DiaryScreen />, db);

    const card = await screen.findByRole('button', {
      name: 'Изменить заметку: Праздник у друзей, ели торт',
    });
    expect(screen.getByText('Заметка к дню')).toBeTruthy();
    expect(screen.queryByText('Добавить заметку')).toBeNull();
    await fireEvent.press(card);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/note', params: { date: today } });
  });
});

describe('NoteScreen', () => {
  it('writes a new note to the given day', async () => {
    params.mockReturnValue({ date: DAY });
    await renderWithApp(<NoteScreen />, db);

    const field = await screen.findByLabelText(/^Заметка за 20 ноября/);
    expect(screen.queryByText('Удалить заметку')).toBeNull();
    await fireEvent.changeText(field, '  Плохо спала, много кофе  ');
    expect(screen.getByText('23 из 1000 знаков')).toBeTruthy();
    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect((await getNote(db, TEST_USER, DAY))?.text).toBe('Плохо спала, много кофе');
  });

  it('will not save a note that is too long', async () => {
    params.mockReturnValue({ date: DAY });
    await renderWithApp(<NoteScreen />, db);

    await fireEvent.changeText(
      await screen.findByLabelText(/^Заметка за/),
      'а'.repeat(NOTE_MAX + 5),
    );
    expect(screen.getByText('Заметка длиннее 1000 знаков, сократите её.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Сохранить'));
    expect(router.back).not.toHaveBeenCalled();
    expect(await getNote(db, TEST_USER, DAY)).toBeNull();
  });

  it('edits a note, and deletes it after asking', async () => {
    await setNote(db, TEST_USER, DAY, 'Тренировка');
    params.mockReturnValue({ date: DAY });
    const alert = jest.spyOn(Alert, 'alert');
    await renderWithApp(<NoteScreen />, db);

    const field = await screen.findByLabelText(/^Заметка за/);
    expect(field.props.value).toBe('Тренировка');
    await fireEvent.changeText(field, 'Тренировка и баня');
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect((await getNote(db, TEST_USER, DAY))?.text).toBe('Тренировка и баня');

    await fireEvent.press(screen.getByText('Удалить заметку'));
    expect(alert.mock.calls[0][0]).toBe('Удалить заметку?');
    alert.mock.calls[0][2]![1].onPress!();
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(2));
    expect(await getNote(db, TEST_USER, DAY)).toBeNull();
  });

  it('removes the note when its text is cleared', async () => {
    await setNote(db, TEST_USER, DAY, 'Лишнее');
    params.mockReturnValue({ date: DAY });
    await renderWithApp(<NoteScreen />, db);

    await fireEvent.changeText(await screen.findByLabelText(/^Заметка за/), '   ');
    await fireEvent.press(screen.getByText('Сохранить'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(await getNote(db, TEST_USER, DAY)).toBeNull();
  });
});
