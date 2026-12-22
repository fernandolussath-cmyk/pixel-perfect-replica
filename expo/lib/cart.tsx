import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { clampQuantity, type CartLine } from "./cart-rules";

const STORAGE_KEY = "bazar-cart-v1";

type CartValue = {
  lines: CartLine[];
  ready: boolean;
  count: number;
  add: (line: CartLine) => void;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  restore: (line: CartLine, index: number) => void;
  clear: () => void;
};

const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const saved: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(saved)) setLines(saved as CartLine[]);
      })
      .catch(() => undefined)
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(lines)).catch(() => undefined);
  }, [lines]);

  const add = useCallback((line: CartLine) => {
    setLines((current) => {
      const index = current.findIndex((entry) => entry.key === line.key);
      if (index < 0) return [...current, line];
      const next = [...current];
      const existing = next[index]!;
      next[index] = { ...line, quantity: clampQuantity(existing.quantity + line.quantity, line.minimumQuantity) };
      return next;
    });
  }, []);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setLines((current) =>
      current.map((entry) => (entry.key === key ? { ...entry, quantity: clampQuantity(quantity, entry.minimumQuantity) } : entry)),
    );
  }, []);

  const remove = useCallback((key: string) => setLines((current) => current.filter((entry) => entry.key !== key)), []);

  const restore = useCallback((line: CartLine, index: number) => {
    setLines((current) => {
      if (current.some((entry) => entry.key === line.key)) return current;
      const next = [...current];
      next.splice(Math.min(index, next.length), 0, line);
      return next;
    });
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const value = useMemo<CartValue>(
    () => ({
      lines,
      ready,
      count: lines.reduce((sum, line) => sum + line.quantity, 0),
      add,
      setQuantity,
      remove,
      restore,
      clear,
    }),
    [lines, ready, add, setQuantity, remove, restore, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartValue {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}
