import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

import { pickBackupText, shareBackupFile } from '@/services/backup/files';
import { shareCsvFile } from '@/services/share-file';

const mockFiles: Record<string, { created?: object; text?: string }> = {};

jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    create(options: object) {
      mockFiles[this.uri] = { created: options };
    }
    async write(text: string) {
      mockFiles[this.uri] = { ...mockFiles[this.uri], text };
    }
    async text() {
      return mockFiles[this.uri]?.text ?? '';
    }
  }
  return { File, Paths: { cache: { uri: 'file:///cache' } } };
});
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

const picker = DocumentPicker as jest.Mocked<typeof DocumentPicker>;

beforeEach(() => {
  for (const key of Object.keys(mockFiles)) delete mockFiles[key];
  jest.clearAllMocks();
});

describe('backup files', () => {
  it('writes the copy to the cache and shares it as JSON', async () => {
    await shareBackupFile('{"app":"calorie-diary"}', 'calorie-diary-2026-12-03.json', 'Сохранить');
    const uri = 'file:///cache/calorie-diary-2026-12-03.json';
    expect(mockFiles[uri]).toEqual({
      created: { overwrite: true },
      text: '{"app":"calorie-diary"}',
    });
    expect(Sharing.shareAsync).toHaveBeenCalledWith(uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: 'Сохранить',
    });
  });

  it('shares a table as CSV', async () => {
    await shareCsvFile('\uFEFFДата\r\n', 'calorie-diary-days.csv', 'Сохранить таблицу');
    const uri = 'file:///cache/calorie-diary-days.csv';
    expect(mockFiles[uri]?.text).toBe('\uFEFFДата\r\n');
    expect(Sharing.shareAsync).toHaveBeenCalledWith(uri, {
      mimeType: 'text/csv',
      UTI: 'public.comma-separated-values-text',
      dialogTitle: 'Сохранить таблицу',
    });
  });

  it('reads the picked file, or nothing when the picker is closed', async () => {
    mockFiles['file:///cache/picked.json'] = { text: '{"app":"calorie-diary"}' };
    picker.getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///cache/picked.json', name: 'picked.json', lastModified: 0 }],
    });
    await expect(pickBackupText()).resolves.toBe('{"app":"calorie-diary"}');
    expect(picker.getDocumentAsync).toHaveBeenCalledWith({
      type: '*/*',
      copyToCacheDirectory: true,
    });

    picker.getDocumentAsync.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickBackupText()).resolves.toBeNull();
  });
});
