import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

test('Molly Electron app launches, renders onboarding, and navigates all sections without console errors', async () => {
  const mainEntry = path.resolve(process.cwd(), 'apps/desktop/out/main/index.js');
  const executablePath = path.resolve(process.cwd(), 'apps/desktop/node_modules/electron/dist/electron.exe');
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'molly-e2e-'));
  const electronApp = await electron.launch({
    executablePath,
    args: [mainEntry],
    env: { ...process.env, MOLLY_USER_DATA_DIR: tempUserData },
  });

  const window = await electronApp.firstWindow();
  const consoleErrors: string[] = [];
  window.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  await window.waitForLoadState('domcontentloaded');
  await expect(window.getByText('Welcome to Molly')).toBeVisible({ timeout: 15_000 });

  // Skip onboarding to test main navigation
  await window.getByRole('button', { name: 'Skip for now' }).click();
  await expect(window.getByText('What would you like to build?')).toBeVisible();

  // Navigate to Providers & Models and test saving a key through safeStorage
  await window.getByRole('button', { name: 'Providers & Models' }).click();
  await expect(window.getByText('Provider Catalogue')).toBeVisible();
  await window.getByPlaceholder(/e\.g\.|Paste API key/).fill('AIzaTestKeyForE2EVerification1234');
  await window.getByRole('button', { name: 'Save Key' }).click();
  await expect(window.getByText('Configured Provider Keys (1)')).toBeVisible({ timeout: 10_000 });

  // Navigate to Usage
  await window.getByRole('button', { name: 'Usage' }).click();
  await expect(window.getByText('Usage & Telemetry')).toBeVisible();

  // Navigate to Settings
  await window.getByRole('button', { name: 'Settings' }).click();
  await expect(window.getByText('Appearance & Startup')).toBeVisible();

  // Navigate back to Agent
  await window.getByRole('button', { name: 'Agent', exact: true }).click();
  await expect(window.getByText('What would you like to build?')).toBeVisible();

  // Check Projects, Artifacts, Research, History
  await window.getByRole('button', { name: 'Projects', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Projects' })).toBeVisible();
  await window.getByRole('button', { name: 'Artifacts', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Artifacts' })).toBeVisible();
  await window.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Research Engine' })).toBeVisible();
  await window.getByRole('button', { name: 'History', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Session History' })).toBeVisible();

  // Return to Agent and check Code & Chat tabs
  await window.getByRole('button', { name: 'Agent', exact: true }).click();
  await window.getByRole('button', { name: 'Code', exact: true }).click();
  await window.getByRole('button', { name: 'Chat', exact: true }).click();

  // Submit a prompt and verify message + system error renders cleanly
  const textarea = window.getByPlaceholder(/Describe a coding task|Reply to Molly/);
  await textarea.fill('Hello Molly');
  await textarea.press('Enter');
  await expect(window.getByText('Hello Molly').first()).toBeVisible({ timeout: 10_000 });
  await expect(window.getByText(/No eligible AI model is available/i)).toBeVisible({ timeout: 10_000 });

  await window.screenshot({ path: path.resolve(process.cwd(), 'test-results/molly-desktop.png') });
  await electronApp.close();

  expect(consoleErrors).toEqual([]);
});
