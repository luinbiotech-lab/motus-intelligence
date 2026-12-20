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

test('12/15–16: a late AI or U.S. schedule keeps the KST date of its own last firing', () => {
  const workflow=readFileSync('.github/workflows/motus-daily-production.yml','utf8');
  assert.match(workflow,/if \[\[ -z "\$INPUT_DATE" && \( "\$CATEGORY" == "ai" \|\| "\$CATEGORY" == "us" \) && -n "\$SCHEDULE" \]\]; then/);
  assert.match(workflow,/\(\( FIRED > NOW \)\) && FIRED=\$\(\( FIRED - 86400 \)\)/);
  assert.match(workflow,/RUN_DATE=\$\(TZ=Asia\/Seoul date -d "@\$FIRED" \+%F\)/);
  const at=workflow.indexOf('RUN_DATE=$(TZ=Asia/Seoul date -d "@$FIRED" +%F)'),write=workflow.indexOf('echo "RUN_DATE=$RUN_DATE" >> "$GITHUB_ENV"');
  assert.ok(at>0&&at<write,'the slot date is set before RUN_DATE is exported');
});

test('12/15: the site structure step runs on the outside 05:40 dispatch, not only on the file schedule', () => {
  const workflow=readFileSync('.github/workflows/motus-daily-report.yml','utf8');
  assert.match(workflow,/if: \$\{\{ !cancelled\(\) && \(github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\) \}\}\n        continue-on-error: true\n        shell: bash\n        env:\n          MOTUS_LIVE_PUBLISH_ENABLED: 'true'/);
});
