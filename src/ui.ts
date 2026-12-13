import type { Engine } from './engine.ts';
import type { Editor } from './editor.ts';
import { componentFor } from './component.ts';
import { InlinePreedit, topLayerContainer } from './inline-preedit.ts';

const labels = { ascii: 'A', hiragana: 'あ', katakana: 'ア', fullwidth: 'Ａ' };
const directPreeditDelay = 120;

export class UI {
  readonly host = document.createElement('div');
  readonly root: ShadowRoot;
  readonly panel: HTMLDivElement;
  readonly settings: HTMLDialogElement;
  onCancel = (): void => {};
  private lastEditor: Editor | null = null;
  private readonly inlinePreedit: InlinePreedit;
  private status = '';
  private modeNotice = false;
  private lastMode: Engine['mode'] = 'ascii';
  private modeTimer?: ReturnType<typeof setTimeout>;
  private statusTimer?: ReturnType<typeof setTimeout>;
  private directTimer?: ReturnType<typeof setTimeout>;
  private directPending = '';
  private showDirectPreedit = false;
  private refresh = (): void => {};
  constructor(private readonly onToggle: () => void) {
    this.host.style.cssText =
      'all:initial;font:14px/1.5 system-ui,sans-serif;color:#182331;color-scheme:light;position:fixed;inset:0;margin:0;border:0;padding:0;width:auto;height:auto;background:transparent;pointer-events:none;z-index:2147483647';
    this.root = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host{font:14px/1.5 system-ui,sans-serif;color:#182331;color-scheme:light}
      *{box-sizing:border-box}button,input,select{font:inherit}
      button{cursor:pointer;background:#eef3f8;border:1px solid #b6c5d6;border-radius:5px;padding:4px 9px;color:#182331}
      button:hover{background:#dce9f6}button:focus-visible{outline:2px solid #146cbd}
      .inline-preedit-mirror{position:fixed;top:0;left:0;visibility:hidden;overflow:hidden;
        border-style:solid;border-color:transparent;pointer-events:none}
      .panel{position:fixed;max-width:min(320px,calc(100vw - 16px));overflow:hidden;background:#fff;
        border:1px solid #9caec1;box-shadow:0 3px 16px #0002;border-radius:5px;padding:4px 6px;pointer-events:auto}
      .head{display:flex;gap:6px;align-items:center;min-width:0}.head button{flex:none;padding:0 4px;font-size:12px;line-height:20px}
      .preedit{font-size:14px;line-height:22px;white-space:pre;overflow:hidden}
      .candidates{margin-top:2px;display:flex;gap:3px;overflow-x:auto;scrollbar-width:none}
      .candidates::-webkit-scrollbar{display:none}.candidates button{flex:none;padding:0 5px;line-height:22px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.selected{background:#146cbd;color:white}
      .status{max-width:100%;font-size:12px;line-height:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .note{color:#536476;font-size:12px;margin-top:5px;max-width:480px}
      .backdrop::backdrop{background:#0005}.backdrop{color:inherit;font:inherit;background:transparent;position:fixed;inset:0;max-height:none;max-width:none;width:100%;height:100%;border:none;padding:0;pointer-events:auto;display:grid;place-items:center}
      .dialog{background:white;border-radius:10px;padding:24px;width:min(590px,95vw);max-height:90vh;overflow:auto}
      h2{margin:0 0 12px;font-size:20px}p{margin:10px 0}label{display:block;margin:12px 0}
      input[type=text]{width:100%;padding:8px;border:1px solid #9caec1;border-radius:5px}
      .registration{min-height:64px;margin-top:8px}
      .registration .panel{position:static;max-width:100%;box-shadow:none;border:0;padding:4px 0}
      .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}[hidden]{display:none!important}
    `;
    this.root.append(style);
    this.inlinePreedit = new InlinePreedit(this.root);
    this.panel = document.createElement('div');
    this.panel.className = 'panel';
    this.panel.hidden = true;
    this.panel.addEventListener('pointerdown', (e) => e.preventDefault());
    this.settings = document.createElement('dialog');
    this.settings.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.onCancel();
    });
    this.settings.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.onCancel();
      }
      if (e.key !== 'Tab') return;
      const focusable = Array.from(
        this.settings.querySelectorAll<HTMLElement>('input, select, .actions button'),
      );
      const index = focusable.findIndex((item) => item === this.root.activeElement);
      const next = index + (e.shiftKey ? -1 : 1);
      if (next < 0 || next >= focusable.length) {
        e.preventDefault();
        focusable.at(next < 0 ? -1 : 0)?.focus();
      }
    });
    this.settings.className = 'backdrop';
    this.settings.hidden = true;
    this.root.append(this.panel, this.settings);
    document.documentElement.append(this.host);
  }
  // A modal makes its siblings inert. Keep the whole IME inside the
  // top-layer owner and use viewport coordinates even in transformed dialogs.
  private mount(editor: Editor | null): void {
    const container = editor?.isConnected ? topLayerContainer(editor) : null;
    const parent = container ?? document.documentElement;
    if (this.host.parentElement !== parent) {
      this.host.popover = container ? 'manual' : null;
      parent.append(this.host);
    }
    if (
      container &&
      typeof this.host.showPopover === 'function' &&
      !this.host.matches(':popover-open')
    )
      this.host.showPopover();
  }
  clearMessage(): void {
    clearTimeout(this.statusTimer);
    this.status = '';
  }
  message(text: string): void {
    this.status = text;
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.status = '';
      this.refresh();
    }, 3500);
  }
  render(
    engine: Engine,
    editor: Editor | null,
    choose: (index: number) => void,
    recover?: () => void,
    toggle = this.onToggle,
  ): void {
    this.refresh = () => this.render(engine, editor, choose, recover, toggle);
    const registering = this.settings.contains(this.panel);
    if (this.settings.hidden) this.mount(editor);
    const focused = editor !== this.lastEditor;
    if (focused) this.clearMessage();
    this.lastEditor = editor;
    if (engine.mode !== this.lastMode || (focused && editor && engine.mode !== 'ascii')) {
      this.lastMode = engine.mode;
      this.modeNotice = true;
      clearTimeout(this.modeTimer);
      this.modeTimer = setTimeout(() => {
        this.modeNotice = false;
        this.refresh();
      }, 800);
    }
    this.renderInline(engine, editor);
    const direct = engine.phase === 'direct';
    if (engine.active) this.modeNotice = false;
    const canShow = !!editor && (this.settings.hidden || registering);
    const directPending =
      canShow && !registering && direct && engine.mode !== 'hiragana' ? engine.romaji.pending : '';
    if (directPending !== this.directPending) {
      this.directPending = directPending;
      clearTimeout(this.directTimer);
      if (!directPending) this.showDirectPreedit = false;
      else if (!this.showDirectPreedit) {
        // Give fast syllables time to complete before building and laying out a panel.
        this.directTimer = setTimeout(() => {
          this.showDirectPreedit = true;
          this.refresh();
        }, directPreeditDelay);
      }
    }
    const preeditText = direct && !registering && !this.showDirectPreedit ? '' : engine.preedit;
    const hidden =
      !canShow || !(registering || preeditText || this.modeNotice || this.status || recover);
    if (this.panel.hidden !== hidden) this.panel.hidden = hidden;
    if (!editor || hidden) return;
    this.panel.replaceChildren();
    const head = document.createElement('div');
    head.className = 'head';
    const badge = document.createElement('button');
    badge.addEventListener('click', toggle);
    if (registering) badge.tabIndex = -1;
    badge.textContent = 'SKK ' + labels[engine.mode];
    badge.title = 'Toggle SKK: Ctrl+Shift+Space';
    const preedit = document.createElement('span');
    preedit.className = 'preedit';
    preedit.textContent = preeditText;
    preedit.title = preeditText;
    preedit.setAttribute('aria-live', 'polite');
    head.append(badge, preedit);
    this.panel.append(head);
    if (engine.phase === 'candidate') {
      const candidates = document.createElement('div');
      candidates.className = 'candidates';
      const start = Math.floor(engine.index / 5) * 5;
      engine.candidates.slice(start, start + 5).forEach((candidate, offset) => {
        const button = document.createElement('button');
        if (registering) button.tabIndex = -1;
        button.textContent = `${offset + 1}. ${candidate.text}${engine.display(engine.okuri)}`;
        button.title = `${candidate.text}${engine.display(engine.okuri)}${candidate.annotation ? ' — ' + candidate.annotation : ''}`;
        button.classList.toggle('selected', start + offset === engine.index);
        button.setAttribute('aria-pressed', String(start + offset === engine.index));
        button.addEventListener('click', () => choose(start + offset));
        candidates.append(button);
      });
      this.panel.append(candidates);
      const selected = candidates.querySelector<HTMLElement>('.selected');
      if (selected)
        candidates.scrollLeft = Math.max(
          0,
          selected.offsetLeft -
            candidates.offsetLeft -
            (candidates.clientWidth - selected.offsetWidth) / 2,
        );
    }
    if (recover && !engine.active) {
      const restore = document.createElement('button');
      restore.textContent = '未反映の入力をここに復元';
      restore.addEventListener('click', recover);
      head.append(restore);
    }
    if (this.status) {
      // Notices share the preedit row so candidates never create a third row.
      const note = document.createElement('span');
      note.className = 'status';
      note.textContent = this.status;
      note.title = this.status;
      note.setAttribute('role', 'status');
      if (engine.active) head.append(note);
      else preedit.replaceWith(note);
    }
    preedit.scrollLeft = preedit.scrollWidth;
    if (registering) return;
    this.panel.style.left = '8px';
    const rect =
      this.inlinePreedit.measure(editor)?.caret ??
      (componentFor(editor)?.root ?? editor).getBoundingClientRect();
    this.panel.style.left =
      Math.max(8, Math.min(rect.left, innerWidth - this.panel.offsetWidth - 8)) + 'px';
    const height = this.panel.offsetHeight;
    const bottom = rect.bottom + 5;
    this.panel.style.top =
      Math.max(
        8,
        bottom + height < innerHeight
          ? bottom
          : Math.min(rect.top - height - 5, innerHeight - height - 8),
      ) + 'px';
  }
  renderInline(engine: Engine, editor: Editor | null): void {
    const directHiragana =
      this.settings.hidden && engine.phase === 'direct' && engine.mode === 'hiragana';
    this.inlinePreedit.render(editor, directHiragana ? engine.romaji.pending : '');
  }
  dialog(title: string): HTMLDivElement {
    this.settings.replaceChildren();
    if (!this.host.isConnected) this.mount(null);
    this.settings.hidden = false;
    this.inlinePreedit.render(null);
    this.panel.hidden = true;
    const dialog = document.createElement('div');
    dialog.className = 'dialog';
    this.settings.setAttribute('aria-label', title);
    const heading = document.createElement('h2');
    heading.textContent = title;
    dialog.append(heading);
    this.settings.append(dialog);
    this.settings.showModal();
    return dialog;
  }
  close(returnTo: Editor | null = null): void {
    if (this.settings.contains(this.panel)) {
      this.panel.hidden = true;
      this.root.append(this.panel);
      this.clearMessage();
      this.lastEditor = returnTo;
    }
    this.settings.close();
    this.settings.hidden = true;
    this.settings.replaceChildren();
    this.onCancel = () => {};
  }
}
