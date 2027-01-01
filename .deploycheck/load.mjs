import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const { BASE, AUTH_TOKEN, WORKER_C, API_C, REDIS_C } = process.env;
const H = { 'X-Auth-Token': AUTH_TOKEN, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (...a) => { try { return execFileSync(a[0], a.slice(1), { encoding: 'utf8' }).trim(); } catch { return ''; } };
const usec = (p) => { try { return Number(/usage_usec (\d+)/.exec(fs.readFileSync(`${p}/cpu.stat`, 'utf8'))[1]); } catch { return 0; } };
const scope = (c) => `/sys/fs/cgroup/system.slice/docker-${sh('docker', 'inspect', '-f', '{{.Id}}', c)}.scope`;
const dirs = { worker: '/sys/fs/cgroup/worker', boxes: '/sys/fs/cgroup/isolate', api: scope(API_C), redis: scope(REDIS_C) };
const cpu = () => Object.fromEntries(Object.entries(dirs).map(([k, d]) => [k, usec(d)]));
const delta = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, Math.round((b[k] - a[k]) / 1000)]));
const anon = () => { try { return Math.round(Number(/^anon (\d+)/m.exec(fs.readFileSync('/sys/fs/cgroup/worker/memory.stat', 'utf8'))[1]) / 1048576); } catch { return -1; } };
const rss = () => ({ ...rss0(), worker: anon() });
const rss0 = () => Object.fromEntries([['worker', WORKER_C], ['api', API_C], ['redis', REDIS_C]].map(([k, c]) => [k, Math.round(sh('docker', 'top', c, '-eo', 'pid,rss').split('\n').slice(1).reduce((s, l) => s + Number(l.trim().split(/\s+/)[1] || 0), 0) / 1024)]));
const run = async (language_id, source_code, stdin = '', extra = {}) => {
  const r = await (await fetch(`${BASE}/submissions?wait=true`, { method: 'POST', headers: H, body: JSON.stringify({ language_id, source_code, stdin, ...extra }) })).json();
  return r;
};
const P = {
  c: [50, '#include <stdio.h>\nint main(){long a,b;scanf("%ld %ld",&a,&b);printf("%ld\\n",a+b);}'],
  cpp: [54, '#include <bits/stdc++.h>\nusing namespace std;int main(){long a,b;cin>>a>>b;vector<long>v{a,b};cout<<accumulate(v.begin(),v.end(),0L)<<endl;}'],
  java: [62, 'import java.util.*;public class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);System.out.println(s.nextLong()+s.nextLong());}}'],
  python: [71, 'a,b=map(int,input().split())\nprint(a+b)'],
  js: [63, 'const [a,b]=require("fs").readFileSync(0,"utf8").split(" ").map(Number);console.log(a+b)'],
  ts: [74, 'const x: number[] = [20, 22]; console.log(x[0] + x[1]);'],
  cpp_compile_error: [54, 'int main(){ return x }'],
  c_segfault: [50, 'int main(){int*p=0;*p=1;return 0;}'],
  python_exception: [71, 'raise ValueError("x")'],
  python_timeout: [71, 'while True: pass', { cpu_time_limit: 1, wall_time_limit: 3 }],
  cpp_memory: [54, '#include <bits/stdc++.h>\nint main(){std::vector<char*>v;for(;;){char*p=new char[1<<20];memset(p,1,1<<20);v.push_back(p);}}', { memory_limit: 64000 }],
  wrong_answer: [71, 'print(1)', { expected_output: '2' }],
  cpp_user_fn_connect: [54, '#include <iostream>\nint connect(int a,int b){return a+b;}\nint main(){int p=1;std::cout<<connect(p,2);}'],
  java_reflect: [62, 'import java.lang.reflect.Array;public class Main{public static void main(String[] x){System.out.println(Array.getLength(new int[3]));}}'],
  python_subprocess: [71, 'import subprocess\nprint(subprocess.run(["echo","hi"],capture_output=True,text=True).stdout)'],
  python_network: [71, 'import socket\ns=socket.socket()\ns.settimeout(2)\ntry:\n  s.connect(("1.1.1.1",80));print("OPEN")\nexcept OSError as e: print("blocked")'],
};
const out = { results: {} };
out.rssIdle = rss();
let a = cpu(); await sleep(30000); out.idleCpuMs30s = delta(a, cpu());
for (const [k, [id, src, extra]] of Object.entries(P)) { const r = await run(id, src, '20 22', extra || {}); out.results[k] = { status: r.status?.description, stdout: r.stdout, compile: (r.compile_output || '').slice(0, 80), time: r.time, mem: r.memory, message: r.message }; }
// Equal load: 120 runs, 4 at a time, distinct sources so nothing comes from the build cache.
a = cpu(); let t = Date.now(); const jobs = []; const ids = ['c', 'cpp', 'java', 'python', 'js', 'python'];
for (let i = 0; i < 120; i++) { const k = ids[i % 6]; jobs.push([P[k][0], (k === 'python' ? '# ' : '// ') + i + '\n' + P[k][1]]); }
let ok = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) { const [id, s] = jobs.shift(); const r = await run(id, s, '20 22'); if (r.stdout?.trim() === '42') ok++; } }));
out.load = { ok, seconds: (Date.now() - t) / 1000, cpuMs: delta(a, cpu()) }; out.rssAfter = rss();
// Batch and delete
const b = await (await fetch(`${BASE}/batches`, { method: 'POST', headers: H, body: JSON.stringify({ language_id: 54, source_code: P.cpp[1], testcases: [{ stdin: '1 2' }, { stdin: '3 4' }] }) })).json();
let st; for (let i = 0; i < 20; i++) { st = await (await fetch(`${BASE}/batches?batchId=${b.batchId}&wait=5000`, { headers: H })).json(); if (st.finished_at) break; }
out.results.batch = { status: st.status, stdout: JSON.stringify(st.results?.map((r) => [r.status, r.stdout])) };
const d = await run(71, 'print("bye")'); const del = async () => (await fetch(`${BASE}/submissions/${d.token}`, { method: 'DELETE', headers: H })).status;
const key = () => sh('docker', 'exec', REDIS_C, 'redis-cli', 'exists', `bull:submissions:${d.token}`);
out.results.delete = { status: await del(), stdout: (await fetch(`${BASE}/submissions/${d.token}`, { headers: H })).status }; out.jobLeftAfterDelete = key(); out.secondDelete = await del();
out.callbacks = {}; for (const u of ['https://example.com/cb', 'http://example.com/cb', 'http://backend:4000/cb', 'http://8.8.8.8/cb', 'http://10.0.0.5/cb', 'http://127.0.0.2/cb', 'http://100.64.1.1/cb', 'http://app.lan/cb']) out.callbacks[u] = (await fetch(`${BASE}/submissions`, { method: 'POST', headers: H, body: JSON.stringify({ language_id: 71, source_code: 'print(1)', callback_url: u }) })).status;
fs.writeFileSync(process.argv[2], JSON.stringify(out)); console.log(JSON.stringify(out));
