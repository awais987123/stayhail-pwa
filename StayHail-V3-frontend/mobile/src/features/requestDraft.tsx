import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { NewStayRequest, PlaceKind } from '@/api/types';
import { nightsBetween } from '@/lib/format';

/** The six-step request flow keeps its answers here until "Send my request". */
export interface Draft {
  city: string | null;
  area: string | null;
  checkIn: string | null;
  checkOut: string | null;
  adults: number;
  children: number;
  infants: number;
  family: boolean;
  kinds: PlaceKind[];
  budgetPerNight: number;
  preferences: string[];
  note: string;
}

const EMPTY: Draft = {
  city: null, area: null, checkIn: null, checkOut: null, adults: 2, children: 0, infants: 0, family: false,
  kinds: [], budgetPerNight: 8000, preferences: [], note: '',
};

interface Ctx {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  reset: () => void;
  nights: number;
  toRequest: () => NewStayRequest | null;
}

const C = createContext<Ctx | null>(null);

export function RequestDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const value = useMemo<Ctx>(() => {
    const nights = draft.checkIn && draft.checkOut ? nightsBetween(draft.checkIn, draft.checkOut) : 0;
    return {
      draft,
      nights,
      set: (patch) => setDraft((d) => ({ ...d, ...patch })),
      reset: () => setDraft(EMPTY),
      toRequest: () => {
        if (!draft.city || !draft.checkIn || !draft.checkOut || draft.kinds.length === 0) return null;
        return {
          city: draft.city, area: draft.area, checkIn: draft.checkIn, checkOut: draft.checkOut, adults: draft.adults,
          children: draft.children, infants: draft.infants, family: draft.family, kinds: draft.kinds,
          budgetPerNight: draft.budgetPerNight, preferences: draft.preferences, note: draft.note.trim() || null,
        };
      },
    };
  }, [draft]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useDraft() {
  const v = useContext(C);
  if (!v) throw new Error('useDraft must be used inside RequestDraftProvider');
  return v;
}
