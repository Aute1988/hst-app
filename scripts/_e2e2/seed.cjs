/**
 * 数据灌入助手 —— 通过 SSH 执行 SQL
 * ⛔ 硬约束：只允许 INSERT（灌数据）+ SELECT/SHOW（只读核对），
 *    禁止 UPDATE / DELETE / DROP / ALTER / TRUNCATE，
 *    更不允许修改任何后端代码文件。
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const KEY = path.join(process.env.USERPROFILE, '.ssh', 'hst_e2e.pem');
const HOST = '159.75.129.77';
const DB = '159_75_129_77_88';
const MYSQL = `mysql -u159_75_129_77_88 -paCx5yeKfajRiYGkd -h 127.0.0.1 -N ${DB}`;

/** 执行远程命令（不合并 stderr，避免 SSH 把 stderr 当失败） */
function ssh(cmd, timeout = 60000) {
  try {
    return execFileSync(
      'ssh',
      ['-i', KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
       '-o', 'LogLevel=ERROR', `root@${HOST}`, cmd],
      { encoding: 'utf8', timeout, maxBuffer: 32 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] },
    );
  } catch (e) {
    const err = String(e.stderr || '').trim();
    const out = String(e.stdout || '').trim();
    const msg = err || out || e.message;
    throw new Error(`SSH 执行失败: ${cmd}\n${msg.slice(0, 1200)}`);
  }
}

const ALLOWED = ['SELECT', 'SHOW', 'INSERT', 'DESCRIBE', 'DESC', 'EXPLAIN'];

function assertAllowed(sql) {
  const statements = sql.split(';').map((s) => s.trim()).filter((s) => s && !s.startsWith('--'));
  for (const st of statements) {
    const head = st.split(/[\s\n(]+/, 1)[0].toUpperCase();
    if (ALLOWED.includes(head)) continue;
    throw new Error(`⛔ 只允许 ${ALLOWED.join('/')}，禁止: ${head}`);
  }
}

/** 执行 SQL（UTF-8 安全：本地文件 → scp → 远程 mysql <） */
function runSql(script, { quiet = true } = {}) {
  assertAllowed(script);
  const local = path.join(os.tmpdir(), `_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.sql`);
  const remote = `/tmp/_e2e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.sql`;
  fs.writeFileSync(local, script, 'utf8');
  execFileSync('scp', [
    '-i', KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'LogLevel=ERROR', local, `root@${HOST}:${remote}`,
  ], { encoding: 'utf8', timeout: 60000 });
  try {
    // stderr 重定向到远程文件再读取 —— SSH 的 stderr 会让 execFileSync 判定失败
    try {
      ssh(`${MYSQL} < ${remote} > ${remote}.out 2> ${remote}.err`, 120000);
    } catch {
      /* mysql 返回非 0（SQL 错误）—— 稍后读 .err 文件 */
    }
    let out = '';
    let err = '';
    try { out = String(ssh(`cat ${remote}.out`, 60000)); } catch { /* ignore */ }
    try { err = String(ssh(`cat ${remote}.err`, 60000)); } catch { /* ignore */ }
    try { ssh(`rm -f ${remote} ${remote}.out ${remote}.err`, 60000); } catch { /* ignore */ }
    const cleanErr = err.split('\n').filter((l) => l.trim() && !l.includes('[Warning]')).join('\n');
    if (cleanErr.trim()) {
      throw new Error(`SQL 错误:\n${cleanErr.trim().slice(0, 1500)}`);
    }
    return quiet ? '' : out;
  } finally {
    try { fs.unlinkSync(local); } catch { /* ignore */ }
  }
}

/** SELECT —— 返回行数组（每行以 \t 分隔） */
function sql(query) {
  const out = runSql(`${query};\n`, { quiet: false });
  return String(out).split('\n').map((s) => s.trim()).filter((s) => s.length);
}

function sqlOne(query) {
  const r = sql(query);
  return r.length ? r[0] : null;
}

/** INSERT —— 灌数据 */
function insert(statement) {
  return runSql(`${statement};\n`, { quiet: false });
}

module.exports = { ssh, sql, sqlOne, insert, runSql };
