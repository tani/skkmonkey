import assert from 'node:assert/strict';
import type { Page } from 'playwright';

export async function checkUX(page: Page): Promise<void> {
  const input = page.locator('#input');
  const area = page.locator('#text');
  const panel = page.locator('.panel');
  const status = panel.getByRole('status');
  const keys = page.keyboard;
  await input.fill('既存文');
  await keys.press('Control+j');
  await keys.press('Control+a');
  await keys.type('Nihon ');
  for (const modifier of ['Alt', 'Meta', 'Control']) {
    await keys.down(modifier);
    assert.equal(await input.inputValue(), '既存文');
    assert.equal(await panel.locator('.preedit').textContent(), '▼日本');
    await keys.up(modifier);
  }
  await keys.press('Control+g');
  assert.equal(await panel.locator('.preedit').textContent(), '▽にほん');
  await keys.press('Control+h');
  assert.equal(await panel.locator('.preedit').textContent(), '▽にほ');
  await keys.press('Control+g');
  await keys.type('k');
  await keys.press('Control+h');
  await keys.type('Nihon ');
  await keys.press('Control+z');
  assert.equal(await input.inputValue(), '既存文');
  assert.equal(await page.evaluate(() => localStorage.getItem('skk.user.v1')), null);

  for (const key of ['Enter', 'Backspace', 'Delete']) {
    await input.fill('ABC');
    await keys.press('End');
    await keys.type('Nihon ');
    await input.evaluate((node) => (node as HTMLInputElement).setSelectionRange(1, 1));
    await keys.press(key);
    assert.equal(await input.inputValue(), 'ABC');
    assert.equal(await page.evaluate(() => window.submits), 0);
    assert.match(await status.innerText(), /中断/);
  }

  await input.fill('');
  await keys.type('Kanji  ');
  assert.equal(await panel.locator('.preedit').textContent(), '▼感じ');
  await input.evaluate((node) =>
    node.addEventListener('beforeinput', (event) => event.preventDefault(), { once: true }),
  );
  await keys.press('Enter');
  assert.equal(await input.inputValue(), '');
  assert.match(await status.innerText(), /挿入/);
  await keys.type('Kanji ');
  assert.equal(await panel.locator('.preedit').textContent(), '▼漢字');
  await keys.press('5');
  assert.match(await status.innerText(), /番号/);
  assert.equal(await panel.locator('.preedit').textContent(), '▼漢字');
  await keys.press('Escape');
  await keys.press('Escape');
  assert.equal(await page.evaluate(() => localStorage.getItem('skk.user.v1')), null);

  for (const field of [input, area]) {
    await field.fill('abc');
    await field.evaluate((node) => {
      node.setAttribute('maxlength', '3');
      node.addEventListener(
        'change',
        () => {
          node.dataset.changed = 'yes';
        },
        { once: true },
      );
    });
    await keys.press('End');
    await keys.type('Nihon ');
    await keys.press('Enter');
    assert.equal(await field.inputValue(), 'abc');
    assert.match(await status.innerText(), /文字数/);
    await field.evaluate((node) => (node as HTMLInputElement).setSelectionRange(1, 3));
    await keys.type('Nihon ');
    await keys.press('Enter');
    assert.equal(await field.inputValue(), 'a日本');
    await keys.press('Control+z');
    assert.equal(await field.inputValue(), 'abc');
    await keys.press('Control+a');
    await keys.type('aiueo');
    assert.equal(await field.inputValue(), 'あいう');
    await keys.press('Tab');
    assert.equal(await field.getAttribute('data-changed'), 'yes');
    await field.evaluate((node) => node.removeAttribute('maxlength'));
  }

  await area.focus();
  await input.focus();
  assert.match(await panel.innerText(), /SKK あ/);
  await input.fill('前後');
  await keys.press('ArrowLeft');
  await keys.type('sh');
  const preview = page.locator('.inline-preedit');
  await preview.waitFor({ state: 'visible' });
  const box = await input.boundingBox();
  const hint = await preview.boundingBox();
  assert.ok(box && hint);
  assert.ok(hint.y + hint.height <= box.y + box.height / 2 || hint.y >= box.y + box.height / 2);
  await keys.press('i');
  assert.equal(await input.inputValue(), '前し後');

  await area.evaluate((node) => {
    node.style.height = '420px';
    node.style.lineHeight = '24px';
  });
  await area.fill('first\nsecond\nthird\n');
  await keys.press('Control+End');
  await keys.type('Kana' + 'na'.repeat(30));
  const bounds = await area.boundingBox();
  const reading = await panel.boundingBox();
  assert.ok(bounds && reading && reading.y > bounds.y + 70 && reading.y < bounds.y + 180);
  assert.ok(
    await panel
      .locator('.preedit')
      .evaluate(
        (node) => node.scrollLeft > 0 && node.scrollLeft + node.clientWidth >= node.scrollWidth - 1,
      ),
  );
  await keys.press('Escape');

  const modal = page.locator('#markdown-dialog');
  await modal.evaluate((node) => (node as HTMLDialogElement).showModal());
  const search = page.locator('#markdown-body');
  await search.focus();
  await keys.type('Nihon ');
  // Playwright's normal click tests hit visibility through the modal backdrop.
  await panel.locator('.selected').click();
  assert.equal(await search.inputValue(), '日本');
  const word = page.getByRole('textbox', { name: '登録する単語' });
  await keys.type('Pipipirororo ');
  await word.waitFor();
  await keys.press('Shift+Tab');
  await keys.press('Tab');
  assert.ok(await word.evaluate((el) => el.matches(':focus')));
  await keys.press('Tab');
  await keys.press('Escape');
  assert.equal(await word.isVisible(), false);
  assert.ok(await search.evaluate((el) => el.matches(':focus')));
  await keys.press('Space');
  await keys.insertText('試験');
  await keys.press('Enter');
  assert.equal(await search.inputValue(), '日本試験');
  assert.ok(await modal.isVisible());
  await modal.evaluate((node) => (node as HTMLDialogElement).close());
}
