# Roadmap

## Em curso
- [x] Pagamentos online: estado real verificado no servidor, página de resultado, falhas/expiração (Stripe teste)
- [ ] WhatsApp Business: ligação por concluir (cartão recusado; reabrir via connect) — bloqueado no utilizador
- [ ] Stripe: falta STRIPE_WEBHOOK_SECRET — utilizador deve criar webhook no painel Stripe e guardar a Signing secret (whsec_) — bloqueado no utilizador

## Módulo Mototáxi (nova tarefa)
- [ ] Migração: tabelas mototaxi_drivers + mototaxi_ride_requests (RLS própria, isolada)
- [ ] Passageiro: página /mototaxi com localização, mapa Google Maps, cards de motoqueiros, solicitar viagem
- [ ] Motoqueiro: painel /mototaxi-motorista (disponível/online, localização, pedidos, aceitar/recusar)
- [ ] Server functions isoladas (src/lib/mototaxi.functions.ts)
- [ ] Testar fluxo ponta a ponta
