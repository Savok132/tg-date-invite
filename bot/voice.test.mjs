import assert from 'node:assert/strict';
import { test } from 'node:test';
import { speech } from './voice.mjs';

const skip = !process.env.VOICE_MODEL && 'потрібні VOICE_PYTHON і VOICE_MODEL';

test('довга тиша не дає слів, а зламаний запис дає помилку, а не порожній текст', { skip }, async () => {
  // Звук у форматі .au: шість чисел заголовка, далі тиша
  const header = Buffer.alloc(24);
  [0x2e736e64, 24, 0xffffffff, 1, 8000, 1].forEach((value, i) => header.writeUInt32BE(value, i * 4));
  assert.equal(await speech.recognize(Buffer.concat([header, Buffer.alloc(40 * 8000, 0xff)])), '');
  await assert.rejects(speech.recognize(Buffer.from('не звук')));
});
