import {useSyncExternalStore} from 'react';

type SavedProperty = {code: string; title: string};
const storageKey = 'evaz:saved-properties';
const changeEvent = 'evaz:saved-properties-change';
const empty: SavedProperty[] = [];
let lastRaw: string | null = null;
let snapshot = empty;

function getSaved() {
 try {
  const raw = localStorage.getItem(storageKey);
  if (raw === lastRaw) return snapshot;
  lastRaw = raw;
  const stored: unknown = JSON.parse(raw ?? '[]');
  snapshot = Array.isArray(stored) ? stored.filter((item): item is SavedProperty =>
   typeof item?.code === 'string' && typeof item?.title === 'string') : empty;
 } catch {
  snapshot = empty;
 }
 return snapshot;
}

function subscribe(listener: () => void) {
 const onStorage = (event: StorageEvent) => {
  if (event.key === storageKey || event.key === null) listener();
 };
 window.addEventListener(changeEvent, listener);
 window.addEventListener('storage', onStorage);
 return () => {
  window.removeEventListener(changeEvent, listener);
  window.removeEventListener('storage', onStorage);
 };
}

export function useSavedProperties() {
 return useSyncExternalStore(subscribe, getSaved, () => empty);
}

export function toggleSavedProperty(property: SavedProperty) {
 const saved = getSaved();
 const exists = saved.some(item => item.code === property.code);
 const next = exists ? saved.filter(item => item.code !== property.code) : [property, ...saved];
 try {
  localStorage.setItem(storageKey, JSON.stringify(next));
 } catch {
  return false;
 }
 window.dispatchEvent(new Event(changeEvent));
 return true;
}
