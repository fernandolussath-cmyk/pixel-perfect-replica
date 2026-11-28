# Revisão técnica e de segurança — Bazar do Bié

**Revisão estática do código e das migrações:** 28 de novembro de 2026  
**Escopo:** análise do repositório; não equivale a teste de penetração nem verificação do ambiente de produção.

## Resumo

O código apresenta controles de segurança relevantes, como validação com Zod em funções de servidor, verificações administrativas, funções RPC privilegiadas e políticas RLS. Contudo, esta revisão não conseguiu executar build/testes nem validar diretamente o banco de dados e a configuração operacional. Portanto, não é um certificado de segurança ou de prontidão para produção.

## Achados prioritários

### Alta — exposição de campos na leitura pública de perfis de vendedores
As migrações históricas concedem leitura pública à tabela de vendedores. A tabela contém campos operacionais e pessoais além dos dados necessários para mostrar uma loja. A leitura pública indiscriminada deve ser substituída por acesso de menor privilégio, com uma superfície pública explicitamente limitada e revisão das consultas que usam relações de vendedores.

**Recomendação:** conceber e testar uma solução de acesso público mínimo (por exemplo, view com segurança adequada, privilégios por coluna ou API pública dedicada), rever as consultas e retirar acesso amplo. Não aplicar uma alteração de esquema sem testar os fluxos dependentes.

### Alta — migrações e ambiente não verificados
Existem muitas migrações SQL de reparação e evolução, incluindo checkout, pagamentos, afiliados, mototáxi, serviços, reservas e administração. O repositório não permite confirmar que todas foram aplicadas, na ordem esperada, no ambiente live.

**Recomendação:** comparar o histórico de migrações com a base de dados ativa e executar Security Advisor / Database Advisors, corrigindo divergências antes de uma declaração de prontidão.

### Média — funções privilegiadas e lógica de negócio
O código contém funções de servidor que usam clientes privilegiados e funções SQL SECURITY DEFINER. A revisão identificou controles de autenticação e autorização em vários fluxos, mas não validou todos os handlers, RPCs, transições de estado, limites de abuso, concorrência e idempotência.

**Recomendação:** verificar individualmente todas as operações sensíveis (checkout, confirmação de venda, comissões, afiliados, entregas, pagamentos, aprovações e contas mototáxi), assegurar autorização por ação, validação, idempotência e registo de auditoria.

### Média — dados pessoais e documentos
A plataforma processa contactos, localização, dados de identificação e comprovativos/documentos em alguns módulos. O modelo de acesso, retenção, exposição de URLs, políticas de Storage, acesso administrativo e exclusão de dados requer validação operacional e de privacidade.

### Média — funções automáticas e reservas
Migrações implementam expiração de reservas e cron. É necessário verificar no ambiente ativo a configuração do cron, concorrência, tratamento de falhas e consistência dos estados e registos de vendas.

### Média — configuração de administrador
A migração inicial contém um mecanismo de atribuição administrativa por correspondência de email. A estratégia de bootstrap e a proteção contra alteração de privilégios devem ser verificadas em produção e documentadas.

## Medidas já identificadas no repositório

- Migração de proteção de dados bancários com política administrativa.
- Proteções contra alteração de campos privilegiados de vendedores e produtos.
- RLS em várias tabelas.
- Reservas de produtos armazenadas numa tabela com acesso restrito aos clientes e operações via servidor.
- Upload de imagens com regras de caminho de proprietário.
- Validação de inputs em várias funções de servidor.
- Utilização de variável de ambiente para a chave service-role, no cliente server-side.

Estas observações são relativas ao código, não à confirmação de que a configuração está ativa no ambiente de produção.

## Verificações que não foram realizadas

- Build, lint, type-check e testes automatizados.
- Testes end-to-end de comprador, vendedor, administrador, afiliado, mototáxi e entregas.
- Testes de autorização/IDOR e abuso em staging.
- Validação das migrações aplicadas e configuração RLS/Storage real.
- Security Advisor e análise de dependências executados.
- Verificação completa de histórico Git para segredos antigos.
- Verificação de backups, restauração, observabilidade, rate limits e incident response.

## Recomendação

O repositório pode ser apresentado publicamente como projeto de código, mas a aplicação não deve ser descrita como auditada integralmente ou segura para produção até que os achados prioritários sejam corrigidos e as verificações em staging/produção sejam concluídas.
