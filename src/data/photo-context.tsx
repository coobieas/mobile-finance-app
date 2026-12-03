import { createContext, useContext, useState, type ReactNode } from 'react';

import { defaultPhotoClient, type PhotoClient } from '@/services/photo/client';

const PhotoContext = createContext<PhotoClient | null>(null);

/** Supplies the photo recognition client; tests pass a fake one. */
export function PhotoProvider({ client, children }: { client?: PhotoClient; children: ReactNode }) {
  const [value] = useState(() => client ?? defaultPhotoClient());
  return <PhotoContext.Provider value={value}>{children}</PhotoContext.Provider>;
}

export function usePhotoClient(): PhotoClient {
  const client = useContext(PhotoContext);
  if (!client) throw new Error('usePhotoClient must be used inside PhotoProvider');
  return client;
}
