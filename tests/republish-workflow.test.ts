import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('republish is an explicit dispatch option that replaces the publish step, never adds a second post', () => {
  const workflow=readFileSync('.github/workflows/motus-daily-production.yml','utf8');
  assert.match(workflow,/republish:\n\s+description:[^\n]+\n\s+required: false\n\s+type: boolean\n\s+default: false/);
  assert.match(workflow,/if: env\.MOTUS_LIVE_PUBLISH_ENABLED == 'true' && env\.REPUBLISH != 'true'\n\s+run: npm run motus:publish -- --date "\$RUN_DATE" --category "\$CATEGORY" --execute/);
  assert.match(workflow,/if: env\.MOTUS_LIVE_PUBLISH_ENABLED == 'true' && env\.REPUBLISH == 'true'\n\s+run: npm run motus:republish -- --date "\$RUN_DATE" --category "\$CATEGORY" --execute/);
  const cli=readFileSync('src/motus-republish-cli.ts','utf8');
  assert.match(cli,/persistedPublicationDecision\(ledger,date,unit\.category\)/,'the target is the post the ledger recorded');
  assert.match(cli,/before\.url!==url/,'remote identity is checked before the patch');
  assert.match(cli,/after\.url!==url/,'the permalink must not change');
  assert.doesNotMatch(cli,/insertDraft|publishDraft/,'republish never creates a post');
});

test('12/15: a late 12:30 KST AI schedule keeps its own slot date (UTC date of the schedule)', () => {
  const workflow=readFileSync('.github/workflows/motus-daily-production.yml','utf8');
  assert.match(workflow,/if \[\[ "\$SCHEDULE" == "30 3 \* \* 1-5" && -z "\$INPUT_DATE" \]\]; then RUN_DATE="\$\(date -u \+%F\)"; fi/);
  const at=workflow.indexOf('RUN_DATE="$(date -u +%F)"'),write=workflow.indexOf('echo "RUN_DATE=$RUN_DATE" >> "$GITHUB_ENV"');
  assert.ok(at>0&&at<write,'the slot date is set before RUN_DATE is exported');
});

test('12/15: the site structure step runs on the outside 05:40 dispatch, not only on the file schedule', () => {
  const workflow=readFileSync('.github/workflows/motus-daily-report.yml','utf8');
  assert.match(workflow,/if: \$\{\{ !cancelled\(\) && \(github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\) \}\}\n        continue-on-error: true\n        shell: bash\n        env:\n          MOTUS_LIVE_PUBLISH_ENABLED: 'true'/);
});
