import { Dictionary } from './dictionary.ts';
import { insertInput } from './editors/native/input.ts';
import { Engine, type Learning, type Result } from './engine.ts';
import { consume, skkKey } from './keys.ts';
import type { UI } from './ui.ts';

type Request = NonNullable<Result['registration']>;
type Finish = (word?: string, nested?: Learning[]) => void;

export function openRegistration(
  ui: UI,
  dictionary: Dictionary,
  request: Request,
  finish: Finish,
): void {
  const dialog = ui.dialog('単語登録');
  const heading = dialog.querySelector('h2')!;
  const description = document.createElement('p');
  const field = document.createElement('div');
  const panel = document.createElement('div');
  panel.className = 'registration';
  panel.append(ui.panel);
  const help = document.createElement('p');
  help.className = 'note';
  help.textContent = '変換中の Enter で候補を確定、入力後の Enter で登録。Esc で一段戻ります。';
  const actions = document.createElement('div');
  actions.className = 'actions';
  const accept = document.createElement('button');
  accept.textContent = '登録';
  const cancel = document.createElement('button');
  cancel.textContent = '取消';
  actions.append(accept, cancel);
  dialog.append(description, field, panel, help, actions);

  // Keep one modal. Each reading owns its input, selection and conversion state.
  function start(parent: Dictionary, entry: Request, path: string[], done: Finish): void {
    // Share the large base dictionary. Dictionary.learn replaces arrays, so
    // confirmed child entries can stay local until the page accepts the word.
    const local = new Dictionary();
    local.base = parent.base;
    Object.assign(local.user, parent.user);
    const nested: Learning[] = [];
    const engine = new Engine(local);
    engine.setMode('hiragana');
    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.setAttribute('aria-label', '登録する単語');

    function insert(text: string): boolean {
      // Choosing a component while drafting must not train the page dictionary.
      engine.takeLearning();
      if (!text || insertInput(input, text)) return true;
      ui.message('変換結果を挿入できませんでした。');
      return false;
    }
    function toggle(): void {
      insert(engine.setMode(engine.mode === 'ascii' ? 'hiragana' : 'ascii'));
      render();
    }
    function render(): void {
      ui.render(
        engine,
        input,
        (index) => {
          engine.index = index;
          insert(engine.finish());
          render();
        },
        undefined,
        toggle,
      );
    }
    function settle(): void {
      if (!engine.active) return;
      insert(engine.finish());
      render();
    }
    function submit(): void {
      if (engine.active && !insert(engine.finish())) return;
      if (!input.value || /[\r\n/;]/.test(input.value) || input.value.length > 1000) {
        ui.message('1〜1000文字で、改行、/、; を含めずに入力してください。');
        input.focus();
        render();
        return;
      }
      done(input.value, nested);
    }
    function show(): void {
      const title = '単語登録: ' + [...path, entry.key].join(' › ');
      heading.textContent = title;
      ui.settings.setAttribute('aria-label', title);
      description.textContent = `${entry.reading} の表記を SKK で入力してください。送り仮名は自動で付きます。`;
      field.replaceChildren(input);
      ui.onCancel = () => done();
      cancel.onclick = ui.onCancel;
      accept.onclick = submit;
      input.focus();
    }
    function register(child: Request): void {
      const startAt = input.selectionStart;
      const endAt = input.selectionEnd;
      start(local, child, [...path, entry.key], (word, children = []) => {
        show();
        input.setSelectionRange(startAt, endAt);
        if (word && insert(engine.register(word))) {
          for (const learning of [...children, { key: child.key, text: word }]) {
            local.learn(learning.key, learning.text);
            nested.push(learning);
          }
        }
        render();
      });
    }
    input.addEventListener('keydown', (event) => {
      const key = skkKey(event);
      if (key === null) return;
      ui.clearMessage();
      if (key === 'toggle') {
        consume(event);
        toggle();
        return;
      }
      if (key === 'shortcut') {
        if (engine.active && event.key.toLowerCase() === 'z') {
          consume(event);
          engine.reset();
          render();
        } else settle();
        return;
      }
      if (!engine.active && (key === 'Enter' || key === 'C-g' || key === 'Escape')) {
        consume(event);
        if (key === 'Enter') submit();
        else done();
        return;
      }
      const result = engine.handle(key);
      if (!result.handled) {
        if (key === 'Tab' || key.startsWith('Arrow') || ['Home', 'End', 'Delete'].includes(key))
          settle();
        return;
      }
      consume(event);
      if (result.invalidCandidate) ui.message('この番号の候補はありません。');
      if (insert(result.committed) && result.registration) register(result.registration);
      else render();
    });
    for (const type of ['pointerdown', 'paste', 'cut', 'compositionstart']) {
      input.addEventListener(type, settle);
    }
    show();
    render();
  }
  start(dictionary, request, [], finish);
}
