# Bazar do Bié — Marketplace do Bié (MVP funcional)

Plataforma real, em português, com base de dados, contas, fotos carregadas pelos vendedores, aprovação de produtos, registo de vendas, comissão de 5% e painel de administração. Visual escolhido: "Kinetic glass" (fundo escuro, cartões em vidro, destaque ciano), mobile-first.

## Contactos confirmados
- Administrador: Amândio Lusati — fernandolussath@gmail.com — +244 931 243 054
- Email do rodapé: amandiolussati@gmail.com
- Ambos editáveis depois nas definições do painel.

## Área do comprador (sem conta)
- Início: cabeçalho com logo e pesquisa, faixa de categorias, "Recém-chegados", "Mais vendidos" (mensagem "Ainda estamos a construir os produtos mais vendidos." enquanto não houver vendas).
- Pesquisa por nome, categoria, município e vendedor, com filtros básicos.
- Página de cada produto: fotos reais, descrição, preço em Kz, estado (Novo/Usado), município, contacto do vendedor, botão de WhatsApp/chamada e outros produtos do mesmo vendedor.
- Página do vendedor com a sua lista de produtos aprovados.
- Rodapé: "Bazar do Bié", slogan, "Desenvolvido por Amândio Lusati" e o email de contacto.
- Aviso: entregas combinadas entre comprador e vendedor em locais públicos.

## Área do vendedor
- Registo e entrada com email e palavra-passe: nome completo, nome da loja (opcional), telefone, município, endereço, foto/logótipo (opcional).
- Painel com números: total de produtos, ativos, pendentes, rejeitados, vendidos, comissões pendentes, comissões pagas e estado da conta.
- Criar/editar produto com várias fotografias reais (limite de tamanho e formato), preço, quantidade, localização, contacto e estado Novo/Usado.
- Produto novo entra como **Pendente** até o administrador aprovar.
- Marcar produto como **Vendido**: o sistema regista a venda e calcula automaticamente 5% de comissão.
- "Confirmar pagamento" da comissão: valor, data, banco/método, referência e upload do comprovativo → estado passa a "Pagamento em análise".
- Bloqueio: com comissão marcada como não paga, o vendedor entra e consulta tudo, mas ao tentar publicar vê a mensagem exigida; desbloqueio automático quando o administrador confirmar o pagamento.

## Painel administrativo (só o administrador)
- Dashboard: vendedores, produtos, pendentes, aprovados, vendidos, total de vendas, comissões pendentes/em análise/pagas, vendedores bloqueados, e lista de atividades recentes.
- Produtos: aprovar, rejeitar, suspender.
- Vendedores: ver, bloquear, desbloquear.
- Comissões: tabela com vendedor, produto, valor da venda, 5%, estado, datas, comprovativo e ações (confirmar, rejeitar, marcar paga/pendente). Histórico mantido.
- Categorias: criar, editar, eliminar.
- Comentários: moderar/eliminar (estrutura criada, uso simples).
- Definições: dados bancários para receber comissões, emails de contacto, link do Instagram.
- Notificações dentro do painel para os 7 eventos indicados, e botão que abre o WhatsApp do administrador com a mensagem já preenchida. Nenhuma mensagem é dada como enviada automaticamente.

## Regras aplicadas
- Só produtos aprovados aparecem publicamente.
- "Mais vendidos" usa apenas vendas reais registadas.
- Comissão = valor da venda × 5%, calculada pelo sistema.
- Só o administrador confirma pagamentos e aprova produtos.
- Sem dados fictícios de produtos; se usar algo em testes, fica marcado DEMO e removível.
- Fora desta versão: pagamentos online, carteira, entregadores, GPS, leilões, anúncios pagos.

## Detalhes técnicos
- Ativar Lovable Cloud (base de dados, contas, armazenamento de ficheiros).
- Tabelas: profiles, user_roles (admin/vendedor, tabela separada com função `has_role`), sellers, categories, products, product_images, sales, commissions, commission_payments, notifications, comments, settings, municipalities/provinces (preparado para crescer).
- RLS em todas as tabelas: leitura pública apenas de produtos aprovados e suas imagens; vendedor só lê/escreve o que é seu; ações administrativas só com papel admin. Grants explícitos para anon/authenticated/service_role.
- Storage: bucket público `product-images` (fotos) e bucket privado `payment-proofs` (comprovativos), com limites de tamanho/formato.
- Lógica sensível (aprovar, marcar vendido + criar comissão, confirmar pagamento, bloquear/desbloquear) em funções de servidor com verificação de papel; cálculo dos 5% no servidor.
- Rotas: `/`, `/pesquisa`, `/produto/$id`, `/vendedor/$id`, `/auth`, `/painel` (vendedor), `/admin/*`; páginas protegidas atrás da barreira de autenticação.
- Design tokens do "Kinetic glass" (Archivo + Space Grotesk, fundo escuro, ciano) no sistema de estilos; mobile-first, poucas animações.
