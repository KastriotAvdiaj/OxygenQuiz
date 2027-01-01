/** "Ben is typing…", in the lobby chat and between friends. Nobody says they stopped: it lapses. */

/** While someone types they say so at most this often… */
export const TYPING_EVERY_MS = 2000;
/** …and are shown as typing until this long after the last time: one late ping doesn't blink. */
export const TYPING_LAPSE_MS = 3500;
