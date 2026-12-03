import type {
  NotificationRequest,
  NotificationRequestInput,
  NotificationResponse,
} from 'expo-notifications';

/**
 * Replacement for expo-notifications in tests: scheduled notifications live in a list that a
 * test can read, permissions follow setNotificationPermission(), and the last tapped
 * notification is whatever setLastResponse() set.
 * Use with: jest.mock('expo-notifications', () =>
 *   require('../test-utils/notifications-mock').notificationsMock());
 * and call resetNotifications() in beforeEach.
 */
interface Permission {
  granted: boolean;
  canAskAgain: boolean;
}

const state = {
  permission: { granted: true, canAskAgain: true } as Permission,
  /** What requestPermissionsAsync turns the permission into. */
  afterRequest: { granted: true, canAskAgain: true } as Permission,
  scheduled: [] as NotificationRequestInput[],
  channels: [] as { id: string; name: string | null }[],
  lastResponse: null as NotificationResponse | null,
};

export const notifications = state;

export const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';

export function resetNotifications() {
  state.permission = { granted: true, canAskAgain: true };
  state.afterRequest = { granted: true, canAskAgain: true };
  state.scheduled = [];
  state.channels = [];
  state.lastResponse = null;
}

export function setNotificationPermission(
  permission: Permission,
  afterRequest: Permission = permission,
) {
  state.permission = permission;
  state.afterRequest = afterRequest;
}

/** A tap on a notification with this identifier and data. */
export function tapResponse(
  identifier: string,
  data: Record<string, unknown>,
  actionIdentifier = DEFAULT_ACTION,
): NotificationResponse {
  return {
    actionIdentifier,
    notification: {
      date: 0,
      request: {
        identifier,
        content: { title: null, subtitle: null, body: null, data, sound: null },
        trigger: null,
      } as unknown as NotificationRequest,
    },
  };
}

export function setLastResponse(response: NotificationResponse | null) {
  state.lastResponse = response;
}

const status = (p: Permission) => ({
  ...p,
  status: p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied',
  expires: 'never',
});

export function notificationsMock() {
  return {
    DEFAULT_ACTION_IDENTIFIER: DEFAULT_ACTION,
    AndroidImportance: { DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: jest.fn(async () => status(state.permission)),
    requestPermissionsAsync: jest.fn(async () => {
      if (state.permission.canAskAgain) state.permission = state.afterRequest;
      return status(state.permission);
    }),
    getAllScheduledNotificationsAsync: jest.fn(async () =>
      state.scheduled.map((request) => ({ ...request })),
    ),
    cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
      state.scheduled = state.scheduled.filter((request) => request.identifier !== id);
    }),
    scheduleNotificationAsync: jest.fn(async (request: NotificationRequestInput) => {
      const id = request.identifier ?? `id-${state.scheduled.length}`;
      state.scheduled = [
        ...state.scheduled.filter((r) => r.identifier !== id),
        { ...request, identifier: id },
      ];
      return id;
    }),
    setNotificationChannelAsync: jest.fn(async (id: string, channel: { name: string | null }) => {
      state.channels.push({ id, name: channel.name });
      return null;
    }),
    useLastNotificationResponse: jest.fn(() => state.lastResponse),
    clearLastNotificationResponse: jest.fn(() => {
      state.lastResponse = null;
    }),
  };
}
