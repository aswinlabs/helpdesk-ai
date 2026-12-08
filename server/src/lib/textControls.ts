// Preserve ordinary layout and script joiners while removing terminal and bidi controls.
export const UNSAFE_TEXT_CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B\u2060\uFEFF\p{Bidi_Control}]/gu;

export function hasUnsafeTextControls(text: string): boolean {
  return text.search(UNSAFE_TEXT_CONTROLS) !== -1;
}

export function hasVisibleText(text: string): boolean {
  return /[^\p{White_Space}\p{Cf}\p{Variation_Selector}]/u.test(text);
}
