/* Runs all zero-dependency Node verification suites in sequence.
   Usage from repository root:
       node tests/run_all.mjs */

import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const SUITES = [
  'test_region_pack.mjs',
  'test_campaign_pack.mjs',
  'test_campaign_sync.mjs',
  'test_district_locate.mjs',
  'test_email_composer.mjs',
  'test_chapters.mjs',
  'test_coverage.mjs',
  'test_submission_packet.mjs',
  'test_district_evidence.mjs',
  'test_design_system.mjs',
  'test_receipt_checks.mjs',
  'test_signal_desk.mjs',
  'test_discussion_embed.mjs',
  'test_seo_metadata.mjs',
  'test_live_check.mjs',
  'test_repo_hygiene.mjs'
];

let failed = 0;
for (const suite of SUITES) {
  console.log(`\n=== ${suite} ===`);
  const res = spawnSync(process.execPath, [join(TESTS_DIR, suite)], { stdio: 'inherit' });
  if (res.status !== 0) failed += 1;
}

if (failed > 0) {
  console.error(`\n${failed} of ${SUITES.length} test suite(s) FAILED.`);
  process.exit(1);
}
console.log(`\nAll ${SUITES.length} test suites passed.`);
