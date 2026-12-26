// The issues of the workflows (tools/tell.sh): one for each kind of trouble, closed when it is over. With a program in the place of gh.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname,
  dir = mkdtempSync(join(tmpdir(), 'tra-tell-')),
  log = join(dir, 'log');
/** What gh is asked to do beside looking. `open`: number of the open issue, `days`: since its last comment. */
const asked = (what: 'open' | 'close', open: number | null, days = 0) => {
  writeFileSync(log, '');
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/bash
case "$1 $2" in
  'issue list') echo '${open ?? ''}' ;;
  'issue view') date -d '-${days} days' --iso-8601=seconds ;;
  *) echo "$2 $3" >> '${log}' ;;
esac`,
    { mode: 0o755 },
  );
  execFileSync('bash', [`${root}tools/tell.sh`, what, '每日更新或部署失敗', '說明'], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, REPO: 'a/b' },
    stdio: 'pipe',
  });
  return readFileSync(log, 'utf8').trim();
};
try {
  assert.equal(asked('open', null), 'create -R', 'trouble: an issue');
  assert.equal(asked('open', 7, 1), '', 'still the same trouble the next day: silence');
  assert.equal(asked('open', 7, 8), 'comment 7', 'a week later: a reminder');
  assert.equal(asked('close', 7), 'close 7', 'over: closed');
  assert.equal(asked('close', null), '', 'all is well: nothing');
  console.log('tell: 5 cases');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
