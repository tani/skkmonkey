// Both the page and the registration field receive separate modifier keydowns.
export function skkKey(event: KeyboardEvent): string | null {
  if (event.isComposing || event.keyCode === 229) return null;
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(event.key)) return null;
  if (event.ctrlKey && !event.altKey && !event.metaKey) {
    if (event.shiftKey && event.code === 'Space') return 'toggle';
    const key = event.key.toLowerCase();
    if (!event.shiftKey && ['j', 'g', 'h'].includes(key)) return 'C-' + key;
  }
  if (event.ctrlKey || event.altKey || event.metaKey) return 'shortcut';
  return event.key;
}

export function consume(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
