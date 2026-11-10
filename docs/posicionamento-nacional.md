# Posicionamento nacional — alterações limitadas

## Marca e apresentação

O nome continua a ser **Bazar do Bié**. Assinatura: **Bazar do Bié — Comércio e serviços digitais em Angola**.

O Bié é a base atual; Huambo é o primeiro mercado de expansão, não uma promessa de atendimento já ativo. A expansão operacional é gradual; disponibilidade conforme a localidade.

## Ficheiros e textos alterados

- `src/routes/index.tsx`: título/descrição de pesquisa e partilha; descrição da organização sem declarar cobertura nacional garantida; “O mercado digital do Bié” → “Comércio e serviços digitais em Angola”; apresentação dirigida a pessoas e empresas de Angola; “Feito para o Bié” → “Nascido no Bié”; “Na Província do Bié” → “De Angola, para Angola”; convite a vendedores dirigido a compradores em Angola; “O Bié mais conectado” → “Do Bié para Angola”; parágrafo institucional com todas as províncias, base no Bié, expansão inicial para Huambo e limites de disponibilidade. Sem alterações a estrutura, classes, pesquisa ou consultas de produtos.
- `src/components/site-footer.tsx`: parágrafo institucional substituído pela assinatura nacional, origem no Bié, expansão inicial para Huambo e ressalva de disponibilidade.
- `src/routes/__root.tsx`: título, descrição e Open Graph de reserva com posicionamento nacional e expansão gradual.
- `src/routes/pesquisa.tsx`: título “Produtos à venda em Angola — Bazar do Bié” e descrição nacional com disponibilidade local; filtros e consultas inalterados.
- `src/routes/auth.tsx`: apenas título e descrição de pesquisa/partilha; autenticação, campos e envio do cadastro inalterados.
- `src/routes/servicos.tsx`: título “Prestadores de serviços em Angola — Bazar do Bié”, descrição e apresentação da lista com disponibilidade conforme localidade e zona de atendimento.
- `src/routes/alimentacao.tsx`: apenas título “Bazar do Bié Alimentação — Restaurantes em Angola” e descrição condicionando encomendas/entregas à disponibilidade do restaurante.
- `src/routes/vendedor.$id.tsx`: descrição deixa de acrescentar “Província do Bié” a todos os vendedores; conserva o município real e acrescenta a assinatura nacional.
- `src/routes/produto.$id.tsx`: descrição alternativa deixa de inventar “no Bié” quando falta localização; nome, descrição e localização reais preservados.
- `src/routes/_authenticated/painel.tsx`: rótulo “Município do Bié” → “Município”; seletor e valores preservados.
- `roadmap.md`: tarefas deste pedido e resultado da inspeção geográfica.
- Este relatório documenta o âmbito e as limitações.

Os títulos e descrições das páginas que usam `seoHead` alimentam também Open Graph e Twitter; os endereços oficiais de cada página foram conservados.

## Localização: o que existe e o que não foi ampliado

Consulta somente de leitura confirmou **9 municípios ativos, todos da província do Bié, país Angola**. A tabela de localidades já contém `province` e `country`, mas os seletores consultam apenas `id` e `name`. Vendedores, produtos e restaurantes guardam a localidade como texto, sem associação estruturada à província.

Não houve migração nem adição, alteração ou eliminação de dados. Não se acrescentou um catálogo nacional incompleto ou não validado. Cadastro de vendedores, publicação de produtos e filtro de municípios continuam com as opções existentes. Não foi introduzida seleção nacional de província/município.

Serviços e cadastro de restaurantes já permitem escrever o município livremente; isto é compatibilidade de entrada existente, não validação de cobertura ou garantia de entrega. A pesquisa pública de produtos não impõe uma província às consultas, mas a seleção de municípios ainda depende do catálogo atual.

Transportes mantêm a área efetiva Cuito/Cunhinga; Express mantém as zonas configuradas. Huambo e outras localidades dependem de catálogo nacional validado, cadastro/aprovação de operadores e confirmação de cobertura. Não se alteraram mapas, preços, comissões, pagamentos, autenticação, notificações ou regras de negócio.

## Verificação

- Compilação automática: `build OK` após as alterações.
- Navegação real: início, pesquisa, serviços, alimentação e autenticação; títulos, descrições, Open Graph, Twitter e endereço oficial conferidos.
- Pesquisa do início com “telefone” encaminha corretamente para `/pesquisa?q=telefone`.
- Capturas em computador (1280×1800) e telemóvel (390×844); sem transbordamento horizontal no telemóvel e sem erros de execução nas páginas verificadas.
- Nenhum cadastro ou pedido real foi criado para esta alteração exclusivamente textual.

Estas alterações estão guardadas no projeto; o site público recebe os novos textos na próxima publicação. A atualização dos resultados do Google depende de publicação e de novo rastreio.