// The lines every wait of a Wisent program writes on standard error
// (@wisent-ai/stado-program's src/wait/lines.js and src/wait/register.js:
// a wait begun, ended or failed, and a register of open waits that could not
// take one). A test that asserts what a release tool said whole asserts it
// without them: they say how long each wait took, which no run repeats.
const WAIT_LINES = ['czekam: ', 'koniec czekania: ', 'blad czekania: ', 'rejestr czekan niezapisany: '];

/** `stderr` without the lines its waits wrote. */
export function unwaited(stderr) {
  if (typeof stderr !== 'string') return stderr;
  return stderr.split('\n').filter((line) => !WAIT_LINES.some((start) => line.startsWith(start))).join('\n');
}
