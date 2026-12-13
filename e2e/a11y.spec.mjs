import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installFakeSupabase, makeState } from './fake-supabase.mjs';

// Problemas graves de acessibilidade (axe: impacto "serious" ou "critical") nas telas principais.
async function audit(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  return violations
    .filter((v) => ['serious', 'critical'].includes(v.impact))
    .map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.length}) → ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
    );
}

test('tela de login', async ({ page }) => {
  await installFakeSupabase(page, makeState());
  await page.goto('./');
  await page.getByRole('button', { name: 'Entrar no sistema' }).waitFor();
  expect(await audit(page)).toEqual([]);
});

test('programação e atendimento do pipeiro', async ({ page }) => {
  const state = makeState({ admin: false });
  await installFakeSupabase(page, state);
  await page.goto('./');
  await page.getByLabel('E-mail').fill(state.user.email);
  await page.getByLabel('Senha', { exact: true }).fill('senha-correta');
  await page.getByRole('button', { name: 'Entrar no sistema' }).click();
  await page.getByText('Lavagem da Praça Central').first().waitFor();
  expect(await audit(page)).toEqual([]);
  await page
    .locator('article')
    .filter({ hasText: 'Lavagem da Praça Central' })
    .getByRole('button', { name: 'Iniciar serviço' })
    .click();
  await page.getByRole('dialog').waitFor();
  expect(await audit(page)).toEqual([]);
});

test('telas do administrador: programação, resumo e administração', async ({ page }) => {
  const state = makeState();
  await installFakeSupabase(page, state);
  await page.goto('./');
  await page.getByLabel('E-mail').fill(state.user.email);
  await page.getByLabel('Senha', { exact: true }).fill('senha-correta');
  await page.getByRole('button', { name: 'Entrar no sistema' }).click();
  await page.getByText('Lavagem da Praça Central').first().waitFor();
  expect(await audit(page)).toEqual([]);
  await page.getByRole('button', { name: 'Resumo e CSV' }).click();
  await page.getByRole('heading', { name: 'Indicadores por equipe' }).waitFor();
  expect(await audit(page)).toEqual([]);
  await page
    .getByRole('navigation', { name: 'Lavagens' })
    .getByRole('button', { name: 'Administração' })
    .click();
  await page.getByRole('heading', { name: 'Equipes e acessos do piloto' }).waitFor();
  expect(await audit(page)).toEqual([]);
});
