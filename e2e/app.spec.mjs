import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import {
  completedVisit,
  fakeBrowserPush,
  installFakeSupabase,
  makeState,
} from './fake-supabase.mjs';

async function login(page, state, password = 'senha-correta') {
  await installFakeSupabase(page, state);
  await page.goto('./');
  await page.getByLabel('E-mail').fill(state.user.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar no sistema' }).click();
}

test('senha errada mostra aviso e mantém a tela de login', async ({ page }) => {
  await login(page, makeState(), 'errada');
  await expect(page.getByRole('button', { name: 'Entrar no sistema' })).toBeVisible();
  await expect(page.getByText(/senha|credenciais|inválid/i).first()).toBeVisible();
});

test('administrador vê a programação e as pendências em aberto', async ({ page }) => {
  await login(page, makeState());
  await expect(page.getByText('Lavagem da Praça Central').first()).toBeVisible();
  const backlog = page.getByRole('region', { name: 'Pendências em aberto' });
  await expect(backlog.getByText('Lavagem do Terminal')).toBeVisible();
  // O menu mostra quantas pendências estão em aberto, em qualquer aba.
  await expect(
    page
      .getByRole('navigation', { name: 'Lavagens' })
      .getByRole('button', { name: /Programação 1 pendências em aberto/ }),
  ).toBeVisible();
});

test('pipeiro inicia e finaliza um serviço com água, reabastecimentos e justificativa', async ({
  page,
}) => {
  const state = makeState({ admin: false });
  await login(page, state);
  const job = page.locator('article').filter({ hasText: 'Lavagem da Praça Central' });
  await expect(job).toBeVisible();
  await job.getByRole('button', { name: 'Iniciar serviço' }).click();

  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Iniciar serviço' }).click();
  await expect.poll(() => state.saved.at(-1)?.status).toBe('in_progress');

  // Sem água informada, a finalização é recusada e o serviço continua aberto.
  if (!(await dialog.isVisible()))
    await page
      .getByRole('button', { name: /Continuar atendimento/ })
      .first()
      .click();
  await dialog.getByRole('button', { name: 'Finalizar atendimento' }).click();
  await expect(dialog.getByRole('button', { name: 'Finalizar atendimento' })).toBeVisible();
  expect(state.saved.at(-1).status).toBe('in_progress');

  await dialog.getByLabel(/Água utilizada/).fill('8000');
  await dialog.getByLabel(/Reabastecimentos/).fill('0');
  await dialog
    .getByLabel(/Justificativa quando não houver foto/)
    .fill('Câmera do celular com defeito hoje.');
  await dialog.getByRole('button', { name: 'Finalizar atendimento' }).click();
  await expect.poll(() => state.saved.at(-1)?.status).toBe('completed');
  const saved = state.saved.at(-1);
  expect(saved.water_liters).toBe(8000);
  expect(saved.refills).toBe(0);
  expect(saved.job_id).toBe('j-today');
});

test('sem internet o início fica na fila e é enviado ao reconectar', async ({ page, context }) => {
  const state = makeState({ admin: false });
  await login(page, state);
  const job = page.locator('article').filter({ hasText: 'Lavagem da Praça Central' });
  await job.getByRole('button', { name: 'Iniciar serviço' }).click();

  await context.setOffline(true);
  await page.getByRole('dialog').getByRole('button', { name: 'Iniciar serviço' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(state.saved).toHaveLength(0);

  await context.setOffline(false);
  await expect.poll(() => state.saved.at(-1)?.status).toBe('in_progress');
  expect(state.saved).toHaveLength(1);
});

test('administrador vê os indicadores por equipe no resumo', async ({ page }) => {
  await login(page, makeState());
  await page
    .getByRole('button', { name: /Resumo/ })
    .first()
    .click();
  const table = page.getByRole('region', { name: 'Indicadores por equipe' });
  await expect(table.getByRole('rowheader', { name: 'Pipa 1' })).toBeVisible();
  await page.locator('.pp-indicators').screenshot({ path: 'test-results/indicadores.png' });
});

test('telas carregadas sob demanda: relatório Word e importação de Excel', async ({ page }) => {
  const state = makeState();
  state.snapshot.visits.push(completedVisit('j-today'));
  // Serviço extra (pedido fora da programação) e um extra cancelado, que não conta.
  state.snapshot.visits.push(
    { ...completedVisit('x'), id: 'v-extra', job_id: null, location: 'Praça do pedido extra' },
    { ...completedVisit('y'), id: 'v-extra-canc', job_id: null, status: 'cancelled' },
  );
  await login(page, state);
  await page.getByRole('button', { name: 'Importar Excel' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Fechar|Voltar|Cancelar/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeHidden();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Relatório Word (.docx)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^relatorio-lavagem-\d{4}-\d{2}\.docx$/);
  // O .docx é gravado sem compressão: o texto do documento pode ser conferido direto.
  const xml = (await readFile(await file.path())).toString('utf8');
  expect(xml).toContain('Programação do mês');
  expect(xml).toContain('Serviços extras · pedidos fora da programação');
  expect(xml).toContain('Praça do pedido extra');
  expect(xml).not.toContain('prefeitura');
});

test('ativa, testa e desativa os avisos de pendências neste aparelho', async ({
  page,
  context,
}) => {
  await fakeBrowserPush(context);
  const state = makeState();
  await login(page, state);
  const card = page.getByRole('region', { name: 'Avisos de pendências' });
  await card.getByRole('button', { name: 'Ativar avisos' }).click();
  await expect(card.getByText('Avisos ativados neste aparelho.')).toBeVisible();
  expect(state.push).toHaveLength(1);
  expect(state.push[0].p_endpoint).toBe('https://push.example.test/sub/123');

  await card.getByRole('button', { name: 'Enviar teste' }).click();
  await expect(card.getByText(/Aviso de teste enviado/)).toBeVisible();
  expect(state.notify).toEqual(['public-key', 'test']);

  await card.getByRole('button', { name: 'Desativar' }).click();
  await expect(card.getByRole('button', { name: 'Ativar avisos' })).toBeVisible();
  expect(state.push).toHaveLength(0);
});

test('mês inteiro: só serviços programados no mês e reprogramação uma vez', async ({ page }) => {
  const state = makeState();
  const month = state.snapshot.jobs[0].service_date.slice(0, 7);
  const prev = new Date(month + '-15T12:00:00Z');
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  const prevDay = prev.toISOString().slice(0, 7) + '-25';
  const base = { ...state.snapshot.jobs[0], title: '', published: true, cancelled: false };
  state.snapshot.jobs.push(
    { ...base, id: 'j-prev', service_date: prevDay, title: 'Lavagem do mês anterior' },
    { ...base, id: 'j-orig', service_date: month + '-01', title: 'Lavagem Reprogramada' },
    {
      ...base,
      id: 'j-ret',
      service_date: month + '-02',
      title: 'Lavagem Reprogramada',
      return_of: 'j-orig',
    },
  );
  // Executado neste mês, mas programado no mês anterior.
  state.snapshot.visits.push({
    ...completedVisit('j-prev', month + '-01'),
    title: 'Lavagem do mês anterior',
  });
  state.snapshot.returned = ['j-orig'];
  await login(page, state);
  await page.getByRole('button', { name: 'Ver mês inteiro' }).click();
  const list = page.locator('article');
  await expect(list.filter({ hasText: 'Lavagem da Praça Central' })).toHaveCount(1);
  await expect(list.filter({ hasText: 'Lavagem do mês anterior' })).toHaveCount(0);
  await expect(list.filter({ hasText: 'Lavagem Reprogramada' })).toHaveCount(1);
});
