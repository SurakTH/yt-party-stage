import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeSpeechText, splitSpeechChunks } from '../client/src/utils/siriVoice.js';

test('sanitizeSpeechText strips emojis/URLs/bullets and normalizes ampersands', () => {
  const input = '🎉 รอบอุ่นเครื่อง • เพลงชิล & MV | https://youtu.be/abc123 🔥';
  const out = sanitizeSpeechText(input);
  assert.equal(out.includes('🎉'), false);
  assert.equal(out.includes('https://'), false);
  assert.equal(out.includes('•'), false);
  assert.equal(out.includes('และ'), true);
});

test('splitSpeechChunks splits long Thai activity names cleanly without breaking combining marks', () => {
  const longText =
    'เข้าสู่ช่วง คาราโอเกะเดือดก่อนเคาน์ดาวน์ต้อนรับปีใหม่สองพันยี่สิบเจ็ดสุดมันส์แบบไม่มีสะดุดร้องกันยันเช้าเลยนะคะทุกคน ขอให้ทุกคนมีความสุขมากๆ เฮงๆ รวยๆ ตลอดปีใหม่นี้เลยค่ะ';
  const chunks = splitSpeechChunks(longText, 85);
  assert.ok(chunks.length >= 2);
  const thaiCombining = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 85, `chunk too long: ${chunk.length}`);
    assert.equal(thaiCombining.test(chunk), false, `chunk starts with combining mark: ${chunk}`);
  }
});
