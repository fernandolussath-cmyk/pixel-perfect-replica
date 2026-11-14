# Bazar Seguro — titulares presenciais (sem conta nem smartphone)

## Arquitetura atual (confirmada)
- `safety_cards`: `user_id NOT NULL`, `holder_id` (id em `mototaxi_passengers` ou `mototaxi_drivers`), `category`, `public_code`, `token_hash`, estados ACTIVO/BLOQUEADO/REVOGADO/SUBSTITUÍDO, 90 dias.
- Índice único `safety_cards_one_current (user_id, category)` para ACTIVO/BLOQUEADO.
- Funções: `safety_holder`, `safety_card_public`, `verify_safety_card`, `safety_card_token` (HMAC com `safety_card_keys`), `safety_issue_internal`, `manage_safety_card`, `my_safety_cards`, `admin_safety_cards`, `safety_eligibility_trigger` (+ triggers nos passageiros/motoristas).
- Servidor: `src/lib/safety-card.functions.ts` (inclui `resolveSafetyCardForRide`, usado no fluxo QR de iniciar viagem), `safety-card.schemas.ts`.
- Interface: `components/safety-card.tsx/.css` (CR80), `_authenticated/bazar-seguro.tsx`, `_authenticated/bazar-seguro-admin.tsx`, `bazar-seguro_.verificar.$token.tsx`, `_authenticated/mototaxi-motorista.nova-viagem.tsx`.

Problema: tudo depende de `user_id` de uma conta; um titular sem conta não cabe sem contas falsas.

## Proposta
Uma nova tabela de titulares presenciais, separada das tabelas do Mototáxi, e cartões que podem apontar para ela.

### 1. Nova tabela `safety_manual_holders` (só administradores)
- `category` (passageiro/motorista), `full_name`, `municipality`, `province`, `bi_number` (único por categoria), `phone` opcional.
- Motorista: `vehicle_type`, `vehicle_make`, `vehicle_model`, `vehicle_color`, `vehicle_plate`.
- Verificação: `identity_status` (pendente/verificado/rejeitado), `approval_status` (pendente/aprovado/rejeitado/suspenso, motorista), `documents_checked_at`, `documents_note`, `verified_by`, `approved_by`, `created_by`.
- RLS: SELECT/INSERT/UPDATE apenas `has_role(auth.uid(),'admin')`; sem acesso anónimo; sem DELETE (desativar por estado).
- Fotos de BI opcionais num bucket privado só para admin (fica de fora se não quiserem guardar imagens).

### 2. Alterações aditivas em `safety_cards`
- Nova coluna `holder_source text NOT NULL DEFAULT 'conta'` (`conta` | `presencial`). Cartões atuais ficam `conta`, sem mudança.
- `user_id` passa a aceitar vazio, com CHECK: `conta` exige `user_id`; `presencial` exige `user_id` vazio. **Isto é uma alteração de compatibilidade ("remover NOT NULL") e vai pedir a tua aprovação na execução.**
- Novo índice único `(holder_id, category)` para cartões presenciais ACTIVO/BLOQUEADO; o índice atual continua para contas.

### 3. Funções da base de dados
- `safety_holder`: aceita a origem; para `presencial` lê `safety_manual_holders` (elegível = identidade verificada, e para motorista também aprovado).
- `safety_issue_internal`: ramo presencial com bloqueio pelo `holder_id`, mesma geração de token/HMAC, código público, 90 dias, eventos.
- `manage_safety_card`: novas ações `emitir_presencial` (exige titular elegível e verificado), e renovar/bloquear/revogar a funcionar para ambos.
- Nova `admin_safety_card_token(card)`: devolve o token do QR só a admin, para imprimir cartões presenciais (hoje só o titular tem `my_safety_cards`).
- Nova `admin_save_manual_holder(...)` e `admin_verify_manual_holder(...)`: gravam dados e confirmação do administrador com eventos de auditoria.
- Trigger em `safety_manual_holders`: se deixar de ser elegível, bloqueia o cartão ativo (igual ao comportamento atual). Sem emissão automática; o admin confirma.
- `safety_card_public` / `verify_safety_card`: mantêm exatamente os mesmos campos públicos (nunca BI, telefone ou id).
- `admin_safety_cards`: inclui titulares presenciais e marca a origem.
- `my_safety_cards`: não muda (cartões presenciais não têm dono com conta).

### 4. Bloqueio no fluxo de iniciar viagem
- `resolveSafetyCardForRide`: rejeitar quando `holder_source='presencial'` ou `user_id` vazio, com a mensagem "Este cartão é apenas de identificação; o passageiro precisa de conta para iniciar viagem pelo QR."
- Rever qualquer outro sítio em `mototaxi.functions.ts` que use cartões; a mesma regra.

### 5. Painel administrativo (`bazar-seguro-admin.tsx`)
- Separador "Titulares presenciais": formulário (nome, categoria, província/município, BI, telefone opcional, dados da mota), caixa obrigatória "Confirmo que verifiquei presencialmente o BI original", aprovar motorista.
- Emitir, renovar, bloquear, revogar; filtro por origem.
- Pré-visualizar e imprimir/guardar PDF CR80 reutilizando o componente do cartão com o token obtido pelo admin.

### 6. Servidor (`safety-card.functions.ts` / `.schemas.ts`)
- Novas funções protegidas por `requireSupabaseAuth` + `has_role` admin: guardar/verificar titular, emitir presencial, obter token para impressão. Validação zod (BI, matrícula, telefone opcional).

## Migração
- Um ficheiro novo `drizzle/migrations/0010_bazar_seguro_manual_holders.sql`: tabela + GRANTs + RLS, colunas/índice/CHECK em `safety_cards`, funções substituídas com `CREATE OR REPLACE` e REVOKE/GRANT iguais aos atuais.

## Riscos e como evitar regressões
- Cartões atuais: default `conta`, índice atual mantido; testar `my_safety_cards` e verificação de um cartão existente antes/depois.
- Fuga de dados: titulares presenciais só legíveis por admin; testar como anónimo e utilizador comum (0 linhas); confirmar que a verificação pública não devolve BI/telefone.
- Token para impressão: só admin; registar evento "impressão".
- Duplicados: BI único por categoria + índice parcial + bloqueio transacional.
- Viagem por QR: teste que cartão presencial é recusado e cartão de conta continua a funcionar.
- A compilação tem erros pendentes de `safety-card.functions.ts` e `mototaxi.functions.ts`: corrigir primeiro, sem alterar comportamento.
- Sem publicação automática; validar compilação, testes de RPC/permissões e impressão antes.

## Ficheiros a alterar
- Nova migração `0010_...sql`; `src/integrations/supabase/types.ts` (regenerado).
- `src/lib/safety-card.functions.ts`, `src/lib/safety-card.schemas.ts`, possivelmente `src/lib/mototaxi.functions.ts`.
- `src/routes/_authenticated/bazar-seguro-admin.tsx`, `src/components/safety-card.tsx` (aceitar token do admin; sem mudar o estilo CR80).
- Sem alterações em `bazar-seguro.tsx`, página de verificação pública ou outras áreas.
