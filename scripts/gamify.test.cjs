const assert = require('node:assert');
const { Store, localDayString } = require(process.env.MODULE_DIR + '/store.js');
const {
  rewardForSession,
  levelForXp,
  streakFromDays,
  abandonPenaltyDelta,
  STRICT_ABANDON_PENALTY,
} = require(process.env.MODULE_DIR + '/gamification.js');
const {
  HELPER_VERSION,
  isHelperCompatible,
  isNewerVersion,
} = require(process.env.MODULE_DIR + '/shared/versions.js');

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.log(`FAIL: ${name}`);
  }
}

// --- levelForXp ---
check('level 1 at 0 xp', levelForXp(0).level === 1);
check('level 1 span is 50', levelForXp(0).levelSpanXp === 50);
check('level 2 at exactly 50 xp', levelForXp(50).level === 2);
check('level 3 at 150 xp (50+100)', levelForXp(150).level === 3);
check(
  'progress fraction',
  Math.abs(
    levelForXp(25).intoLevelXp / levelForXp(25).levelSpanXp - 0.5,
  ) < 1e-9,
);

// --- rewardForSession ---
assert.deepEqual(rewardForSession(1), { xp: 10, coins: 1 });
assert.deepEqual(rewardForSession(3), { xp: 13, coins: 1 });
assert.deepEqual(rewardForSession(30), { xp: 20, coins: 1 });

// --- streakFromDays ---
const today = localDayString(new Date());
const yest = localDayString(new Date(Date.now() - 86400000));
const twoAgo = localDayString(new Date(Date.now() - 2 * 86400000));
check('empty -> 0', streakFromDays([], today) === 0);
check('today only -> 1', streakFromDays([today], today) === 1);
check('today+yest -> 2', streakFromDays([today, yest], today) === 2);
check(
  'yest only (streak alive) -> 1',
  streakFromDays([yest], today) === 1,
);
check('gap breaks streak', streakFromDays([twoAgo], today) === 0);
check(
  '4 consecutive',
  (() => {
    const d = [];
    for (let i = 0; i < 4; i++) d.push(localDayString(new Date(Date.now() - i * 86400000)));
    return streakFromDays(d, today) === 4;
  })(),
);
check(
  'unsorted input handled',
  streakFromDays([yest, today], today) === 2,
);

// --- isNewerVersion ---
check('same version not newer', isNewerVersion('1.2.0', '1.2.0') === false);
check('patch bump newer', isNewerVersion('1.2.1', '1.2.0') === true);
check('minor bump newer', isNewerVersion('1.10.0', '1.9.9') === true);
check('major bump newer', isNewerVersion('2.0.0', '1.9.9') === true);
check('older not newer', isNewerVersion('1.1.0', '1.2.0') === false);
check('v prefix handled', isNewerVersion('v1.3.0', '1.2.9') === true);
check('prerelease tag ignored', isNewerVersion('1.3.0-beta.1', '1.2.9') === true);
check('garbage candidate false', isNewerVersion('abc', '1.0.0') === false);
check('empty candidate false', isNewerVersion('', '1.0.0') === false);
check('short version padded', isNewerVersion('1.3', '1.2.9') === true);

// --- helper compatibility handshake ---
check('helper match compatible', isHelperCompatible({ version: HELPER_VERSION }) === true);
check(
  'helper mismatch incompatible',
  isHelperCompatible({ version: HELPER_VERSION + 1 }) === false,
);
check('helper missing field incompatible', isHelperCompatible({}) === false);
check('helper null incompatible', isHelperCompatible(null) === false);
check('helper undefined incompatible', isHelperCompatible(undefined) === false);

// --- abandonPenaltyDelta (strict mode) ---
check('penalty constant is 5', STRICT_ABANDON_PENALTY === 5);
check(
  'full penalty when wealthy',
  abandonPenaltyDelta(12) === -STRICT_ABANDON_PENALTY,
);
check('partial penalty clamps at zero', abandonPenaltyDelta(3) === -3);
check('no penalty when broke', abandonPenaltyDelta(0) === 0);
check('fractional coins floored', abandonPenaltyDelta(2.9) === -2);

// --- Store ---
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const dbPath = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), 'focus-router-test-')),
  'test.db',
);
const store = new Store(dbPath);

check('counter default 0', store.getCounter('xp') === 0);
store.addCounter('xp', 10);
store.addCounter('xp', 15);
check('counter accumulates', store.getCounter('xp') === 25);
store.addCounter('xp', -5);
check('counter decrements', store.getCounter('xp') === 20);

store.setSettingNumber('focusMin', 30);
check('setting roundtrip', store.getSettingNumber('focusMin') === 30);
check('missing setting null', store.getSettingNumber('breakMin') === null);

store.setSettingString('theme', 'aurora');
check('string setting roundtrip', store.getSettingString('theme') === 'aurora');
check('missing string setting null', store.getSettingString('nope') === null);
store.setSettingString('theme', 'midnight');
check(
  'string setting overwrite',
  store.getSettingString('theme') === 'midnight',
);

const id1 = store.insertSession(25, today);
const id2 = store.insertSession(25, today);
store.updateSessionReward(id1, 13, 1);
check('sessionsOnDay', store.sessionsOnDay(today) === 2);
check('distinctDays', JSON.stringify(store.distinctDays(10)) === JSON.stringify([today]));

// simulate yesterday session directly
store.db
  .prepare(
    "INSERT INTO focus_sessions (completed_at, day, minutes, xp, coins) VALUES (?, ?, ?, ?, ?)",
  )
  .run(Date.now() - 86400000, yest, 25, 12, 1);
check('distinctDays with history', store.distinctDays(10).length === 2);
check(
  'live streak from db',
  streakFromDays(store.distinctDays(400), today) === 2,
);

const totals = store.dailyTotals(7);
check('dailyTotals rows', totals.length === 2);
check('dailyTotals sessions sum', totals.reduce((a, t) => a + t.sessions, 0) === 3);

store.close();

console.log(`\nRESULTS: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
