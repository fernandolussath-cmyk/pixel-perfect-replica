import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Send, UserRound, X, Bell, Circle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { createChatConversation, getChatInbox } from "@/lib/seller.functions";
import { notifyChatMessage } from "@/lib/push.functions";

type ContextType = "produto" | "servico" | "mototaxi";

type Props = {
  contextType: ContextType;
  contextId: string;
  recipientId: string;
  recipientName: string;
  className?: string;
};

export function ChatLauncher({ contextType, contextId, recipientId, recipientName, className = "" }: Props) {
  const { user } = useSession();
  const runCreate = useServerFn(createChatConversation);
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);

  async function start() {
    if (!user) {
      toast.error("Inicia sessão para falar com o vendedor.");
      return;
    }
    try {
      const conversation = await runCreate({ data: { contextType, contextId, recipientId } });
      setConversationId(conversation.id);
      setOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível abrir o chat.");
    }
  }

  return (
    <>
      <button type="button" onClick={start} className={"inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-primary px-4 py-2 text-sm font-bold text-primary hover:bg-primary/10 " + className}>
        <MessageCircle className="h-4 w-4" /> Falar com {contextType === "mototaxi" ? "o motorista" : "o vendedor"}
      </button>
      {open && conversationId && (
        <ChatWindow conversationId={conversationId} title={recipientName} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

export function ChatInbox() {
  const { user } = useSession();
  const qc = useQueryClient();
  const inbox = useQuery({
    queryKey: ["chat-inbox", user?.id],
    enabled: !!user,
    queryFn: async () => getChatInbox(),
    refetchInterval: 15000,
  });
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel("chat-inbox-" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, (payload) => {
        qc.invalidateQueries({ queryKey: ["chat-inbox", user.id] });
        if (payload.new && (payload.new as any).sender_user_id !== user.id) {
          notifyNewMessage();
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, qc]);

  if (!user) return <div className="rounded-2xl border border-border p-4 text-sm">Inicia sessão para ver as conversas.</div>;
  const conversations = inbox.data ?? [];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div><h2 className="font-display text-xl font-black">Mensagens</h2><p className="text-sm text-muted-foreground">Conversa diretamente com clientes.</p></div>
        <button type="button" onClick={() => enableNotifications()} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-bold"><Bell className="h-4 w-4"/> Ativar notificações</button>
      </div>
      {conversations.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não tens conversas.</div> : (
        <div className="grid gap-2">
          {conversations.map((c: any) => (
            <button key={c.id} type="button" onClick={() => setActive(c.id)} className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-3 text-left hover:border-primary/40">
              <div className="relative grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary"><UserRound className="h-5 w-5"/>{c.other_online && <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-card bg-emerald-500"/>}</div>
              <div className="min-w-0 flex-1"><p className="font-bold">{c.other_name}</p><p className="text-xs text-muted-foreground">{c.context_type === "produto" ? "Produto" : c.context_type === "servico" ? "Serviço" : "Mototáxi"} · {c.other_online ? "Disponível agora" : "Offline"}</p></div>
              <span className="text-xs text-muted-foreground">{new Date(c.last_message_at).toLocaleDateString("pt-PT")}</span>
            </button>
          ))}
        </div>
      )}
      {active && <ChatWindow conversationId={active} title={conversations.find((c:any)=>c.id===active)?.other_name || "Conversa"} onClose={() => setActive(null)} />}
    </div>
  );
}

function ChatWindow({ conversationId, title, onClose }: { conversationId: string; title: string; onClose: () => void }) {
  const { user } = useSession();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [online, setOnline] = useState(false);

  async function load() {
    const { data, error } = await supabase.from("chat_messages").select("id,sender_user_id,body,created_at,read_at").eq("conversation_id", conversationId).order("created_at", { ascending: true });
    if (!error) setMessages(data ?? []);
  }

  useEffect(() => {
    load();
    if (!user) return;
    const channel = supabase.channel("chat-room-" + conversationId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: "conversation_id=eq." + conversationId }, (payload) => {
        setMessages((current) => current.some(m => m.id === (payload.new as any).id) ? current : [...current, payload.new]);
        if ((payload.new as any).sender_user_id !== user.id) notifyNewMessage();
      })
      .subscribe();

    const timer = window.setInterval(async () => {
      await supabase.from("chat_presence").upsert({ user_id: user.id, available: true, last_seen_at: new Date().toISOString() });
      const { data } = await supabase.from("chat_conversations").select("customer_user_id,recipient_user_id").eq("id", conversationId).single();
      const otherId = data ? (data.customer_user_id === user.id ? data.recipient_user_id : data.customer_user_id) : null;
      if (otherId) {
        const { data: presence } = await supabase.from("chat_presence").select("available,last_seen_at").eq("user_id", otherId).maybeSingle();
        setOnline(Boolean(presence?.available) && Date.now() - new Date(presence?.last_seen_at ?? 0).getTime() < 120000);
      }
    }, 30000);
    return () => { window.clearInterval(timer); supabase.removeChannel(channel); };
  }, [conversationId, user?.id]);

  async function send() {
    const text = body.trim();
    if (!text || !user || sending) return;
    setSending(true);
    const { error } = await supabase.from("chat_messages").insert({ conversation_id: conversationId, sender_user_id: user.id, body: text });
    if (error) toast.error(error.message);
    else {
      setBody("");
      notifyChatMessage({ data: { conversationId, preview: text } }).catch(() => {});
    }
    setSending(false);
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-[80] mx-auto flex h-[min(620px,80vh)] max-w-md flex-col overflow-hidden rounded-3xl border border-border bg-background shadow-2xl">
      <div className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-primary-foreground/15"><MessageCircle className="h-5 w-5"/></div>
        <div className="min-w-0 flex-1"><p className="font-bold">{title}</p><p className="flex items-center gap-1 text-xs opacity-80"><Circle className={"h-2 w-2 fill-current " + (online ? "text-emerald-300" : "text-muted")} />{online ? "Disponível agora" : "Pode responder quando estiver disponível"}</p></div>
        <button type="button" onClick={onClose} aria-label="Fechar chat"><X className="h-5 w-5"/></button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto bg-secondary/30 p-3">
        {messages.length === 0 && <div className="rounded-2xl bg-card p-4 text-center text-sm text-muted-foreground">Olá! Esclarece aqui as tuas dúvidas antes de comprar ou pedir o serviço.</div>}
        {messages.map(m => <div key={m.id} className={"flex " + (m.sender_user_id === user?.id ? "justify-end" : "justify-start")}><div className={"max-w-[82%] rounded-2xl px-3 py-2 text-sm " + (m.sender_user_id === user?.id ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-card border border-border")}><p className="whitespace-pre-wrap break-words">{m.body}</p><p className="mt-1 text-[10px] opacity-60">{new Date(m.created_at).toLocaleTimeString("pt-PT",{hour:"2-digit",minute:"2-digit"})}</p></div></div>)}
      </div>
      <div className="border-t border-border bg-background p-3">
        <div className="flex gap-2"><input value={body} onChange={e=>setBody(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void send();}}} placeholder="Escreve a tua mensagem..." maxLength={2000} className="min-h-11 flex-1 rounded-xl border border-border bg-secondary px-3 text-sm"/><button type="button" onClick={()=>void send()} disabled={!body.trim()||sending} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50"><Send className="h-4 w-4"/></button></div>
      </div>
    </div>
  );
}

async function enableNotifications() {
  if (!("Notification" in window)) { toast.error("Este navegador não suporta notificações."); return; }
  const permission = await Notification.requestPermission();
  if (permission === "granted") toast.success("Notificações do chat ativadas neste dispositivo.");
  else toast.error("Permissão de notificações não concedida.");
}

function notifyNewMessage() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  new Notification("Nova mensagem — Bazar do Bié", { body: "Recebeste uma nova mensagem no chat.", icon: "/favicon.ico" });
}
