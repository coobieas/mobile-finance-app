import { createContext, useContext, useState, type ReactNode } from 'react';

import { createOffClient, type OffClient } from '@/services/off/client';

const OffContext = createContext<OffClient | null>(null);

/** Supplies the Open Food Facts client; tests pass a fake one. */
export function OffProvider({ client, children }: { client?: OffClient; children: ReactNode }) {
  const [value] = useState(() => client ?? createOffClient());
  return <OffContext.Provider value={value}>{children}</OffContext.Provider>;
}

export function useOffClient(): OffClient {
  const client = useContext(OffContext);
  if (!client) throw new Error('useOffClient must be used inside OffProvider');
  return client;
}
