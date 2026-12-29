import { send } from '../platform/messaging.js';
import { isMusicMessage } from '../platform/music.js';
import { setMusic } from '../platform/player.js';
import { whenAllClose } from '../platform/presence.js';

/** The hidden page that sounds: it only obeys the background, and tells it when the last page of Compaz closes. */
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (!isMusicMessage(message)) return;
  const done = setMusic(message.music);
  // Silence is confirmed once it faded out; sound does not make anyone wait.
  if (message.music) {
    done.catch((err: unknown) => console.warn('[compaz] music', err));
    // The background may be asleep by then: this wakes it, and it decides again.
    void whenAllClose(() => void send({ type: 'getSnapshot' }));
    reply(true);
    return;
  }
  void done.finally(() => reply(true));
  return true;
});
