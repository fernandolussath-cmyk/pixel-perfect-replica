# Bazar do Bié

Marketplace digital de comércio e serviços com origem na província do Bié, Angola. O Bazar do Bié aproxima compradores, vendedores, prestadores de serviços e iniciativas locais através de uma plataforma digital.

**Plataforma:** https://bazardo-bieang.lovable.app/

## Funcionalidades
- Marketplace de produtos, categorias e pesquisa.
- Perfis de vendedores e publicação sujeita a revisão.
- Carrinho e checkout multi-vendedor.
- Reservas e confirmação de compras.
- Acompanhamento de encomendas.
- Serviços e alimentação/restaurantes.
- Bazar Express — pedidos e rastreio.
- Bazar do Bié Mototáxi e módulos de segurança relacionados.
- Afiliados e ferramentas de administração.
- Localização por província e município, com cobertura operacional gradual.

> A disponibilidade de funcionalidades e serviços pode variar por localidade e estado operacional.

## Stack
- React e TypeScript
- TanStack Start e TanStack Router
- Vite
- Tailwind CSS
- Supabase (PostgreSQL, Auth, Storage, RPC e RLS)
- Drizzle

## Executar localmente

Requisitos: Node.js, npm e um projeto Supabase configurado.

```bash
git clone https://github.com/fernandolussath-cmyk/pixel-perfect-replica.git
cd pixel-perfect-replica
npm install
cp .env.example .env
npm run dev
```

Preencha o ficheiro `.env` localmente. Nunca commit credenciais reais. A chave service-role/secret deve permanecer exclusivamente no servidor.

## Verificações

```bash
npm run lint
npm run build
```

## Segurança e estado

O repositório inclui migrações SQL, validação de entradas, autenticação e políticas RLS. Isso não significa que a configuração da base de dados de produção, todas as migrações, integrações ou fluxos tenham sido verificados neste ambiente.

Consulte [AUDIT.md](./AUDIT.md) para achados, limites da revisão e recomendações antes de tratar a aplicação como pronta para produção.

## Projeto

Projeto de comércio e serviços digitais desenvolvido para o contexto angolano, com foco inicial no Bié e expansão progressiva.
