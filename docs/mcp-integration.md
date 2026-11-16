# Bazar do Bié — integração MCP

Endpoint remoto: `https://www.bazardobie.com/api/mcp`

O servidor implementa o transporte HTTP do Model Context Protocol (JSON-RPC 2.0) e usa o backend já associado ao projecto Lovable. Não cria outra base de dados nem abre uma ligação SQL externa.

## Ferramentas actualmente disponibilizadas

- `search_products`: pesquisa apenas produtos publicados, não demonstrativos e com quantidade disponível.
- `get_product`: consulta detalhes públicos de um produto publicado.
- `list_categories`: lista categorias activas.
- `get_seller`: consulta o perfil público básico de uma loja.

A ligação é de leitura e não exige autenticação porque as ferramentas só devolvem dados que já são públicos no marketplace. As consultas usam a chave publicável do backend e continuam sujeitas às políticas RLS; não usam a chave de serviço nem contornam permissões.

## Limites de segurança actuais

Este primeiro endpoint não permite criar/editar produtos, alterar encomendas, consultar dados privados, gerir vendedores ou executar operações administrativas. Essas acções exigem autenticação individual do vendedor/administrador e autorização OAuth compatível com clientes MCP. Não se deve substituir essa autorização por uma chave partilhada nem aceitar um `seller_id` fornecido livremente pelo modelo.

## Ligação

No cliente MCP, adicionar um servidor remoto com o URL acima e autenticação sem credenciais (ferramentas públicas de leitura). O endpoint responde a `initialize`, `tools/list`, `tools/call` e `ping` através de HTTP POST.

## Backend Lovable Cloud

Em projectos Lovable Cloud, a base de dados e a camada de API são geridas pelo Lovable. O código usa o mesmo URL e chave publicável já usados pela aplicação; não cria nem migra dados para um projecto Supabase independente.
