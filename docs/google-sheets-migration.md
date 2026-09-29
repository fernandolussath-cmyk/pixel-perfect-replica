# Google Sheets como fonte principal de dados

## Estado da implementação

Esta integração é uma primeira etapa segura, não uma substituição completa do Supabase. O adaptador e a preparação dos separadores estão no código; os fluxos da aplicação ainda consultam o Supabase. Não desligues o Supabase nem removas dados existentes até a migração de leitura/escrita e a validação estarem concluídas.

## Configuração no Google

1. Cria uma Google Sheet dedicada ao Bazar do Bié.
2. No Google Cloud Console, ativa a Google Sheets API num projeto controlado pelo administrador.
3. Cria uma Service Account e gera uma chave privada. Trata a chave como um segredo.
4. Partilha a folha com o email da Service Account com permissão de Editor.
5. Copia o ID da folha da URL. O ID é a parte entre `/d/` e `/edit`.

## Variáveis de ambiente do servidor

Configura no ambiente de servidor/hosting do projeto (por exemplo, variáveis de ambiente do Lovable), nunca em variáveis `VITE_*` e nunca no frontend:

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`: email da Service Account.
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`: chave PEM privada completa. Se a plataforma só aceitar uma linha, usa `\\n` nos lugares das quebras de linha.
- `GOOGLE_SHEETS_SPREADSHEET_ID`: ID da folha dedicada.

Não partilhes a chave privada no chat, em issues, commits, folhas de cálculo ou screenshots. Se já tiver sido exposta, revoga-a e cria outra.

## Preparar separadores

Depois de configurar as variáveis e partilhar a folha, entra no painel de administrador do Bazar do Bié, abre **Definições** e usa **Preparar separadores do Google Sheets**. A ação exige sessão autenticada e papel de administrador. Cria apenas separadores em falta e cabeçalhos em folhas vazias; não apaga dados existentes. Se já existir um separador com cabeçalhos incompatíveis, a ação falha para evitar sobrescrever dados.

## Separadores preparados

`sellers`, `products`, `product_images`, `categories`, `municipalities`, `user_roles`, `sales`, `commissions`, `commission_payments`, `notifications`, `comments`, `product_reservations`, `site_settings`, `bank_settings`.

Os campos de JSON devem ser guardados como texto JSON; IDs devem permanecer como texto. Fotografias e comprovativos devem continuar num armazenamento de ficheiros, guardando na folha apenas os respetivos URLs/caminhos.

## Plano obrigatório antes de tornar Sheets a fonte principal

1. Confirmar a estrutura real das tabelas e mapear todos os campos sem perda.
2. Fazer cópia de segurança/exportação do Supabase.
3. Implementar migração idempotente por ID e comparar contagens/registos.
4. Migrar todas as leituras e escritas para funções do servidor que validam a sessão e as permissões; não chamar Google Sheets diretamente do navegador.
5. Testar registo/login, produto pendente, aprovação administrativa, pagamentos, vendas, comissão de 5%, reservas, comentários e imagens.
6. Só depois mudar o tráfego para Sheets. Manter a exportação de recuperação antes de qualquer decisão de desligar o Supabase.

## Limitações importantes

Google Sheets não fornece transações relacionais, chaves estrangeiras, Row Level Security nem controlo de concorrência equivalente a uma base de dados. Reservas e vendas simultâneas podem duplicar operações se não forem coordenadas no servidor. Para um marketplace com pagamentos, é necessário um mecanismo de bloqueio/serialização e registos de auditoria, e o Google Sheets pode deixar de ser adequado quando houver tráfego elevado.
