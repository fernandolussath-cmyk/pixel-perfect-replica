# Roadmap

## Protecção da aprovação de pagamentos antecipados
- [x] Impedir aprovação em encomendas já canceladas/concluídas e garantir pelo menos 24 horas após aprovação numa encomenda activa.
- [x] Quatro testes transaccionais passaram: extensão para 24 horas, preservação de prazo maior, bloqueio de aprovação cancelada e rejeição cancelada; todos os dados temporários desfeitos. Prévia abre e 70 testes do projecto passam; sem publicar.

## Aplicativo nativo Bazar do Bié (iPhone e Android; pedido actual)
- [x] Ligar autenticação e dados do app ao mesmo backend do site, sem duplicar contas ou regras de segurança.
- [x] Compras no app: loja com pesquisa e categorias, produto com opções, carrinho, checkout, lista de pedidos, cores e ícone da marca.
- [x] No app, exigir início de sessão para fazer encomendas e pedidos de serviço; navegar no catálogo continua livre.
- [x] Serviços do Bazar do Bié: catálogo e pedido de serviço com conta.
- [x] Conta: entrar, criar conta, terminar sessão, eliminar conta e política de privacidade dentro do app.
- [ ] Testar com sessão iniciada: checkout, pedido de serviço, lista de pedidos e eliminação de conta (não testado para não criar encomendas reais nem avisar vendedores).
- [ ] Entregar área de vendedor e de administração no app (por agora abrem o site a partir de Conta).
- [ ] Entregar mototáxi (passageiro, motorista, localização ao vivo) e Bazar Seguro no app (por agora abrem o site).
- [ ] Antes das lojas: página pública de privacidade no site, rever o texto de privacidade com o dono, e testar em iPhone e Android.

## Ligações após mudança de workspace (pedido actual)
- [x] Reconectar Google Maps Platform e confirmar a chave do mapa disponível no site.
- [ ] Reconectar WhatsApp Business — cartão de ligação recusado; as confirmações automáticas de encomenda ficam sem envio até a ligação ser feita.
- [x] Aplicar as estruturas em falta na base de dados: catálogo de serviços, cobertura geográfica, alertas de duração de viagem e histórico de posições do motorista.
- [x] Corrigir os erros de compilação que bloqueavam a prévia; 59 testes a passar e páginas /, /servicos e /mototaxi a abrir sem erros.

## Recomendações no catálogo (pedido actual)
- [ ] Ordenar por interesses e localização escolhida no dispositivo, mantendo filtros e alternativa de mais recentes.
- [ ] Guardar apenas sinais locais limitados, permitir apagar preferências e incluir produtos antigos no catálogo.
- [ ] Testar ordenação e percurso real em telemóvel/computador; guardar sem publicar automaticamente.

## Envio de fotografias de produtos (pedido actual)
- [x] Corrigir envio autenticado, redireccionamentos e canal alternativo seguro, sem modificar fotografias.
- [x] Corrigir erros de compilação existentes nas opções; publicação com duas opções testada nos dois canais e lida como pendente no painel.
- [x] Guardar alterações sem publicar automaticamente; confirmação no telemóvel do proprietário depende da publicação.

## Opções de produto e apresentação móvel
- [ ] Permitir até 10 opções por publicação, com preço seleccionado guardado na encomenda e carrinho.
- [ ] Usar o logótipo oficial intacto nos painéis e corrigir a largura da página de produto no telemóvel.
- [ ] Testar regras, encomendas e apresentação móvel; guardar sem publicar.

## Instalação no telemóvel (PWA)
- [x] Adicionar manifesto e ícones com o logótipo oficial intacto, sem cache offline nem alterações às notificações.
- [x] Verificar manifesto aceite pelo navegador sem erros, ícones acessíveis e apresentação móvel; compilação OK. Publicação necessária para instalar no domínio público; instalação física em Android/iPhone ainda não verificada.

## Buyer checkout contact phones (current request; do not publish)
- [x] Add optional alternate phone to product/cart checkout with shared Angola validation and primary-only WhatsApp.
- [x] Persist contacts transactionally and display alternate in seller/admin order and sale details.
- [x] Verify 13 rule/regression tests, rollback-only database persistence tests, mobile checkout validation and signed-in admin readback; temporary fixture removed, compilation OK, no publication.

## Seller password recovery (current request; do not publish)
- [x] Add email recovery OTP, authenticated registered-phone check, and password reset without changing login/signup.
- [x] Verify 15 rule tests, mobile invalid-code flow, direct-change denial, forged-cookie denial, and compilation; no publication.
- [ ] Real emailed-code end-to-end check blocked by hosted configuration: recovery template must expose the Auth token, OTP length 6 and expiry 600 seconds. No custom sender domain/templates configured; hosted default body/settings are not exposed by available tools.

## Confirmação de encomenda por WhatsApp (pedido actual)
- [ ] Enviar confirmação ao comprador após encomenda, com consentimento, no produto e no carrinho.
- [ ] Guardar envios e respostas de entrega verificadas, com recuperação de respostas pendentes.
- [ ] Testar regras e percurso de encomenda; aprovação do modelo WhatsApp e publicação ficam por confirmar.
- [x] Campanha Facebook/Instagram guardada e em pausa a pedido do utilizador.

## Segurança: apenas os dois problemas seleccionados
- [x] Restringir a leitura das definições bancárias a administradores.
- [x] Restringir fotografias privadas ao dono/admin, preservando fotografias de produtos públicos.
- [x] Verificar visitante, conta normal e pré-visualização do dono; actualizar apenas os dois resultados seleccionados. Catálogo público confirmado com fotografia carregada.

## Botão WhatsApp e rodapé móvel
- [x] Subir o botão acima da navegação móvel e usar o símbolo oficial do WhatsApp.
- [x] Garantir crédito do autor visível no telemóvel e verificar o clique em Conta (360, 390 e 767 px; computador 1280 px).

## Logótipo e partilha
- [x] Inserir o logótipo enviado sem modificar o original, no cabeçalho e rodapé.
- [x] Actualizar imagem de partilha e ícone do navegador.
- [x] Verificar apresentação em telemóvel/computador e integridade do original; publicação não solicitada.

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
- [ ] Twilio: utilizador pediu ligação para mensagens de texto; conectar serviço e validar número remetente antes de integrar notificações transacionais de compra.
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
- [ ] Confirmar destino «Incoming messages» da ligação WhatsApp — informação indisponível nas ferramentas; imagem solicitada ao utilizador.
