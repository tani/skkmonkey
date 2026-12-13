type Field = HTMLInputElement | HTMLTextAreaElement;

export function exceedsLimit(field: Field, text: string): boolean {
  const selected = (field.selectionEnd ?? 0) - (field.selectionStart ?? 0);
  // HTML maxlength counts UTF-16 code units. Never truncate a candidate or a surrogate pair.
  return field.maxLength >= 0 && field.value.length - selected + text.length > field.maxLength;
}

export function insertInput(editor: Field, text: string): boolean {
  const start = editor.selectionStart ?? 0;
  const end = editor.selectionEnd ?? start;
  const next = editor.value.slice(0, start) + text + editor.value.slice(end);
  // insertText operates on focus. A beforeinput handler may have moved it.
  // A native edit participates in undo, dirty tracking and change-on-blur.
  if (exceedsLimit(editor, text)) return false;
  if (!editor.matches(':focus')) {
    // Script-driven blur has already detached the native edit target.
    // Never run a document command against the newly focused control.
    editor.setRangeText(text, start, end, 'end');
    editor.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertText',
        data: text,
      }),
    );
    if (editor.value !== next) return false;
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return editor.ownerDocument.execCommand('insertText', false, text) && editor.value === next;
}
