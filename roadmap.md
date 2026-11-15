# Roadmap

## Bazar Seguro
- [x] Inspeccionar estados, autenticação e autorização existentes.
- [x] Criar migração isolada, RPC limitada, emissão automática sem backfill.
- [ ] Implementar cartão CR80, verificação pública e gestão administrativa.
- [ ] Validar regras, RLS, interface e compilação; guardar commit sem publicar.

## Posicionamento nacional (pedido atual)
- [x] Rever exclusivamente apresentação e SEO, mantendo marca e visual.
- [x] Inspecionar compatibilidade geográfica sem alterar tabelas ou dados: catálogo contém apenas 9 municípios do Bié; seleção nacional não ampliada.
- [x] Verificar páginas, compilação e documentar alterações e limitações.

## Em curso
- [x] Stripe removido do checkout do comprador
- [ ] Kursinha: integração de checkout bloqueada — falta API de criação de pagamento (documentação pública só tem webhooks)
- [ ] WhatsApp Business: utilizador reporta falha na ligação; tentar nova ligação. Número enviado é para configuração/validação, não para alterar telefones dos compradores ou vendedores.
- [ ] Stripe: falta STRIPE_WEBHOOK_SECRET — utilizador deve criar webhook no painel Stripe e guardar a Signing secret (whsec_) — bloqueado no utilizador

## Módulo Mototáxi (nova tarefa)
- [ ] Migração: tabelas mototaxi_drivers + mototaxi_ride_requests (RLS própria, isolada)
- [ ] Passageiro: página /mototaxi com localização, mapa Google Maps, cards de motoqueiros, solicitar viagem
- [ ] Motoqueiro: painel /mototaxi-motorista (disponível/online, localização, pedidos, aceitar/recusar)
- [ ] Server functions isoladas (src/lib/mototaxi.functions.ts)
- [ ] Testar fluxo ponta a ponta

## Bazar Seguro presencial
- [x] Migração 0011 + supabase/migrations (não aplicada; aguarda execução)
- [x] Registo admin, emissão/gestão e bloqueio no fluxo de viagem QR
- [ ] Aplicar migração e testar RPC/RLS na base de dados
