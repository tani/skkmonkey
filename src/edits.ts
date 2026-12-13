import type { Learning } from './engine.ts';

// Slate may acknowledge several keystrokes after the first paste. Keep each
// commit's learning tied to the exact text that eventually reaches the model.
export class Edits {
  private readonly parts: { text: string; learning?: Learning[] }[] = [];

  append(text: string, learning?: Learning, nested?: Learning[]): void {
    if (text)
      this.parts.push({ text, learning: learning ? [...(nested ?? []), learning] : nested });
  }

  get text(): string {
    return this.parts.map((part) => part.text).join('');
  }

  backspace(): void {
    const last = this.parts.at(-1);
    if (!last) return;
    const chars = Array.from(last.text);
    chars.pop();
    if (!chars.length) this.parts.pop();
    else {
      last.text = chars.join('');
      last.learning = undefined;
    }
  }

  accept(learn: (key: string, text: string) => void): void {
    for (const { learning } of this.parts) {
      for (const entry of learning ?? []) learn(entry.key, entry.text);
    }
    this.parts.length = 0;
  }
}
