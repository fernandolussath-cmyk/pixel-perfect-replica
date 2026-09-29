# Configurar o login Google do administrador — Bazar do Bié

Este guia configura o OAuth Google e concede acesso administrativo a uma conta específica. Não coloques Client Secrets, passwords ou chaves privadas no código ou neste ficheiro.

## 1. Ativar o fornecedor Google no Supabase

1. Abre o dashboard do Supabase e seleciona o projeto que está ligado ao Bazar do Bié.
2. Vai a **Authentication → Sign In / Providers** (em algumas versões aparece como **Authentication → Providers**).
3. Abre **Google** e ativa o fornecedor.
4. No Google Cloud Console, cria/configura um OAuth Client do tipo **Web application**.
5. Copia o **Client ID** e o **Client Secret** para os campos correspondentes no fornecedor Google do Supabase e guarda.
6. Na página do fornecedor Google do Supabase, copia o **Callback URL / Redirect URL** apresentado e adiciona-o nos **Authorized redirect URIs** do cliente OAuth no Google Cloud. Usa o valor exato mostrado pelo teu projeto Supabase.

## 2. Autorizar os endereços de redirecionamento

1. No Supabase, abre **Authentication → URL Configuration**.
2. Define o **Site URL** como o endereço público real do Bazar do Bié.
3. Em **Redirect URLs**, adiciona o endereço exato do site seguido de `/admin/login`. Se usas mais de um domínio (por exemplo, preview e produção), adiciona apenas os endereços que controlas e realmente utilizas.
4. Guarda as alterações.

O login da aplicação redireciona para `/admin/login?oauth=google` no domínio em que o utilizador iniciou o acesso. Esse domínio precisa de estar permitido na lista de Redirect URLs do Supabase.

## 3. Criar a sessão Google

1. Abre o site publicado e entra em `/admin/login`.
2. Escolhe **Continuar com Google** e seleciona a conta Google que será a administradora.
3. Mesmo que a página informe que falta a função admin, não é necessário tentar várias contas. Abre o Supabase para concluir o passo seguinte.

## 4. Atribuir a função admin à conta correta

1. No Supabase, abre **Authentication → Users**.
2. Localiza a conta pelo email Google exato e copia o **User UID**.
3. Abre **SQL Editor → New query**.
4. Substitui `COLOCA_AQUI_O_UID_DA_TUA_CONTA` pelo UID copiado e executa:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where id = 'COLOCA_AQUI_O_UID_DA_TUA_CONTA'::uuid
on conflict (user_id, role) do nothing
returning user_id, role;
```

A consulta deve devolver uma linha com a função `admin`. Se não devolver nenhuma linha, confirma que copiaste o UID correto e que a conta aparece em **Authentication → Users**.

**Segurança:** executa esta operação apenas para a tua própria conta Google, usando o SQL Editor do projeto correto. Nunca coloques uma chave `service_role` no frontend nem atribuas a função admin a todas as contas.

## 5. Testar

1. Volta a `/admin/login` no mesmo domínio.
2. Se a sessão Google continuar ativa, toca em **Continuar como conta atual**. Caso contrário, escolhe **Continuar com Google** outra vez.
3. A aplicação verifica a função `admin` em `public.user_roles` antes de abrir `/admin`.

## Se ainda não funcionar

- Erro de `redirect_uri_mismatch`: compara o Callback URL do Supabase com os Authorized redirect URIs no Google Cloud; têm de corresponder exatamente.
- Erro `Unsupported provider` ou fornecedor desativado: ativa Google no Supabase e guarda as credenciais OAuth.
- A autenticação funciona, mas diz que falta admin: confirma a linha em `public.user_roles` para o mesmo UID que aparece em Authentication → Users.
- Página não abre no domínio publicado: publica a versão atual da aplicação e confirma que o caminho `/admin/login` é servido pelo domínio correto.
