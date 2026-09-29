# Configurar o acesso Google do administrador — Bazar do Bié

Este guia configura o login Google e atribui permissões administrativas manualmente. Não coloques Client Secrets, palavras-passe nem chaves privadas no código ou no GitHub.

## 1. Ativar Google no Supabase

1. Abre o projeto Supabase que está ligado ao Bazar do Bié.
2. Vai a **Authentication → Sign In / Providers** (o nome pode variar) e abre **Google**.
3. Ativa o fornecedor. Se ainda não tens credenciais, abre o Google Cloud Console, cria/seleciona um projeto, configura o ecrã de consentimento OAuth e cria um cliente OAuth do tipo **Web application**.
4. No Google Cloud, adiciona como **Authorized redirect URI** o callback indicado pelo Supabase na configuração do fornecedor Google. Normalmente tem o formato `https://<PROJECT_REF>.supabase.co/auth/v1/callback`. Usa o valor exato mostrado pelo teu painel.
5. Copia o Client ID e o Client Secret para os campos correspondentes no painel Supabase. Não os coloques no repositório.
6. Em **Authentication → URL Configuration**, adiciona o domínio publicado do Bazar do Bié aos URLs permitidos. Adiciona também o URL de redirecionamento `https://<TEU_DOMINIO>/admin/login?oauth=google` (e o endereço de pré-visualização se o usares). O URL tem de corresponder ao domínio real.

## 2. Entrar uma vez com a conta Google correta

1. Abre `https://<TEU_DOMINIO>/admin/login`.
2. Toca em **Continuar com Google** e escolhe a conta Google que será a proprietária administrativa.
3. Se o Supabase devolver um erro, confirma primeiro os passos 1 e 2 e usa a mensagem apresentada pela página.

## 3. Atribuir a função admin

Depois do primeiro login Google, abre **Supabase → SQL Editor** e executa a consulta abaixo, substituindo `TEU_EMAIL_GOOGLE@gmail.com` pelo endereço exato da tua conta Google. Executa-a apenas no projeto Supabase correto e com uma conta que tenha acesso de administrador ao painel Supabase.

```sql
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where lower(email) = lower('TEU_EMAIL_GOOGLE@gmail.com')
on conflict (user_id, role) do nothing;
```

Confirma o resultado:

```sql
select u.email, r.role
from auth.users u
join public.user_roles r on r.user_id = u.id
where lower(u.email) = lower('TEU_EMAIL_GOOGLE@gmail.com');
```

A consulta de confirmação deve mostrar a tua conta e a função `admin`. Se não devolver linhas, confirma que já iniciaste sessão com essa conta Google no projeto Supabase certo e que o email foi escrito exatamente.

## 4. Testar

1. Volta a `/admin/login`.
2. Atualiza a página e escolhe **Continuar com Google**.
3. A conta autorizada deve ser encaminhada para `/admin`.

## Segurança

- Nunca uses uma opção de inscrição pública que atribua automaticamente a função `admin`.
- Nunca coloques uma chave `service_role` no navegador ou no GitHub.
- A função administrativa deve ser atribuída apenas pelo SQL Editor ou por um processo administrativo seguro.
- O login Google autentica a identidade; a tabela `public.user_roles` é que autoriza o acesso ao painel.
