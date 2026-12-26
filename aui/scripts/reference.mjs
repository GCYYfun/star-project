import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export const revision = '3ea7a872c6d1e4ce0176c52925307891dde8d855';
if (!process.argv[2]) throw new Error('请指定包含 Libraries.dev 基准提交的本地 Git 仓库路径');
export const checkout = resolve(process.argv[2]);

export function git(...args) {
  return execFileSync('git', args, {
    cwd: checkout,
    encoding: 'utf8',
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }
  });
}
