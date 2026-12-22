import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { PATH_LENGTH } from '../src/data/practice/practiceQuestions.js';
import { APP_BASE_PATH } from './route-smoke-plan.mjs';

const PORT = Number(process.env.ASSESSMENT_SMOKE_PORT || 4174);
const BASE_URL = `http://127.0.0.1:${PORT}${APP_BASE_PATH}`;
const PACKAGE_DIR = process.cwd();
const SERVER_TIMEOUT_MS = 45000;

function startPreviewServer() {
  const viteBin = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
  return spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT)], {
    cwd: PACKAGE_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0' },
  });
}

async function serverReady() {
  try {
    return (await fetch(`${BASE_URL}/`)).ok;
  } catch {
    return false;
  }
}

async function waitForServer() {
  const startedAt = Date.now();
  while (Date.now() - startedAt < SERVER_TIMEOUT_MS) {
    if (await serverReady()) return;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for preview server at ${BASE_URL}`);
}

async function openAssessment(page, lessonId) {
  const response = await page.goto(`${BASE_URL}/animation/${lessonId}/questions`, {
    waitUntil: 'domcontentloaded',
  });
  assert.equal(response?.status(), 200, `${lessonId} assessment route should return HTTP 200`);
  await page.locator('.ua-assessment-panel').waitFor({ state: 'visible' });
}

async function verifyQuestionPath(page) {
  const path = page.locator('.ua-practice');
  await path.waitFor({ state: 'visible' });
  assert.equal(await path.locator('.ua-practice-path li').count(), PATH_LENGTH, 'the question path should show every step');
  const choices = path.locator('.ua-practice-choices button');
  for (let index = 0; index < await choices.count() && !(await path.locator('.is-right').count()); index += 1) await choices.nth(index).click();
  await path.locator('.ua-practice-note.is-right').waitFor({ state: 'visible' });
}

async function verifyRecallCards(page) {
  await page.getByText('Recall cards').click();
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await page.locator('.ua-recall .ua-practice-note').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'I knew it' }).click();
  await page.getByRole('button', { name: 'Show the answer' }).waitFor({ state: 'visible' });
}

async function openScenarios(page) {
  await page.getByText('Real situations').click();
}

async function verifyScenarioPagination(page) {
  await openAssessment(page, 'time-series-forecasting-track');
  await openScenarios(page);
  const pager = page.locator('nav[aria-label="Scenario pages"]');
  await pager.waitFor({ state: 'visible' });
  await pager.getByRole('button', { name: 'Next →' }).click();
  await pager.getByText(/Scenarios 5-/).waitFor({ state: 'visible' });
}

async function run() {
  const server = startPreviewServer();

  try {
    await waitForServer();
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    await openAssessment(page, 'probability-distributions');
    assert.ok(await page.locator('.ua-visual-plot').count(), 'visual-state scenario should render a compact plot');
    await verifyQuestionPath(page);
    await verifyRecallCards(page);
    await verifyScenarioPagination(page);

    await browser.close();
  } finally {
    server.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      sleep(4000),
    ]);
  }
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
