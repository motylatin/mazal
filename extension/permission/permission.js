import { Msg } from '../lib/messages.js';

/**
 * The offscreen document that runs the camera cannot show Chrome's permission
 * prompt, and the popup closes as soon as the prompt steals focus. A normal
 * tab can ask; once granted, the permission covers the whole extension.
 */
const result = document.getElementById('result');

document.getElementById('allow').addEventListener('click', async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach((t) => t.stop());
    result.textContent = 'Camera allowed. Starting…';
    await chrome.runtime.sendMessage({ type: Msg.START });
    setTimeout(() => window.close(), 800);
  } catch (err) {
    result.textContent =
      err.name === 'NotAllowedError'
        ? 'Camera was blocked. Click the camera icon in the address bar to allow it, then try again.'
        : `Could not open the camera: ${err.message}`;
  }
});
