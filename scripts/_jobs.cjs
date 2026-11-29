/**
 * 临时 —— 查某个 run 的 job 步骤状态（带重试）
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
  const runs = await api('/repos/Aute1988/hst-app/actions/runs?per_page=2');
  for (const run of runs.workflow_runs || []) {
    console.log('RUN', run.name, run.status, run.conclusion || '-', run.created_at);
    const jobs = await api(
      `/repos/Aute1988/hst-app/actions/runs/${run.id}/jobs?per_page=10`,
    );
    for (const j of jobs.jobs || []) {
      console.log('  JOB', j.name, '|', j.status, '|', j.conclusion || '-');
      for (const s of j.steps || []) {
        console.log('    step:', s.name, '|', s.status, '|', s.conclusion || '-');
      }
    }
  }
})();
