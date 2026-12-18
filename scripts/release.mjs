import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const repository = 'https://github.com/0xkangl/SKILLS';
const pluginPath = '.claude-plugin/plugin.json';
const files = [pluginPath, 'version.txt', 'CHANGELOG.md'];
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] }).trimEnd();
}

function requireState(ok, message) {
  if (!ok) throw new Error(message);
}

function readRelease() {
  const plugin = JSON.parse(readFileSync(pluginPath, 'utf8'));
  const current = readFileSync('version.txt', 'utf8').trim();
  const changelog = readFileSync('CHANGELOG.md', 'utf8');
  const first = changelog.match(/^## \[([^\]]+)\].*$/m);
  requireState(versionPattern.test(current) && plugin.version === current && first?.[1] === current,
    '请核对 plugin.json、version.txt 和 CHANGELOG.md 的版本。');
  return { plugin, current, changelog, first };
}

function notes(tag) {
  const { current, changelog, first } = readRelease();
  requireState(tag === 'v' + current, '标签与插件版本不一致。');
  const body = changelog.slice(first.index + first[0].length).split(/^## /m, 1)[0].trim();
  requireState(body, '发布说明为空。');
  return body;
}

function isNewer(candidate, current) {
  const parts = current.split('.').map(BigInt);
  const next = candidate.split('.').map(BigInt);
  const difference = next.findIndex((value, i) => value !== parts[i]);
  return difference >= 0 && next[difference] > parts[difference];
}

function nextVersion(current, request) {
  const index = ['major', 'minor', 'patch'].indexOf(request);
  const parts = current.split('.').map(BigInt);
  if (index >= 0) {
    parts[index]++;
    parts.fill(0n, index + 1);
    return parts.join('.');
  }
  requireState(versionPattern.test(request), '请使用 make release VERSION=X.Y.Z 或 make patch / minor / major。');
  requireState(isNewer(request, current), '目标版本必须高于当前版本。');
  return request;
}

function checkWorkspace() {
  requireState(git('branch', '--show-current') === 'main', '请在 main 分支发版。');
  requireState(!git('status', '--porcelain', '--untracked-files=all'), '工作区存在未提交改动。');
  return git('rev-parse', 'HEAD');
}

function checkRemote(head, previous, tag) {
  const refs = new Map(git('ls-remote', 'origin', 'refs/heads/main', 'refs/tags/v*')
    .split('\n').map(line => line.split('\t').reverse()));
  requireState(refs.get('refs/heads/main') === head, '请先同步本地和远端 main。');
  const base = 'refs/tags/' + previous;
  requireState(refs.has(base) && refs.get(base) === git('rev-parse', base), '请同步上个版本标签 ' + previous);
  git('merge-base', '--is-ancestor', base, head);
  for (const ref of refs.keys()) {
    const version = ref.slice('refs/tags/v'.length);
    if (ref.startsWith('refs/tags/v') && versionPattern.test(version) && isNewer(version, previous.slice(1))) {
      throw new Error('远端已有更高正式版本 v' + version + '，请先核对发版记录。');
    }
  }
  requireState(!refs.has('refs/tags/' + tag) && !git('tag', '--list', tag), '版本标签已存在 ' + tag);
}

const categories = new Map([
  ['breaking', '⚠️ 破坏性变更'], ['feat', '✨ 新增功能'], ['fix', '🐛 问题修复'],
  ['perf', '⚡ 性能优化'], ['refactor', '♻️ 重构优化'], ['docs', '📝 文档与规范'],
  ['chore', '🔧 工程维护'], ['test', '✅ 测试'], ['other', '其他变更'],
]);

function collectChanges(previous, head) {
  const fields = git('log', '--no-show-signature', '--no-merges', '-z', '--format=%H%x00%s%x00%b', 'refs/tags/' + previous + '..' + head).split('\0');
  const groups = new Map();
  for (let i = 0; i + 2 < fields.length; i += 3) {
    const [sha, subject, body] = fields.slice(i, i + 3);
    if (/^chore\((release|main)\): (release )?v?\d+\.\d+\.\d+$/.test(subject)) continue;
    const [, type, scope, breaking, title] = subject.match(/^(\w+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/) ?? [];
    const footer = body.match(/^BREAKING[ -]CHANGE:\s*(.+)$/m);
    let group = ['build', 'ci'].includes(type) ? 'chore' : type;
    if (!categories.has(group)) group = 'other';
    if (breaking || footer) group = 'breaking';
    const prefix = scope ? '**' + scope + '** · ' : '';
    const detail = footer ? ' — ' + footer[1] : '';
    const link = '[' + sha.slice(0, 7) + '](' + repository + '/commit/' + sha + ')';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push('- ' + prefix + (title ?? subject) + detail + ' (' + link + ')');
  }
  requireState(groups.size, '没有可发布的新增提交。');
  const sections = [];
  for (const [key, label] of categories) {
    if (groups.has(key)) sections.push('### ' + label + '\n\n' + groups.get(key).join('\n'));
  }
  return { body: sections.join('\n\n'), breaking: groups.has('breaking') };
}

async function confirm(tag) {
  process.stdout.write('确认提交并推送 main 和 ' + tag + '？[y/N] ');
  const lines = createInterface({ input: process.stdin });
  try {
    for await (const answer of lines) return /^(y|yes)$/i.test(answer.trim());
    return false;
  } finally {
    lines.close();
  }
}

async function release(request, dryRun) {
  requireState(request, '请指定 VERSION=X.Y.Z。');
  const head = checkWorkspace();
  const { plugin, current, changelog, first } = readRelease();
  const next = nextVersion(current, request);
  const previous = 'v' + current;
  const tag = 'v' + next;
  checkRemote(head, previous, tag);
  const { body, breaking } = collectChanges(previous, head);
  const url = repository + '/compare/' + previous + '...' + tag;
  const date = new Date().toISOString().slice(0, 10);
  const entry = '## [' + next + '](' + url + ') (' + date + ')\n\n' + body + '\n\n[完整变更](' + url + ')';
  console.log(previous + ' → ' + tag + '\n' + files.join(', ') + '\n\n' + entry);
  if (breaking && next.split('.')[0] === current.split('.')[0]) {
    console.warn('警告：包含破坏性变更，未升级主版本。');
  }
  if (dryRun) return;
  if (!await confirm(tag)) return console.log('已取消发布。');

  requireState(checkWorkspace() === head, '预览后 HEAD 已改变，请重新发布。');
  checkRemote(head, previous, tag);
  writeFileSync(pluginPath, JSON.stringify({ ...plugin, version: next }, null, 2) + '\n');
  writeFileSync('version.txt', next + '\n');
  writeFileSync('CHANGELOG.md', changelog.slice(0, first.index) + entry + '\n\n' + changelog.slice(first.index));
  git('commit', '--only', '-m', 'chore(release): ' + tag, '--', ...files);
  git('tag', '-a', tag, '-m', tag);
  try {
    git('push', '--atomic', '--no-follow-tags', 'origin', 'refs/heads/main', 'refs/tags/' + tag);
  } catch (error) {
    console.error('已保留本地提交和标签。核对远端后可重试 git push --atomic origin main refs/tags/' + tag);
    throw error;
  }
  console.log('已推送 ' + tag + '，请在 GitHub Actions 核对发布结果。');
}

try {
  const [request, option, ...extra] = process.argv.slice(2);
  requireState(!extra.length, '参数过多。');
  if (request === '--notes') {
    console.log(notes(option));
  } else {
    requireState(!option || option === '--dry-run', '未知参数。');
    requireState(['0', '1'].includes(process.env.DRY_RUN ?? '0'), 'DRY_RUN 仅接受 0 或 1。');
    await release(request, option === '--dry-run' || process.env.DRY_RUN === '1');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
