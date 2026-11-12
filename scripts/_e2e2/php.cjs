/**
 * 生成远程临时 PHP 灌数据脚本（只调用后端**已有**的服务，不改任何后端代码）
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const KEY = path.join(process.env.USERPROFILE, '.ssh', 'hst_e2e.pem');
const HOST = '159.75.129.77';
const APP = '/www/wwwroot/159.75.129.77_88';

const PHP = `<?php
// ⛔ 临时测试辅助脚本（放在 /tmp，不属于后端源码，不修改任何后端文件）
// 只调用后端**已有**的服务类，模拟后台管理员操作 + 灌入测试资金。
require '${APP}/vendor/autoload.php';
$app = new \\think\\App();
$app->initialize();

$cmd = $argv[1] ?? '';
$uid = (int)($argv[2] ?? 0);

try {
    switch ($cmd) {
        case 'smrz_approve': {
            $smrz = \\app\\api\\model\\UserSmrz::where('user_id', '=', $uid)->find();
            if (!$smrz) { echo json_encode(['ok'=>false,'msg'=>'no smrz row'], JSON_UNESCAPED_UNICODE); exit; }
            $r = \\app\\api\\service\\SmrzAuditService::handle((int)$smrz->id, 1, 'E2E 审核通过', 0, 'E2E');
            echo json_encode(['ok'=>(bool)$r['ok'],'msg'=>$r['msg']], JSON_UNESCAPED_UNICODE);
            break;
        }
        case 'credit': {
            $cur  = $argv[3] ?? 'CNY';
            $amt  = (float)($argv[4] ?? 0);
            $cj   = (int)($argv[5] ?? 1);
            $ok = \\app\\api\\service\\FiatDepositService::credit($uid, $cur, $amt, $cj, 'E2E_'.time(), 'E2E 灌入测试资金');
            echo json_encode(['ok'=>(bool)$ok], JSON_UNESCAPED_UNICODE);
            break;
        }
        case 'exchange_probe': {
            // 复现 Fund::createExchange 的写库序列，定位 10501 未知列
            $from = 'CNY'; $to = 'USD'; $amount = 100.0;
            $rate = \\app\\api\\model\\CurrencyRate::rate($from, $to);
            $get = round($amount * $rate, 2);
            $sn = 'E2EP' . time();
            $ok = \\app\\api\\service\\FiatDepositService::credit($uid, $from, -$amount, 32, $sn, '兑换支出');
            $ok2 = \\app\\api\\service\\FiatDepositService::credit($uid, $to, $get, 4, $sn, '兑换收入');
            $order = new \\app\\api\\model\\ExchangeOrder();
            $order->user_id = $uid;
            $order->order_sn = $sn;
            $order->fcode = $from;
            $order->tcode = $to;
            $order->from_amount = $amount;
            $order->to_amount = $get;
            $order->rate = $rate;
            $order->fee = 0;
            $order->status = 1;
            $order->create_time = time();
            $order->save();
            echo json_encode(['ok'=>true,'rate'=>$rate,'get'=>$get,'credit'=>$ok,'credit2'=>$ok2], JSON_UNESCAPED_UNICODE);
            break;
        }
        case 'clear_cache': {
            \\think\\facade\\Cache::clear();
            echo json_encode(['ok'=>true], JSON_UNESCAPED_UNICODE);
            break;
        }
        default:
            echo json_encode(['ok'=>false,'msg'=>'unknown cmd'], JSON_UNESCAPED_UNICODE);
    }
} catch (\\Throwable $e) {
    echo json_encode([
        'ok'=>false,
        'msg'=>$e->getMessage(),
        'file'=>$e->getFile(),
        'line'=>$e->getLine(),
        'trace'=>array_slice(explode("\\n", $e->getTraceAsString()), 0, 6),
    ], JSON_UNESCAPED_UNICODE);
}
`;

function push() {
  const local = path.join(os.tmpdir(), `_e2e_php_${Date.now()}.php`);
  fs.writeFileSync(local, PHP, 'utf8');
  const remote = '/tmp/_e2e_seed_helper.php';
  execFileSync('scp', ['-i', KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'LogLevel=ERROR', local, `root@${HOST}:${remote}`], { encoding: 'utf8', timeout: 60000 });
  try { fs.unlinkSync(local); } catch { /* ignore */ }
  return remote;
}

function php(cmd, ...args) {
  const remote = push();
  const out = execFileSync('ssh', ['-i', KEY, '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'LogLevel=ERROR', `root@${HOST}`, `cd ${APP} && php ${remote} ${cmd} ${args.join(' ')} 2>/dev/null`],
  { encoding: 'utf8', timeout: 60000 });
  try {
    return JSON.parse(String(out).trim());
  } catch {
    return { ok: false, msg: String(out).slice(0, 900) };
  }
}

module.exports = { php, push };
