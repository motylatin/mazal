/**
 * MediaPipe's wasm runtime prints routine startup notes (XNNPACK delegate,
 * "OpenGL error checking is disabled", graph acceleration defaults) through
 * console.warn, so Chrome lists them under the extension's Errors. This
 * drops just those informational lines; real errors (glog E/F lines and
 * anything else) still get through.
 */
const NOISE = [
  /^[IW]\d{4} \d{2}:\d{2}:\d{2}/, // glog info / warning lines: "W1203 12:57:42.70 ..."
  /^INFO: Created TensorFlow Lite/,
];

const isNoise = (args) => typeof args[0] === 'string' && NOISE.some((re) => re.test(args[0]));

for (const level of ['log', 'info', 'warn', 'debug']) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    if (!isNoise(args)) original(...args);
  };
}
