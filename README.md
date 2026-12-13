# Piloto de Lavagens — duas equipes de pipa

O endereço principal permanece https://gabrielcabteo.github.io/suma-operacoes/ . A entrada foi concentrada em Lavagens; os módulos anteriores e seus dados permanecem no código e no banco.

## Começar o piloto

1. Entre com a conta administrativa existente e abra **Administração**.
2. Cadastre motorista, caminhão e ajudantes das duas equipes. As equipes começam como Pipa 1 e Pipa 2; nenhum colaborador foi vinculado por suposição.
3. Os colaboradores criam/acessam suas contas e confirmam o e-mail. Vincule cada conta à equipe correta em **Contas dos pipeiros**.
4. Em **Programação**, escolha o mês. Use **Importar Excel** (.xlsx até 5 MB), selecione aba/títulos/colunas, revise e distribua os atendimentos. A prévia permite corrigir e desmarcar linhas. Pode cadastrar um local manualmente para testar.
5. Confira e libere a programação. Cada equipe vê apenas seus serviços publicados.
6. O pipeiro usa **Iniciar**, adiciona evidências e usa **Finalizar**, ou informa uma ocorrência. Conclusão/parcial exigem foto depois ou justificativa com pelo menos 10 caracteres, além da água utilizada (L, maior que zero na conclusão) e do número de reabastecimentos (0 se não houve). Até 3 fotos antes e 4 depois.
7. Em **Resumo e CSV**, baixe somente as lavagens. O CSV identifica data programada e data executada e inclui pendências, cancelamentos, autoria, quantitativos e caminhos privados das fotos.

## Pendências em aberto e retornos

A Programação mostra no topo as **pendências em aberto** dos últimos 180 dias, de qualquer mês: serviços liberados, com data vencida e ainda não concluídos (Atrasado, Em andamento, Parcial ou Pendente), com os dias de atraso. O administrador usa **Reprogramar retorno** para criar um novo serviço ligado ao original, com data, equipe e motivo. O registro original, as fotos e a auditoria não mudam; o original passa a aparecer como **Reprogramado** e sai das pendências. Cancelar o retorno devolve o original às pendências. **Liberar programação** publica os serviços do mês sem trocar o arquivo de origem. O CSV traz os horários no fuso de Brasília, os nomes dos autores e a coluna do serviço original de cada retorno.

O botão **Programação** do menu mostra um contador vermelho com o número de pendências em aberto, visível em qualquer aba.

O esquema está em `supabase/migrations/20261118232917_pipa_backlog_and_returns.sql` e deve ser aplicado **antes** de publicar a interface nova. Verificação: `node pages/pipa-backlog.test.mjs`.

## Avisos de pendências (notificações push)

Na **Programação**, o cartão **Avisos de pendências** ativa, testa e desativa, por aparelho, um resumo diário: todo dia às 7h05 (Brasília), quem tem serviços vencidos sem conclusão recebe uma notificação com o total e quantos são novos desde ontem. O administrador recebe o resumo das duas equipes; o pipeiro, o da própria equipe. Ao tocar, o app abre na programação.

- Funciona no Android (Chrome/Edge/Firefox) e no computador. **No iPhone (iOS 16.4+), só com o app instalado na tela inicial.**
- A regra das pendências é a mesma do app (`pipa_push_digest`). Sem pendências, nada é enviado.
- O envio é feito pela função `supabase/functions/pipa-notify`, chamada pelo `pg_cron` (job `pipa-push-pendencias`) com um segredo guardado no Vault. As chaves VAPID também ficam no Vault, geradas pela própria função na primeira execução; nenhuma chave passa pelo navegador ou pelo repositório.
- Cada conta pode ter até 5 aparelhos. Aparelhos que saíram (resposta 404/410 do serviço de push) ou com 10 falhas seguidas são removidos.
- Para mudar o horário: `select cron.alter_job((select jobid from cron.job where jobname = 'pipa-push-pendencias'), schedule := '5 10 * * *');` (horário em UTC).
- Verificação: `node pages/pipa-notify.test.mjs` e o teste de interface "ativa, testa e desativa os avisos".

## Indicadores por equipe

Em **Resumo e CSV**, o administrador vê por equipe: programados (liberados e não cancelados do mês), concluídos e a porcentagem do programado, concluídos no prazo (até a data programada), atrasados em aberto, serviços extras, água e reabastecimentos. Cálculo em `teamIndicators` (`pages/pipa-model.mjs`), verificado por `node pages/pipa-indicators.test.mjs`.

## Dados e proteção

