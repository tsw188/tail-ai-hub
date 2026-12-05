import { readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { Script } from 'node:vm';

const base = new URL('../static/', import.meta.url);
const modules = [
  '00_state_markdown', '10_shell_threads', '20_messages_modes', '30_usage_analytics',
  '40_settings_history', '50_live_sessions', '60_composer_commands', '70_pty_bootstrap', '90_events_init',
].map(name => `${name}.js`);
const asset = name => new URL(name, base);
function publish(name, data) {
  const temporary = asset(`${name}.${process.pid}.tmp`);
  writeFileSync(temporary, data, {flag: 'wx'});
  renameSync(temporary, asset(name));
}

try {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 1 && args[0] === '--check')) throw Error('仅支持 --check 参数');
  const actual = readdirSync(asset('src/')).filter(name => name.endsWith('.js')).sort();
  if (actual.join() !== modules.join()) throw Error('static/src 与固定模块清单不一致');
  const parts = modules.map(name => {
    const text = readFileSync(asset(`src/${name}`), 'utf8');
    new Script(text, {filename: name});
    return text;
  });
  const script = "(() => {\n  'use strict';\n" + parts.join('') + '})();\n';
  new Script(script, {filename: 'static/app.js'});
  const bytes = Buffer.from(script);
  if (args.length) {
    if (!bytes.equals(readFileSync(asset('app.js')))) throw Error('static/app.js 与源码不一致');
  } else {
    publish('app.js', bytes);
  }
  console.log(args.length ? '模块语法与产物一致性通过' : '已重建 app.js');
} catch (error) {
  console.error(`${error.message}；请核对源码并重新运行 node scripts/build_app_js.mjs`);
  process.exitCode = 1;
}
