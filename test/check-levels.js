// 全100ステージが生成でき、条件を満たしているかを確認する: node test/check-levels.js
const L = require('../js/levels.js');

let fail = 0;
const rows = [];
for (let n = 1; n <= L.MAX_LEVEL; n++) {
  const lv = L.getLevel(n);
  const start = lv.animals.map((a) => a.type);
  const again = L.simulate(lv); // 決定性チェック
  const problems = [];
  if (again.order.join() !== lv.answer.join()) problems.push('非決定的');
  if (lv.answer.length !== start.length) problems.push('全員ゴールしていない');
  for (let i = 1; i < lv.times.length; i++) if (lv.times[i] - lv.times[i - 1] < 0.4) problems.push('ゴール間隔が近すぎる');
  if (n === 1 && start.join() !== lv.answer.join()) problems.push('1面は出発順のままのはず');
  if (n >= 2 && start.join() === lv.answer.join()) problems.push('追い越しなし');
  if (problems.length) fail++;
  rows.push(`${String(n).padStart(3)} 匹${lv.animals.length} 障害${lv.obstacles.length}${lv.branch ? ' 分岐' : '    '} ${lv.times[lv.times.length - 1].toFixed(1)}s 反転${L.inversions(start, lv.answer)}  ${start.join('>')}  →  ${lv.answer.join('>')} ${problems.join(',')}`);
}
console.log(rows.join('\n'));
console.log(fail ? `NG: ${fail} stages` : 'OK: all 100 stages valid');
process.exit(fail ? 1 : 0);