A sessão permanece salva no mesmo navegador/aparelho ao fechar e reabrir o site, com renovação automática pelo Supabase. **Sair / trocar conta** encerra a sessão desse navegador e atualiza as abas abertas. O login anterior por aba é migrado ao abrir a atualização. Não são armazenadas senhas. A validação do usuário no servidor e de suas permissões continua obrigatória; falhas temporárias de conexão oferecem nova tentativa sem apagar o acesso salvo. Uma troca de conta descarta a tela e os dados em memória da conta anterior.

A extensão aditiva está em `supabase/migrations/20261029092239_washing_two_team_pilot.sql`; o acesso para iniciar serviços programados é ajustado por `20261029232333_pipa_assigned_job_start.sql` e `20261029232445_pipa_start_record_check.sql`. Políticas de RLS limitam cada equipe, o administrador conserva a visão geral e o histórico é somente leitura. Reimportações preservam atendimentos iniciados. Referências estáveis do Excel permitem reconhecer revisões; sem referência, a identidade é dia/local/equipe. Linhas omitidas numa revisão não são apagadas.

Rascunhos e fotos em preparação são mantidos em IndexedDB por conta/aparelho. Só envios explicitamente confirmados pelo usuário entram na fila. A fila usa identificadores e controle de versão para evitar repetição e sobrescrita concorrente. Envie com conexão; após fechar a página, reabra o site com internet. Isso não é um aplicativo totalmente offline e dados locais podem ser removidos pelo navegador ou pelo usuário.

## Localização

A consulta de rua e bairro pelo Photon/Komoot foi autorizada pelo responsável. Ao tocar em **Usar minha localização atual**, o navegador solicita a posição e o aplicativo envia somente as coordenadas para a função autenticada `pipa-location`, que consulta `https://photon.komoot.io/reverse`. Nomes, e-mails, fotos e observações não são encaminhados ao provedor. A tela informa o destino e exige conferência do endereço sugerido. O endereço já informado é preservado até o usuário aceitar a sugestão; campos vazios podem ser preenchidos automaticamente.

O GPS guarda coordenadas, precisão e horário no banco existente. A função exige JWT válido e conta ativa de administrador ou vinculada a um pipa. O cache privado dura sete dias e o limitador global permite uma nova consulta a cada dois segundos. Sem resposta do provedor, as coordenadas permanecem no formulário, com opção de endereço manual ou de atendimento anterior próximo. Não há consulta periódica nem rastreamento em segundo plano.

Fontes do endereço: Photon/Komoot e dados © OpenStreetMap, com crédito na tela. O código de autorização e cache está em `supabase/migrations/20261029234435_pipa_photon_authorized_lookup.sql`; os arquivos da função estão em `supabase/functions/pipa-location`. `supabase/notes/pipa_location_local.sql` é apenas uma nota histórica e não deve remover o cache, agora em uso. Não reaplique os SQLs no projeto existente.

## Validação

`pnpm check:pipas` testa um XLSX real em memória, datas formatadas, distribuição das duas equipes, datas inválidas, campos obrigatórios, evidência/justificativa, CSV com zeros/acentos/aspas/quebras de linha e sugestão local de endereço. `pnpm check:location` verifica o handler de endereço (autenticação, CORS, cache, limite, respostas e falhas). `pnpm check:auth` verifica persistência, migração, saída sem ressurreição de tokens antigos, validade do PKCE, falhas de conexão e restauração/renovação com o SDK real em um servidor simulado. `pnpm build:pages` executa os testes e compila a interface. Testes transacionais no banco verificam publicação, equipe, importação administrativa, início, conclusão, repetição, concorrência, auditoria e preservação em revisão, com rollback completo.

---

## Referência da versão anterior

# SUMA Brasil — Operações

Sistema piloto para registrar varrição de vias públicas em Ribeirão Preto. Interface em português, pensada para celular vertical, com identidade visual SUMA Brasil.

## Estado atual

- **Endereço principal:** https://gabrielcabteo.github.io/suma-operacoes/
- **GitHub Pages:** agora publica a interface COMPLETA do sistema, sem página de acesso ou redirecionamento. O domínio permanece durante o uso.
- **Armazenamento:** Supabase conectado com autenticação, permissões por usuário e bucket privado `evidencias`. Contas com e-mail confirmado entram automaticamente como colaboradores. A conta administrativa existente é preservada.
- **Hospedagem anterior:** https://varricao-rp-operacoes.sleekvenus20.chatgpt.site continua separada, com seus bindings D1/R2 e acesso privado. Dados e fotos existentes não são migrados automaticamente.
- **Código:** o código da hospedagem anterior (Next/vinext, D1/R2, APIs `app/api`) foi retirado deste repositório em dezembro de 2026. Ele continua disponível no histórico do git, no commit `8d60d28`, caso precise ser consultado ou publicado de novo.

