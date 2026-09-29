# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

## Configuração do acesso administrativo com Google

1. No Supabase, abre **Authentication → Providers → Google** e ativa o fornecedor Google.
2. No Google Cloud Console, cria/seleciona um projeto, configura o ecrã de consentimento OAuth e cria credenciais OAuth do tipo **Web application**.
3. Copia o **Client ID** e o **Client Secret** para o fornecedor Google no Supabase. Usa como URI de redirecionamento autorizado o **Callback URL** mostrado pelo próprio Supabase (normalmente `https://<project-ref>.supabase.co/auth/v1/callback`).
4. No Supabase, em **Authentication → URL Configuration**, adiciona o URL público do site à lista de URLs autorizados para redirecionamento. O URL de retorno usado pelo site é `https://TEU-DOMINIO/admin-login`; em desenvolvimento/preview, autoriza também o URL correspondente.
5. Abre `/admin-login` no site e entra com a conta Google pretendida. Se a conta não tiver ainda o papel de administrador, a página apresenta o ID do utilizador e o SQL específico para autorizar essa conta.

Para atribuir manualmente a função de administrador pelo **SQL Editor** do Supabase, substitui o email pelo email Google correto e executa:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where lower(email) = lower('TEU-EMAIL-GOOGLE@gmail.com')
on conflict (user_id, role) do nothing;
```

**Segurança:** nunca coloques a chave `service_role` no frontend nem no GitHub. Mantém-na apenas nas variáveis de ambiente do servidor. O login Google autentica a conta; o papel `admin` continua a ser validado no banco de dados.

## Verificação antes da publicação

- [ ] Confirmar que as variáveis de ambiente Supabase estão configuradas no ambiente de publicação.
- [ ] Ativar e testar o fornecedor Google no Supabase.
- [ ] Testar o login de administrador e confirmar que uma conta sem papel `admin` não consegue abrir o painel.
- [ ] Testar publicação de produto, aprovação administrativa, registo de venda e envio/revisão de comprovativo.
- [ ] Executar `npm run build` e `npm run lint` no ambiente do projeto antes de publicar.
