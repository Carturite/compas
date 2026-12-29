import type { Tried } from '../core/gifts.js';
import { send } from './messaging.js';

const told = new Set<Tried>();

/** Says that something only this page sees was used. Once per visit is enough: it adds only the first time ever. */
export function tried(what: Tried): void {
  if (told.has(what)) return;
  told.add(what);
  void send({ type: 'tried', what }).catch(() => told.delete(what));
}
