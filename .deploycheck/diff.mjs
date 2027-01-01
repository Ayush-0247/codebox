import fs from 'node:fs'; const r = (n) => JSON.parse(fs.readFileSync(`${process.argv[2]}/${n}.json`));
const o = r('old-2'), n = r('new-2'); console.log('===== DIFFERENCES');
for (const k of Object.keys(o.results)) for (const f of ['status', 'stdout', 'compile']) if (String(o.results[k][f]) !== String(n.results[k][f])) console.log(k, f, JSON.stringify(o.results[k][f]), '->', JSON.stringify(n.results[k][f]));
for (const k of Object.keys(o.callbacks)) if (o.callbacks[k] !== n.callbacks[k]) console.log('callback', k, o.callbacks[k], '->', n.callbacks[k]);
for (const x of ['old-1', 'new-1', 'old-2', 'new-2']) { const q = r(x); console.log(x, 'idle', JSON.stringify(q.idleCpuMs30s), 'rss', JSON.stringify(q.rssIdle), JSON.stringify(q.rssAfter), 'load', JSON.stringify(q.load), 'jobLeft', q.jobLeftAfterDelete, 'del2', q.secondDelete); }
