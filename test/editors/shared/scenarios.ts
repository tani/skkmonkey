import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import type { NativeEditContext } from '../../../src/editors/shared/edit-context.ts';

export type EditContextHost = HTMLElement & { editContext?: NativeEditContext };

interface Fixture {
  get(): string;
  set(text: string): void;
  focus(): void;
  select(start: number, end: number): void;
  cursor(): number;
  readonly(value: boolean): void;
  marked?: () => void;
  html?: () => string;
  multi?: () => void;
  deferNext?: () => void;
  release?: () => void;
}

declare global {
  interface Window {
    fixtureReady: boolean;
    fixture: Record<string, Fixture>;
    skkUI: ShadowRoot;
    debugEvents: Record<string, unknown>[];
  }
}

export async function runScenarios(page: Page, name: string, errors: string[]) {
  const names = await page.evaluate(() => Object.keys(window.fixture));
  async function model(id: string) {
    return page.evaluate((id) => window.fixture[id]!.get(), id);
  }
  async function expectModel(id: string, text: string) {
    try {
      await page.waitForFunction(({ id, text }) => window.fixture[id]!.get() === text, {
        id,
        text,
      });
    } catch (error) {
      console.log(
        'DEBUG',
        await page.evaluate(
          (id) => ({
            model: window.fixture[id]!.get(),
            active: document.activeElement?.outerHTML,
            preedit: window.skkUI?.querySelector('.preedit')?.textContent,
            note: window.skkUI?.querySelector('.note')?.textContent,
            events: window.debugEvents.slice(-15),
          }),
          id,
        ),
      );
      throw error;
    }
  }
  async function reset(id: string, text = '') {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.evaluate(
      ({ id, text }) => {
        window.fixture[id]!.set(text);
        window.fixture[id]!.focus();
      },
      { id, text },
    );
    await page.keyboard.press('Control+j');
    // Allow the editor to update its hidden input / native EditContext.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  }
  for (const id of names) {
    console.log(`${name}/${id}: starting`);
    await reset(id);
    await page.keyboard.type('k');
    const inline = page.locator('.inline-preedit');
    await inline.waitFor({ state: 'visible' });
    assert.equal(await inline.textContent(), 'k');
    assert.equal(await model(id), '');
    await page.keyboard.type('a');
    await expectModel(id, 'か');
    await inline.waitFor({ state: 'hidden' });
    await reset(id);
    await page.keyboard.type("kon'nichiha");
    await expectModel(id, 'こんにちは');
    if (id === 'monaco-native') {
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      assert.equal(
        await page.evaluate(
          () => (document.activeElement as EditContextHost | null)?.editContext?.text,
        ),
        'こんにちは',
      );
    }
    await reset(id);
    await page.keyboard.type('lABC');
    await expectModel(id, 'ABC');
    await page.keyboard.press('Control+j');
    await page.keyboard.type('kana');
    await expectModel(id, 'ABCかな');
    await reset(id);
    await page.keyboard.type('Nihon ');
    await page.keyboard.down('Control');
    assert.equal(await model(id), '', id);
    await page.keyboard.press('g');
    await page.keyboard.up('Control');
    assert.equal(await page.locator('.preedit').textContent(), '▽にほん', id);
    await page.keyboard.press('Control+h');
    assert.equal(await page.locator('.preedit').textContent(), '▽にほ', id);
    await page.keyboard.press('Control+g');
    assert.equal(await model(id), '', id);
    await page.keyboard.type('Kanji');
    assert.equal(await model(id), '');
    await page.keyboard.press('Space');
    const first = await page.evaluate(
      () => window.skkUI.querySelector('.preedit')?.textContent?.slice(1) ?? '',
    );
    await page.keyboard.press('Space');
    await page.keyboard.press('x');
    await page.keyboard.press('Enter');
    await expectModel(id, first);
    await reset(id);
    await page.keyboard.type('KaKu');
    await page.keyboard.press('Enter');
    await expectModel(id, '書く');
    await reset(id, 'alpha OLD omega');
    await page.evaluate((id) => window.fixture[id]!.select(6, 9), id);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.keyboard.type('Nihon ');
    await page.keyboard.press('Enter');
    await expectModel(id, 'alpha 日本 omega');
    await page.keyboard.press('Control+z');
    await expectModel(id, 'alpha OLD omega');
    await page.keyboard.press(id === 'quill' ? 'Control+Shift+z' : 'Control+y');
    await expectModel(id, 'alpha 日本 omega');

    // Direct kana commits happen syllable by syllable. Each commit must keep
    // the editor model selection at the insertion point instead of falling
    // back to the end of the document after a component rerender.
    await reset(id, 'alpha OLD omega');
    await page.evaluate((id) => window.fixture[id]!.select(6, 9), id);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.keyboard.type('kana');
    await expectModel(id, 'alpha かな omega');
    assert.equal(await page.evaluate((id) => window.fixture[id]!.cursor(), id), 8);

    await reset(id, 'alpha omega');
    await page.evaluate((id) => window.fixture[id]!.select(6, 6), id);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.keyboard.type('kana');
    await expectModel(id, 'alpha かなomega');
    assert.equal(await page.evaluate((id) => window.fixture[id]!.cursor(), id), 8);
    await reset(id);
    await page.keyboard.type('Nihon ');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expectModel(id, '');
    await reset(id);
    await page.keyboard.type('Nihon ');
    await page.getByRole('button', { name: /^1\. 日本$/ }).click();
    await expectModel(id, '日本');
    await reset(id, 'prefix:');
    await page.keyboard.type('/fixture-' + id + ' ');
    const word = page.getByRole('textbox', { name: '登録する単語' });
    await word.waitFor();
    await page.keyboard.type('Nihon ');
    await page.keyboard.press('Enter');
    assert.equal(await word.inputValue(), '日本', id);
    assert.equal(await model(id), 'prefix:', id);
    await page.keyboard.press('Enter');
    await expectModel(id, 'prefix:日本');
    await reset(id);
    await page.keyboard.type('kana');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type('a');
    await expectModel(id, 'かあな');
    await reset(id);
    await page.keyboard.type('a');
    await page.keyboard.press('Backspace');
    await expectModel(id, '');
    await reset(id);
    await page.keyboard.type('Nihon');
    await page.evaluate((id) => window.fixture[id]!.set('external'), id);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.keyboard.type('a');
    await expectModel(id, 'externalあ');
    await reset(id, 'locked');
    await page.evaluate((id) => window.fixture[id]!.readonly(true), id);
    await page.keyboard.type('kana');
    assert.equal(await model(id), 'locked');
    await page.evaluate((id) => window.fixture[id]!.readonly(false), id);
    console.log(
      `${name}/${id}: kana, candidates, okuri, selected replacement, undo/redo, cancel, candidate click, cursor, delete, stale edit, read-only passed`,
    );
  }
  if (names.includes('slate')) {
    // React can replace the draft before SKK observes the pasted selection.
    // The next word must use the new draft's position, not the old paste.
    await reset('slate');
    await page.evaluate(() => window.fixture.slate!.deferNext!());
    await page.keyboard.type('Nihon ');
    await page.getByRole('button', { name: /^1\. 日本$/ }).click();
    await page.evaluate(() => {
      window.fixture.slate!.release!();
      window.fixture.slate!.set('prefix:');
      window.fixture.slate!.focus();
    });
    await page.waitForFunction(() => document.getSelection()?.focusOffset === 7);
    await page.keyboard.type('/new-draft ');
    await page.getByRole('textbox', { name: '登録する単語' }).fill('登録');
    await page.getByRole('button', { name: '登録', exact: true }).click();
    await expectModel('slate', 'prefix:登録');

    for (const delayed of [false, true]) {
      await reset('slate');
      if (delayed) await page.evaluate(() => window.fixture.slate!.deferNext!());
      await page.keyboard.type('Hannei ');
      assert.match(
        (await page.evaluate(() => window.skkUI.querySelector('.preedit')?.textContent)) ?? '',
        /▼反映/,
      );
      // 's' confirms the candidate and starts the next syllable in one key.
      await page.keyboard.type('sarezu');
      if (delayed) {
        assert.equal(await model('slate'), '');
        await page.evaluate(() => window.fixture.slate!.release!());
      }
      await expectModel('slate', '反映されず');
      assert.equal(await page.evaluate(() => window.fixture.slate!.cursor()), 5);
    }
    for (const key of ['Backspace', 'Control+h', 'Tab', 'Delete', 'ArrowLeft', 'Enter']) {
      await reset('slate', '原稿');
      await page.evaluate(() => window.fixture.slate!.deferNext!());
      await page.keyboard.type('Hannei sarezu');
      await page.keyboard.press(key);
      assert.equal(await model('slate'), '原稿', key);
      assert.ok(
        await page.evaluate(() => document.activeElement?.closest('[data-slate-editor]')),
        key,
      );
      await page.evaluate(() => window.fixture.slate!.release!());
      await expectModel(
        'slate',
        ['Backspace', 'Control+h'].includes(key) ? '原稿反映され' : '原稿反映されず',
      );
    }
    await reset('slate', '原稿');
    await page.evaluate(() => window.fixture.slate!.deferNext!());
    await page.keyboard.type('Hannei sarezu');
    await page.evaluate(() => {
      (document.activeElement as HTMLElement).blur();
      window.fixture.slate!.release!();
    });
    await expectModel('slate', '原稿反映');
    // ReactEditor.focus resolves the model offset against the rendered text.
    // The model can advance a render ahead of the DOM while blurred.
    await page.waitForFunction(
      () => document.querySelector('[data-slate-editor="true"]')?.textContent === '原稿反映',
    );
    await page.evaluate(() => window.fixture.slate!.focus());
    // Restore at the user's caret. Some versions refocus at the start.
    await page.keyboard.press('Control+End');
    await page.waitForFunction(() => document.getSelection()?.focusOffset === 4);
    const restore = page.getByRole('button', { name: '未反映の入力をここに復元' });
    await restore.click();
    await expectModel('slate', '原稿反映されず');
    assert.equal(await restore.isVisible(), false);
    console.log(`${name}/slate: implicit confirmation, delayed deletion and navigation passed`);
  }
  // Rich-text marks are preserved in the model, not merely in rendered DOM.
  if (names.includes('pm')) {
    await reset('pm');
    await page.evaluate(() => {
      window.fixture.pm!.marked!();
      window.fixture.pm!.focus();
    });
    await page.keyboard.type('Nihon ');
    await page.keyboard.press('Enter');
    await expectModel('pm', 'bold日本');
    assert.match(
      await page.evaluate(() => window.fixture.pm!.html!()),
      /<strong>bold日本<\/strong>/,
    );
  }
  for (const id of [
    'monaco',
    ...(names.includes('monaco-native') ? ['monaco-native'] : []),
    'cm5',
    'cm6',
  ].filter((id) => names.includes(id))) {
    await reset(id, 'x\ny');
    await page.evaluate((id) => window.fixture[id]!.multi!(), id);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await page.keyboard.type('Nihon ');
    await page.keyboard.press('Enter');
    await expectModel(id, '日本x\n日本y');
  }
  assert.deepEqual(errors, []);
}
