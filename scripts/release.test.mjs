import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const history = '## [1.0.0](https://github.com/0xkangl/SKILLS/releases/tag/v1.0.0) (2025-01-01)\n\n旧记录\n';

function fixture(t, messages = ['docs(skill): 更新规范']) {
  const dir = mkdtempSync(join(tmpdir(), 'release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'repo');
  const remote = join(dir, 'origin.git');
  mkdirSync(cwd);
  const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file' };
  function run(args, input = 'y\n', success = true) {
    const [program, ...rest] = args;
    const result = spawnSync(program, rest, { cwd, env, input, encoding: 'utf8', timeout: 15000 });
    if (result.error) throw result.error;
    assert.equal(result.status === 0, success, args.join(' ') + '\n' + result.stdout + result.stderr);
    return result.stdout.trim();
  }
  const git = (...args) => run(['git', ...args]);
  const write = (file, text) => writeFileSync(join(cwd, file), text);
  const read = file => readFileSync(join(cwd, file), 'utf8');
  mkdirSync(join(cwd, 'scripts'));
  mkdirSync(join(cwd, '.claude-plugin'));
  for (const path of ['Makefile', 'scripts/release.mjs']) {
    copyFileSync(new URL('../' + path, import.meta.url), join(cwd, path));
  }
  write('version.txt', '1.0.0\n');
  write('.claude-plugin/plugin.json', '{"name":"kang-skills","version":"1.0.0"}\n');
  write('CHANGELOG.md', '# Changelog\n\n' + history);
  git('init', '-b', 'main');
  git('init', '--bare', remote);
  git('remote', 'add', 'origin', remote);
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.org');
  git('add', '.');
  git('commit', '-m', 'chore(main): release 1.0.0');
  git('tag', 'v1.0.0');
  for (const message of messages) git('commit', '--allow-empty', '-m', message);
  git('push', '-u', 'origin', 'main', '--tags');
  return { git, run, write, read, remote, cwd, env };
}

for (const [action, answer, expected] of [
  ['确认', 'y\n', /已推送 v2\.0\.0/],
  ['回车取消', '\n', /已取消发布/],
]) {
  test(action + '后无需关闭标准输入即可退出', async t => {
    const { cwd, env } = fixture(t);
    const child = spawn(process.execPath, ['scripts/release.mjs', 'major'], { cwd, env, timeout: 5000 });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { output += chunk; });
    child.stdin.write(answer);
    const [code, signal] = await once(child, 'close');
    assert.match(output, expected);
    assert.equal(code, 0, '退出信号 ' + signal + '\n' + output);
  });
}

for (const [args, version] of [
  [['patch'], '1.0.1'], [['minor'], '1.1.0'], [['major'], '2.0.0'], [['release', 'VERSION=1.2.3'], '1.2.3'],
]) {
  test('make ' + args.join(' ') + ' 发布纯文档更新并同步版本', t => {
    const { git, run, read } = fixture(t);
    const tag = 'v' + version;
    run(['make', ...args]);

    const head = git('rev-parse', 'HEAD');
    assert.equal(git('rev-parse', tag + '^{commit}'), head);
    assert.equal(git('ls-remote', 'origin', 'refs/heads/main'), head + '\trefs/heads/main');
    assert.equal(git('ls-remote', 'origin', 'refs/tags/' + tag), git('rev-parse', tag) + '\trefs/tags/' + tag);
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(read('version.txt').trim(), version);
    assert.equal(JSON.parse(read('.claude-plugin/plugin.json')).version, version);
    const changelog = read('CHANGELOG.md');
    assert.ok(changelog.includes('## [' + version + ']'));
    assert.ok(changelog.endsWith(history));
    git('checkout', '--detach', tag);
    const notes = run(['node', 'scripts/release.mjs', '--notes', tag]);
    assert.match(notes, /更新规范/);
    assert.doesNotMatch(notes, /旧记录/);
    assert.ok(changelog.includes(notes));
    run(['node', 'scripts/release.mjs', '--notes', 'v9.0.0'], '', false);
  });
}

test('预览覆盖非标准提交和两种破坏性变更，取消后不写入', t => {
  const { git, run } = fixture(t, [
    'feat(parser)!: 更换接口', 'fix(api): 更新返回值\n\nBREAKING CHANGE: 旧值失效',
    'docs(skill): 修改说明', '未分类内容',
  ]);
  const head = git('rev-parse', 'HEAD');
  const preview = run(['make', 'minor', 'DRY_RUN=1']);
  assert.match(preview, /1\.1\.0/);
  assert.match(preview, /破坏性变更/);
  for (const text of ['更换接口', '更新返回值', '修改说明', '未分类内容']) {
    assert.equal(preview.split(text).length, 2, text);
  }
  assert.ok(preview.includes(git('rev-parse', '--short', 'HEAD')));
  run(['make', 'major'], 'n\n');
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(git('tag'), 'v1.0.0');
  assert.equal(git('ls-remote', 'origin', 'refs/heads/main'), head + '\trefs/heads/main');
});

for (const [name, prepare, args = ['patch']] of [
  ['缺少版本', null, ['release']],
  ['版本号有前导零', null, ['release', 'VERSION=1.01.0']],
  ['版本回退', null, ['release', 'VERSION=0.9.0']],
  ['无新增提交', null],
  ['工作区不干净', ({ write }) => write('changes', '未提交')],
  ['非主分支', ({ git }) => git('checkout', '-b', 'other')],
  ['本地领先', ({ git }) => git('commit', '--allow-empty', '-m', 'fix: 本地改动')],
  ['远端标签冲突', ({ git }) => git('push', 'origin', 'HEAD:refs/tags/v1.0.1')],
  ['远端已有更高正式版本', ({ git }) => git('push', 'origin', 'HEAD:refs/tags/v2.0.0')],
  ['插件版本不一致', ({ write, git }) => {
    write('.claude-plugin/plugin.json', '{"name":"kang-skills","version":"0.9.9"}\n');
    git('commit', '-am', 'chore: 修改插件版本');
    git('push', 'origin', 'main');
  }],
]) {
  test('拒绝发布并保持原状：' + name, t => {
    const repo = fixture(t, name === '无新增提交' ? [] : undefined);
    const { git, run } = repo;
    prepare?.(repo);
    const state = () => [git('show-ref', '--heads', '--tags'), git('status', '--porcelain'), git('ls-remote', 'origin')];
    const before = state();
    run(['make', ...args], 'y\n', false);
    assert.deepEqual(state(), before);
  });
}

test('远端拒绝标签时，main 也不前进', t => {
  const { git, run, remote } = fixture(t);
  const before = git('ls-remote', 'origin');
  writeFileSync(join(remote, 'hooks/update'), '#!/bin/sh\ncase "$1" in refs/tags/*) exit 1;; esac\n', { mode: 0o755 });

  run(['make', 'patch'], 'y\n', false);

  assert.equal(git('ls-remote', 'origin'), before);
});

test('发布说明校验拒绝正文为空的本期记录，不能借用上期内容', t => {
  const { git, run, write } = fixture(t);
  write('version.txt', '1.0.1\n');
  write('.claude-plugin/plugin.json', '{"name":"kang-skills","version":"1.0.1"}\n');
  write('CHANGELOG.md', '# Changelog\n\n## [1.0.1](https://github.com/0xkangl/SKILLS/compare/v1.0.0...v1.0.1) (2025-01-02)\n\n' + history);
  git('commit', '-am', 'chore(release): v1.0.1');
  git('tag', 'v1.0.1');
  git('checkout', '--detach', 'v1.0.1');

  run(['node', 'scripts/release.mjs', '--notes', 'v1.0.1'], '', false);
});
