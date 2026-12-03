import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSession } from "@/hooks/use-session";

export type CartLine = { productId: string; variantId?: string; quantity: number };
type CartContextValue = {
  items: CartLine[];
  count: number;
  addItem: (productId: string, quantity?: number, variantId?: string) => void;
  setQuantity: (productId: string, quantity: number, variantId?: string) => void;
  removeItem: (productId: string, variantId?: string) => void;
  clearCart: () => void;
};

const LEGACY_STORAGE_KEY = "bazar-do-bie-cart-v1";
const GUEST_ID_KEY = "bazar-do-bie-guest-id";
const CartContext = createContext<CartContextValue | null>(null);

function getGuestId() {
  let guestId = localStorage.getItem(GUEST_ID_KEY);
  if (!guestId) {
    guestId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(GUEST_ID_KEY, guestId);
  }
  return guestId;
}

function readCart(key: string): CartLine[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartLine =>
      item && typeof item.productId === "string" &&
      (item.variantId === undefined || typeof item.variantId === "string") &&
      Number.isInteger(item.quantity) && item.quantity > 0
    );
  } catch {
    localStorage.removeItem(key);
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: sessionLoading } = useSession();
  const [items, setItems] = useState<CartLine[]>([]);
  const [storageKey, setStorageKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;

    setReady(false);
    const nextKey = user?.id
      ? `bazar-do-bie-cart-user-v1:${user.id}`
      : `bazar-do-bie-cart-guest-v1:${getGuestId()}`;

    // Preserve an existing anonymous cart for the current guest, but never
    // expose the old shared cart to authenticated accounts.
    if (!user && !localStorage.getItem(nextKey)) {
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        localStorage.setItem(nextKey, legacy);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    }

    setItems(readCart(nextKey));
    setStorageKey(nextKey);
    setReady(true);
  }, [user?.id, sessionLoading, user]);

  useEffect(() => {
    if (ready && storageKey) {
      localStorage.setItem(storageKey, JSON.stringify(items));
    }
  }, [items, ready, storageKey]);

  const addItem = useCallback((productId: string, quantity = 1, variantId?: string) => {
    setItems((current) => {
      const existing = current.find((item) => item.productId === productId);
      if (existing) return current.map((item) => item.productId === productId
        ? (item.variantId === variantId
          ? { ...item, quantity: item.quantity + quantity }
          : { productId, ...(variantId ? { variantId } : {}), quantity })
        : item);
      return [...current, { productId, ...(variantId ? { variantId } : {}), quantity }];
    });
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number, variantId?: string) => {
    if (!Number.isInteger(quantity) || quantity < 1) return;
    setItems((current) => current.map((item) => item.productId === productId && item.variantId === variantId ? { ...item, quantity } : item));
  }, []);

  const removeItem = useCallback((productId: string, variantId?: string) => {
    setItems((current) => current.filter((item) => !(item.productId === productId && item.variantId === variantId)));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);
  const count = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

  const value = useMemo(() => ({ items, count, addItem, setQuantity, removeItem, clearCart }), [
    items, count, addItem, setQuantity, removeItem, clearCart,
  ]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart deve ser usado dentro de CartProvider.");
  return value;
}