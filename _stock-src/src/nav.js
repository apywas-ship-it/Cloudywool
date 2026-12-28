// Moving between screens, and whether the form on screen has unsaved typing.
export const form = { dirty: false };
export function go(hash) {
  form.dirty = false; // leaving after a save: nothing to lose
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
