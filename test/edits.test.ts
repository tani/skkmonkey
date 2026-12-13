import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { Edits } from '../src/edits.ts';

test('queued edits learn once, after the model accepts the surviving candidates', () => {
  const edits = new Edits();
  edits.append('日本', { key: 'にほん', text: '日本' });
  edits.append('語𠮷', { key: 'ご', text: '語𠮷' });
  edits.append('あ');
  edits.backspace();
  edits.backspace();
  assert.equal(edits.text, '日本語');
  const learned: string[][] = [];
  edits.accept((key, text) => learned.push([key, text]));
  edits.accept(() => assert.fail('already accepted'));
  assert.deepEqual(learned, [['にほん', '日本']]);
  assert.equal(edits.text, '');
});

test('nested registrations are accepted or discarded with the outer insertion', () => {
  const edits = new Edits();
  const inner = { key: 'inner', text: '日本' };
  const outer = { key: 'outer', text: '日本語' };
  edits.append(outer.text, outer, [inner]);
  edits.backspace();
  edits.accept(() => assert.fail('partially deleted registration'));
  edits.append(outer.text, outer, [inner]);
  const learned: string[] = [];
  edits.accept((key) => learned.push(key));
  assert.deepEqual(learned, ['inner', 'outer']);
});
