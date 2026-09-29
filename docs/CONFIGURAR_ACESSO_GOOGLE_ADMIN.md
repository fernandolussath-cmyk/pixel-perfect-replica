# Configurar o acesso Google do administrador — Bazar do Bié

O botão **Continuar com Google** já existe em `/admin/login`. Para o autenticar funcionar, é necessário configurar o fornecedor Google no Supabase e atribuir a função administrativa à conta correta.

> Não coloques Client Secret, palavras-passe ou chaves privadas no código do frontend ou neste repositório.

## 1. Ativar o fornecedor Google no Supabase

1. Abre o [Dashboard do Supabase](https://supabase.com/dashboard) e seleciona o projeto ligado ao Bazar do Bié.
2. Abre **Authentication → Sign In / Providers** (em algumas versões aparece como **Authentication → Providers**).
3. Escolhe **Google** e ativa o fornecedor.
4. Mantém esta página aberta para copiar o **Callback URL** do Supabase, normalmente semelhante a:
   `https://<project-ref>.supabase.co/auth/v1/callback`

## 2. Criar credenciais OAuth no Google Cloud

1. Abre o [Google Cloud Console](https://console.cloud.google.com/).
2. Seleciona ou cria um projeto e configura o ecrã de consentimento OAuth.
3. Cria um **OAuth Client ID** do tipo **Web application**.
4. Em **Authorized redirect URIs**, adiciona exatamente o Callback URL apresentado pelo Supabase no passo anterior. Não uses o URL da página `/admin/login` neste campo.
5. Copia o Client ID e o Client Secret para os campos correspondentes do fornecedor Google no Supabase e guarda.

Se o Google pedir utilizadores de teste enquanto a aplicação OAuth estiver em modo de teste, adiciona o email Google que será usado pelo administrador.

## 3. Autorizar o endereço do site no Supabase

1. Em **Authentication → URL Configuration**, define **Site URL** para o endereço público real do Bazar do Bié.
2. Em **Redirect URLs**, adiciona o endereço completo da página de login:
   `https://O-TEU-DOMINIO/admin/login`
3. Se usas um endereço de pré-visualização Lovable, adiciona também o URL exato dessa pré-visualização com `/admin/login`. Os endereços de preview podem mudar; usa o domínio que aparece na barra do navegador.
4. Guarda as alterações.

O endereço enviado pelo código após a autenticação é `<origem-do-site>/admin/login?oauth=google`. Se o Supabase exigir uma correspondência exata, permite esse URL com o parâmetro `oauth=google` ou uma regra wildcard adequada à configuração do projeto.

## 4. Criar a conta Google no Supabase

1. Abre o site publicado do Bazar do Bié.
2. Vai a `/admin/login` e carrega em **Continuar com Google**.
3. Seleciona a conta Google que queres usar como administrador e conclui a autorização.
4. Se a página informar que a conta não tem permissões administrativas, isso é esperado antes de atribuir a função: a autenticação Google e a autorização administrativa são coisas diferentes.

Confirma no Supabase em **Authentication → Users** que a conta aparece e copia o email exato da conta Google.

## 5. Atribuir a função admin de forma segura

No Supabase, abre **SQL Editor**. Primeiro, substitui `teu-email@gmail.com` pelo email exato da tua conta Google e executa apenas esta consulta de verificação:

```sql
SELECT id, email
FROM auth.users
WHERE lower(email) = lower('teu-email@gmail.com');
```

Confirma que o resultado é exatamente a tua conta. Depois, executa a atribuição:

```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin'::public.app_role
FROM auth.users
WHERE lower(email) = lower('teu-email@gmail.com')
ON CONFLICT (user_id, role) DO NOTHING;
```

Confirma a função:

```sql
SELECT u.email, r.role
FROM auth.users AS u
JOIN public.user_roles AS r ON r.user_id = u.id
WHERE lower(u.email) = lower('teu-email@gmail.com');
```

A consulta deve mostrar a tua conta com a função `admin`. Executa estas instruções apenas no SQL Editor do projeto Supabase correto e nunca atribuas a função a um email que não reconheças.

## 6. Testar

1. Volta a `/admin/login` e atualiza a página.
2. Carrega em **Continuar com Google** e seleciona a conta autorizada.
3. Deverás ser encaminhado para `/admin`.

Se houver erro, anota a mensagem exata. Erros como fornecedor desativado, URI de redirecionamento não autorizada e falta da função `admin` têm causas diferentes.

## Limitação importante

As definições do fornecedor Google e os utilizadores do Supabase são configurações privadas do teu projeto; não podem ser verificadas nem alteradas a partir deste repositório GitHub. Esta documentação orienta a configuração manual no painel do Supabase e Google Cloud.
