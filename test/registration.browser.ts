import assert from 'node:assert/strict';
import type { Page } from 'playwright';

export async function checkRegistration(page: Page): Promise<void> {
  const keys = page.keyboard;
  const field = page.locator('#input');
  const word = page.getByRole('textbox', { name: '登録する単語' });
  const preview = page.locator('.panel .preedit');
  const saved = async () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('skk.user.v1') ?? '{}') as Record<string, string[]>,
    );
  const enter = () => keys.press('Enter');
  const esc = () => keys.press('Escape');

  await field.fill('前後');
  await keys.press('Control+j');
  await keys.press('ArrowLeft');
  await keys.type('Nihondaigaku ');
  await word.waitFor();
  await keys.type('Nihon ');
  assert.equal(await preview.innerText(), '▼日本');
  await enter();
  assert.equal(await word.inputValue(), '日本');
  assert.equal(await field.inputValue(), '前後');
  await keys.type('Daigaku ');
  await page.getByRole('button', { name: '1. 大学', exact: true }).click();
  assert.equal(await word.inputValue(), '日本大学');
  assert.deepEqual(await saved(), {});
  await enter();
  assert.equal(await field.inputValue(), '前日本大学後');
  assert.equal((await saved())['にほんだいがく']?.[0], '日本大学');
  assert.equal(await page.evaluate(() => window.submits), 0);
  await field.fill('');
  await keys.type('Nihondaigaku ');
  assert.equal(await preview.innerText(), '▼日本大学');
  await enter();
  assert.equal(await field.inputValue(), '日本大学');

  // Each registration level owns its reading, input mode and cursor.
  await field.fill('既存文');
  await keys.press('Control+a');
  await keys.type('/outer ');
  await keys.type('aika');
  await keys.press('ArrowLeft');
  await keys.type('/inner ');
  await keys.type('Kanji ');
  await keys.press('Control+g');
  assert.equal(await preview.innerText(), '▽かんじ');
  await keys.press('Control+h');
  assert.equal(await preview.innerText(), '▽かん');
  await esc();
  assert.equal(await word.inputValue(), '');
  await esc();
  assert.equal(await word.inputValue(), 'あいか');
  assert.equal(await preview.innerText(), '▽inner');
  await keys.press('Space');
  await keys.type('Kanji 2');
  await enter();
  assert.equal(await word.inputValue(), 'あい感じか');
  assert.equal((await saved()).inner, undefined);
  await keys.type('/inner ');
  assert.equal(await preview.innerText(), '▼感じ');
  await enter();
  await enter();
  assert.equal(await field.inputValue(), 'あい感じ感じか');
  assert.equal((await saved()).inner?.[0], '感じ');
  assert.equal((await saved()).outer?.[0], 'あい感じ感じか');

  await keys.type('/cancel /temporary neko');
  await enter();
  assert.equal(await word.inputValue(), 'ねこ');
  await keys.press('Control+g');
  assert.equal(await preview.innerText(), '▽cancel');
  assert.equal((await saved()).temporary, undefined);
  await esc();
  assert.equal(await field.inputValue(), 'あい感じ感じか');

  await field.fill('');
  await keys.type('NeMu');
  await keys.type('qnekoqlSKK');
  await keys.press('Control+j');
  await keys.type('KaKu');
  await enter();
  assert.equal(await word.inputValue(), 'ネコSKK書く');
  await enter();
  assert.equal(await field.inputValue(), 'ネコSKK書くむ');
  assert.equal((await saved())['ねm']?.[0], 'ネコSKK書く');

  await field.fill('');
  await keys.type('/reject /unsaved Nihon ');
  await enter();
  await enter();
  await field.evaluate((input) =>
    input.addEventListener('beforeinput', (event) => event.preventDefault(), { once: true }),
  );
  await enter();
  assert.equal(await field.inputValue(), '');
  assert.equal((await saved()).unsaved, undefined);
  assert.equal((await saved()).reject, undefined);
  assert.match(await page.locator('.panel').innerText(), /挿入/);
}
