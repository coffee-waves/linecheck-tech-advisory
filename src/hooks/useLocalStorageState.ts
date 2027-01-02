import { useState, useEffect, useCallback } from 'react';

export function useLocalStorageState<T>(key: string, initialValue: T) {
  const [state, setState] = useState<T>(() => {
    if (typeof window === 'undefined') return initialValue;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw !== null) {
        return JSON.parse(raw) as T;
      }
    } catch {
      // Fallback to initial value on corrupted JSON
    }
    return initialValue;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Ignore quota errors gracefully
    }
  }, [key, state]);

  const reset = useCallback(() => {
    setState(initialValue);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }, [key, initialValue]);

  return [state, setState, reset] as const;
}
