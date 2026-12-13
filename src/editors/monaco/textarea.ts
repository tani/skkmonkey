// Monaco consumes this hidden buffer and owns its undo history. A native
// insertText command here would edit the buffer as a standalone textarea.
export function insertTextarea(element: HTMLElement, text: string): boolean {
  if (!(element instanceof HTMLTextAreaElement)) return false;
  element.setRangeText(text, element.selectionStart, element.selectionEnd, 'end');
  element.dispatchEvent(
    new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: text }),
  );
  return true;
}
