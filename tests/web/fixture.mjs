import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const localBrowsers = resolve('test-results/pw-browsers');
if (existsSync(localBrowsers)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= localBrowsers;
const { chromium } = await import('playwright');

export const python = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python';
export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const profile = async (page) => (await page.request.get('/api/profile')).json();

/** Poll a real HTTP projection. Evaluate the condition on the resolved
 * response, so a pending browser promise cannot satisfy an assertion. */
export async function waitForState(page, predicate, path = '/api/profile') {
  const deadline = Date.now() + 24000;
  do {
    const response = await page.request.get(path);
    if (!response.ok()) throw new Error(`${path} returned ${response.status()}`);
    const value = await response.json();
    if (predicate(value) === true) return value;
    await delay(120);
  } while (Date.now() < deadline);
  throw new Error(`State did not arrive from ${path} for ${predicate}`);
}

export async function island(t, port, interval = 40, { args = [], env = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'star-island-'));
  await mkdir('test-results', { recursive: true });
  const child = spawn(
    python,
    [
      '-u',
      '-m',
      'star_launcher',
      'up',
      'harbor',
      '--port',
      String(port),
      '--interval',
      String(interval),
      '--data',
      dir,
      ...args
    ],
    {
      env: { ...process.env, STAR_CHAT_ENDPOINT: '', OPENAI_API_KEY: '', ...env },
      stdio: ['ignore', 'pipe', 'inherit']
    }
  );
  const exit = once(child, 'exit');
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      if (child.exitCode === null && child.signalCode === null && child.kill('SIGINT')) await exit;
      await rm(dir, { recursive: true, force: true });
    }
  });
  await Promise.race([
    once(child.stdout, 'data'),
    exit.then(() => {
      throw new Error('Service did not start');
    })
  ]);
  browser = await chromium.launch({
    channel: process.env.STAR_BROWSER || undefined,
    headless: true,
    args: ['--enable-unsafe-swiftshader']
  });
  const origin = 'http://127.0.0.1:' + port;
  const errors = [];
  const visit = async (options = {}) => {
    const context = await browser.newContext({ baseURL: origin, ...options });
    context.setDefaultTimeout(20000);
    context.on('weberror', (e) => errors.push(e.error().message));
    const page = await context.newPage();
    if (process.env.STAR_TRACE_LOAD) {
      const start = Date.now();
      const log = (...values) => console.log(Date.now() - start, ...values);
      page.on('console', (e) => log(e.type(), e.text().slice(0, 200)));
      page.on('pageerror', (e) => log('error', e.message));
      page.on('domcontentloaded', () => log('document', new URL(page.url()).pathname));
      page.on('websocket', (ws) => {
        log('connecting');
        ws.on('framesent', ({ payload }) => {
          const body = JSON.parse(String(payload)).payload;
          if (body?.type === 'action') log('sent', body.content.name, body.content.params?.target);
        });
        const seen = new Set();
        ws.on('framereceived', ({ payload }) => {
          const value = JSON.parse(String(payload));
          const name = value.payload?.content?.name || value.payload?.type || value.type;
          if (value.payload?.type === 'outcome') {
            const outcome = value.payload.content;
            log('outcome', outcome.status, outcome.data?.route?.end, outcome.error?.code);
          }
          if (name === 'world.scene') {
            const scene = value.payload.content.data;
            const latest = scene?.facts?.[0];
            if (latest && !seen.has(latest.id)) {
              log('activity', latest.site, latest.at, latest.text);
              seen.add(latest.id);
            }
          }
          if (value.payload?.content?.status === 'rejected') {
            log('rejected', value.payload.content.data?.text);
          }
          if (name && !seen.has(name)) {
            log('received', name);
            seen.add(name);
          }
        });
        ws.on('close', () => log('disconnect'));
      });
    }
    return page;
  };
  return { visit, errors };
}
