import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Обʼєкт, а не функція, щоб тести підставляли своє розпізнавання без моделі */
export const speech = {
  /**
   * Текст запису. Розпізнає цей компʼютер: запис не йде в жоден сервіс і не лягає на диск.
   * shortcut: модель завантажується щоразу, це до 10 с; якщо голосових стане багато, тримати процес відкритим
   */
  async recognize(bytes) {
    const { VOICE_PYTHON, VOICE_MODEL } = process.env;
    const script = path.join(import.meta.dirname, 'voice.py');
    const job = run(VOICE_PYTHON, ['-I', '-X', 'utf8', script, VOICE_MODEL], { timeout: 10 * 60_000, windowsHide: true });
    // Якщо процес упав, не дочитавши запису, про це скаже сам job, а не помилка каналу
    job.child.stdin.on('error', () => {});
    job.child.stdin.end(bytes);
    try {
      // Компʼютер насамперед для людини, а розшифровка зачекає
      os.setPriority(job.child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // Процес не запустився або вже завершився
    }
    return (await job).stdout.trim();
  },
};