## Conectar armazenamento e autenticação

1. O projeto `suma-operacoes` já foi criado em São Paulo e o esquema foi aplicado. **Não reaplique** o SQL de instalação nesse projeto. O arquivo `supabase/migrations/20261026231735_operations_base.sql` serve como referência para projetos novos.
2. Usuários confirmados são inscritos automaticamente em `public.members` como `worker`, inclusive os usuários confirmados que já existiam. O administrador já aprovado permanece como único `admin`. Trabalhadores consultam seus próprios registros; o administrador consulta todos. Não há promoção de novos administradores pelo cliente.
3. `pages/supabase-config.json` contém somente URL e chave **publishable pública**, próprias para frontend. Não contém senha, token de usuário, service_role ou chave administrativa. A segurança é imposta por RLS e bucket privado. As variáveis opcionais `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` do GitHub Actions podem substituir essa configuração.
4. Alterações em `pages/supabase-config.json` disparam o workflow **pages build and deployment**. Sem configuração válida, o frontend não permite salvar.
5. Valide login, foto, envio e relatórios com usuários autorizados. A política de retenção, backup e monitoramento das franquias precisa ser definida antes de ampliar o uso.

A sessão usa localStorage no mesmo navegador, com renovação automática e saída manual. Não são gravadas senhas no navegador. As fotos recebem links assinados de 60 segundos; atualize a consulta caso expirem. Contas bloqueadas não podem fazer novas consultas, gerar novos links ou enviar dados. Links já emitidos permanecem válidos até expirar; conteúdo já baixado não pode ser recolhido.

O bucket aceita apenas JPEG até 1,2 MB por foto. Se uma tentativa de envio falhar, podem permanecer fotos de um registro ainda não concluído; uma nova tentativa reutiliza os mesmos caminhos. A limpeza de órfãos deve ser administrada pelo responsável. Não existe promessa de armazenamento ilimitado ou de custo zero em qualquer volume.

## Demandas, lavagem com pipas e CSV mensal

A página principal agora oferece **Demandas**, **Lavagem · Pipas**, **Relatórios e CSV** e acesso à varrição existente. Cada atendimento tem situação (programada, em andamento, concluída, pendente ou cancelada), prioridade, data do serviço, local, responsável, equipe, efetivo, horários, descrição, observações e até três fotos opcionais. Lavagens acrescentam caminhão, motorista, ajudantes, tipo de local, litros e reabastecimentos informados. Campos numéricos vazios significam não informado; zero é preservado.

Em **Relatórios e CSV**, escolha o mês e use **CSV completo do mês**. A exportação consulta novamente todos os registros autorizados de `operational_entries` e `operations`, incluindo todas as situações, sem aplicar a busca da lista. O arquivo tem 34 colunas, UTF-8 com BOM, separador ponto e vírgula e proteção contra fórmulas em textos. O mês é definido pela data do serviço, não pelo cadastro ou pela conclusão. Fotos são representadas por caminhos privados e não são incorporadas ao CSV. **Arquivar varrição** continua exclusivo para os relatórios e fotos do módulo de varrição anterior.

A conta administrativa existente consulta e edita todos os novos atendimentos. Colaboradores consultam e editam apenas os próprios. Autor, identidade e evidências ficam preservados; edições usam `updated_at` para rejeitar alterações concorrentes. Cancelar mantém o registro no fechamento. Consultas usam paginação por ID, sem limite global de 1.000 linhas. O CSV é gerado sob demanda, sem entrega automática agendada.

O esquema aditivo está em `supabase/migrations/20261029082519_add_operational_entries_demands_washing.sql`, aplicado pelo MCP com o nome `add_operational_entries_demands_washing`. Não reaplique o arquivo no projeto existente. Verificações do formato e validação: `node pages/field-model.test.mjs`.

## Funcionalidades

Registro em etapas Local → Fotos → Conferir; até três fotos por operação; redução das imagens no celular; salvamento em banco D1 e arquivos R2; histórico e filtros diários, semanais, mensais e anuais; exportação CSV; impressão para salvar PDF. Ajuste de rolagem durante o uso do teclado virtual.

O envio requer internet. Os campos e imagens são mantidos apenas na página aberta em caso de erro: não há fila offline persistente. Nome e equipe são lembrados no próprio navegador. Relatórios são gerados por consulta, sem envio agendado. O CSV não contém os arquivos de imagem.

## Ativar o GitHub Pages (uma vez)

