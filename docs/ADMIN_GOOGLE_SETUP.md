# Configurar acesso Google do administrador — Bazar do Bié

Este procedimento é feito uma única vez por alguém com acesso ao painel do projeto Supabase. Não coloques chaves secretas no código, no GitHub ou no navegador.

## 1. Ativar Google no Supabase

1. Abre https://supabase.com/dashboard e seleciona o projeto usado pelo Bazar do Bié.
2. Vai a **Authentication → Sign In / Providers** (o nome pode variar ligeiramente) e abre **Google**.
3. Ativa o fornecedor Google.
4. No Google Cloud Console, cria/configura um OAuth Client ID do tipo **Web application**.
5. No Google Cloud, adiciona como **Authorized redirect URI** o callback mostrado pelo Supabase na página do fornecedor. Normalmente tem este formato: `https://<PROJECT-REF>.supabase.co/auth/v1/callback`. Usa o endereço exato que o Supabase apresenta.
6. Copia o Client ID e Client Secret para os campos do fornecedor Google no Supabase e guarda.
7. Em **Authentication → URL Configuration**, adiciona o endereço público do site à lista **Redirect URLs**, incluindo o caminho de retorno `https://TEU-DOMINIO/admin/login` (e, se necessário, o endereço de preview que realmente usas). Não uses um domínio inventado; usa o domínio do site publicado.

## 2. Criar a sessão Google

1. Abre o site publicado e vai a `/admin/login`.
2. Clica em **Continuar com Google** e escolhe a conta Google que será a conta administrativa.
3. Mesmo que o site diga que ainda não tem permissões, deixa a sessão criada. A conta precisa de autenticar-se pelo menos uma vez para aparecer em `auth.users`.

## 3. Atribuir a função admin à conta certa

1. No Supabase, abre **Authentication → Users**.
2. Localiza a conta pelo endereço de email Google e confirma cuidadosamente que é a tua conta.
3. Copia o **User UID** dessa conta.
4. Abre **SQL Editor → New query** e executa o SQL abaixo, substituindo `COLA_AQUI_O_USER_UID` pelo UID confirmado (mantém as aspas simples).

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where id = 'COLA_AQUI_O_USER_UID'::uuid
on conflict (user_id, role) do nothing;
```

O comando só concede o papel ao UID específico que verificaste. Não concedas `admin` a todas as contas nem uses uma política pública que permita aos utilizadores atribuírem o próprio papel.

## 4. Testar

1. Volta a `/admin/login` e atualiza a página.
2. Se já estiver autenticado, clica em **Continuar como conta atual**; caso contrário, usa Google novamente com a mesma conta.
3. O acesso deve encaminhar para `/admin`.

## Se algo falhar

- Erro `redirect_uri_mismatch`: o callback no Google Cloud não corresponde exatamente ao callback apresentado pelo Supabase.
- Erro de URL/redirect não autorizado: adiciona o endereço exato do site à lista Redirect URLs do Supabase.
- Google funciona, mas o painel recusa acesso: confirma que o UID autenticado corresponde ao UID inserido em `public.user_roles`.
- Não partilhes o Client Secret, chaves de serviço, palavras-passe ou tokens em mensagens ou commits.
