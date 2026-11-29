/**
 * 临时 —— 查 GitHub Actions 运行状态（带重试，规避本机网络抖动）
 */
const https = require('node:https');
const token = process.env.GITHUB_TOKEN;

function api(path, tries = 5) {
  return new Promise((res) => {
    const attempt = (n) => {
      const r = https.request(
        {
          hostname: 'api.github.com',
          path,
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'hst',
          },
        },
        (x) => {
          let d = '';
          x.on('data', (c) => (d += c));
          x.on('end', () => {
            try {
              res(JSON.parse(d));
            } catch (e) {
              res({ error: e.message });
            }
          });
        },
      );
      r.on('error', (e) => {
        if (n > 1) setTimeout(() => attempt(n - 1), 3000);
        else res({ error: e.message });
      });
      r.end();
    };
    attempt(tries);
  });
}

(async () => {
  const runs = await api('/repos/Aute1988/hst-app/actions/runs?per_page=4');
  if (!runs.workflow_runs) {
    console.log('ERR', JSON.stringify(runs).slice(0, 200));
    return;
  }
  runs.workflow_runs.forEach((r) =>
    console.log(
      r.name,
      '|',
      r.status,
      '|',
      r.conclusion || '-',
      '|',
      r.created_at,
      '|',
      r.head_sha.slice(0, 7),
    ),
  );
})();
