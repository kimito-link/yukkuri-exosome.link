// 更新案内の一言を、リリースノートの1行から作る（scripts/release-bump.mjs から使う）。
// 括弧の補足（（iPhone）など）は外す。60字で切ると「（」だけ残り「直しました（。」になった（0.2.2）。
// 括弧は「。」で切る前に外す（補足の中の「。」で閉じ括弧が落ちないように）。入れ子は内側から外す。
// 全角と半角が混ざった対（（iPhone)）も対として扱う。外した結果が空なら null（案内を書かない）。
export function releaseNoteLine(line, max = 60) {
  let s = String(line || '');
  for (let prev = null; prev !== s; ) {
    prev = s;
    s = s.replace(/[（(][^（）()]*[）)]/g, '');
  }
  const first = s.split('。')[0].trim().slice(0, max).replace(/[\s（(「『]+$/u, '').trim();
  return first ? first + '。' : null;
}
