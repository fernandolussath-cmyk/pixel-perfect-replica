/** A ride's states in the passenger's words, as the website shows them. */
export const rideStatusLabels: Record<string, string> = {
  pendente: "A aguardar a resposta do motorista",
  aguarda_proposta: "A aguardar que o motorista proponha um preço",
  proposta_enviada: "O motorista propôs um preço",
  aceite: "Viagem aceite",
  a_caminho: "Motorista a caminho",
  chegou_passageiro: "Motorista chegou ao passageiro",
  em_viagem: "Viagem em andamento",
  concluida: "Viagem concluída",
  recusado: "Pedido recusado",
  expirado: "Pedido expirado",
  cancelado: "Pedido cancelado",
};

export const ACTIVE_RIDE = ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"];
export const WAITING_RIDE = ["pendente", "aguarda_proposta", "proposta_enviada"];
export const ENDED_RIDE = ["recusado", "expirado", "cancelado"];

export function rideStatusLabel(status: string): string {
  return rideStatusLabels[status] ?? "Estado da viagem actualizado";
}

export const biStatusLabels: Record<string, string> = {
  pendente: "BI à espera de verificação pela administração",
  verificado: "BI verificado",
  rejeitado: "BI rejeitado — corrija os dados e guarde novamente",
};
