export const paymentLabel: Record<string, string> = {
  keche: "Dinheiro",
  iban: "Transferência bancária",
  express: "Multicaixa Express",
};

export function orderStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: "A aguardar o vendedor",
    confirmed: "Confirmada",
    shipped: "Enviada",
    delivered: "Entregue",
    cancelled: "Cancelada",
    expired: "Expirada",
  };
  return labels[status] ?? "Em curso";
}

export function serviceStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    novo_pedido: "Pedido enviado",
    em_analise: "Em análise",
    orcamento_enviado: "Orçamento enviado",
    aguardando_confirmacao: "A aguardar a sua confirmação",
    confirmado: "Confirmado",
    em_execucao: "Em execução",
    concluido: "Concluído",
    cancelado: "Cancelado",
  };
  return labels[status] ?? "Em curso";
}

export function conditionLabel(condition: string): string {
  const labels: Record<string, string> = { novo: "Novo", usado: "Usado", seminovo: "Seminovo" };
  return labels[condition] ?? condition;
}
