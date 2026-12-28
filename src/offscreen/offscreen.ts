import { isMusicMessage } from '../platform/music.js';
import { setMusic } from '../platform/player.js';

/** The hidden page that sounds: it only obeys the background. */
chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  if (!isMusicMessage(message)) return;
  const done = setMusic(message.music);
  // Silence is confirmed once it faded out; sound does not make anyone wait.
  if (message.music) {
    done.catch((err: unknown) => console.warn('[compaz] music', err));
    reply(true);
    return;
  }
  void done.finally(() => reply(true));
  return true;
});