1. Abra **Settings → Pages** deste repositório.
2. Em **Build and deployment → Source**, selecione **GitHub Actions**.
3. Em **Actions**, abra **pages build and deployment** e clique em **Run workflow** se a primeira execução tiver falhado antes da ativação.
4. Use o endereço mostrado no job `deploy` após o sucesso. Não considere a página publicada antes da confirmação do workflow.

O workflow compila a aplicação estática com Vite e publica `dist-pages` após alterações no código ou por execução manual. Não utiliza tokens pessoais ou serviços pagos. A configuração inicial de Pages não é feita automaticamente pelo workflow, pois o token padrão do Actions não permite habilitá-lo.

## Desenvolvimento da aplicação

Requisitos: Node.js 24 e pnpm 11.25.0.

```sh
corepack enable
corepack prepare pnpm@11.25.0 --activate
pnpm install --frozen-lockfile
pnpm dev            # servidor local do Vite
pnpm test           # testes do modelo (pipas, varrição, endereço, login)
pnpm test:e2e       # testes de interface no navegador (Playwright)
pnpm lint           # ESLint (regras de hooks do React e acessibilidade)
pnpm format         # formata o código com Prettier
pnpm typecheck
pnpm build          # testes + build de produção em dist-pages/
```

O CI (`source-check.yml`) roda formatação, lint, tipos, testes e build em cada push e pull request.

## Estrutura

- `pages/`: aplicação (Vite + React), login e adaptador Supabase.
  - `main.tsx`: entrada, sessão e cabeçalho.
  - `pipa-*.tsx` / `pipa-model.mjs`: módulo de lavagens com pipas.
  - `field-*` e `archive-*`: módulos anteriores (demandas e varrição), mantidos no código.
  - `washing-report.ts`: relatório mensal em Word.
- `e2e/`: testes de interface com Playwright.
- `public/`: ícones, manifesto, service worker e logos do relatório.
- `supabase/migrations/`: migrações SQL em ordem (ver `supabase/migrations/README.md`).
- `supabase/functions/pipa-location`: função de endereço.
- `.github/workflows/`: publicação de Pages e validação do código.

## Antes do uso pela equipe

É necessário configurar acesso dos colaboradores e permissões por função, testar câmera e envio de fotos em celulares reais, definir backup, retenção das imagens e limites de uso. Na versão Pages, a proteção dos dados é feita pelo Supabase Auth e pelas políticas RLS.

A versão Pages pode funcionar de forma independente do Sites após configurar Supabase Auth, banco e armazenamento. GitHub Pages sozinho não executa as APIs antigas de D1/R2. A eventual gratuidade depende das franquias efetivas do provedor e do volume acumulado de imagens.

Não inclua fotos operacionais, nomes de colaboradores reais, exportações de banco, senhas ou tokens no repositório público. A marca SUMA Brasil pertence ao respectivo titular.

## Primeiro administrador

Nenhuma identidade recebe acesso administrativo automaticamente. O titular deve criar seu usuário em Authentication → Users do Supabase, definindo a própria senha, e confirmar expressamente o e-mail e o papel desejado. A autorização na tabela members deve usar o UUID retornado pelo Auth; nunca use a chave service_role no navegador.

## Login Google

O botão **Entrar com Google** está implementado com `@supabase/supabase-js` em versão exata e fluxo PKCE, incluindo restauração da sessão, validação do usuário no servidor e verificação de vínculo em `members`. Contas confirmadas recebem acesso automático como colaborador; o administrador existente é preservado. O login por senha continua disponível.

É necessário configurar o provedor e as URLs no Google Cloud e no Supabase. Siga [Ativar login com Google](documentation/google-login.md). Enquanto o provedor estiver desativado, o botão fica indisponível e a tela informa o motivo. Não são incluídos Client ID ou Client Secret do Google no código.

## Bloquear um usuário

No Supabase, abra Authentication → Users, selecione o usuário e use Ban user. As funções internas de autorização consultam `auth.users.banned_until` em cada nova requisição, inclusive quando um JWT antigo ainda não expirou. Desbanir restabelece o acesso de colaborador quando a conta é confirmada. Não é necessário apagar o usuário nem seus relatórios.

## Criar e configurar conta

A tela de entrada inclui **Criar conta** e **Esqueci minha senha**. Depois do login, **Minha conta** permite editar o nome e alterar a senha exclusiva do SUMA Operações. O e-mail é somente leitura e não há campo para elevar permissões. Novos usuários confirmados continuam entrando como colaboradores.

Consulte [Cadastro e configuração da conta](documentation/account.md) para os fluxos de confirmação, recuperação e limites do envio de e-mails. Os testes são simulados; não foram enviados e-mails ou alteradas credenciais reais durante a implementação.
