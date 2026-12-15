import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api_client.js';

export const Workspace = createContext(null);

export function useQuery(path, revision = 0) {
  const { onError } = useContext(Workspace);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    api(path, { signal }).then(data => {
      if (!signal.aborted) setResult({ path, revision, data });
    }).catch(error => {
      if (!signal.aborted) onError(error);
    });
    return () => controller.abort();
  }, [path, revision, onError]);
  return result?.path === path && result.revision === revision ? result.data : null;
}
