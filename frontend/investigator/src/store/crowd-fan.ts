/** The request for the fan of records that lie on one another. One at a time, held in memory only. */
import { create } from "zustand";
import type { StoreApi, UseBoundStore } from "zustand";
import type { RecordRef } from "../lib/marks/types";

export interface FanRequest {
  records: readonly RecordRef[];
  lngLat: { lng: number; lat: number };
}

interface CrowdFanState {
  req: FanRequest | null;
  open(r: FanRequest): void;
  close(): void;
}

export const useCrowdFan: UseBoundStore<StoreApi<CrowdFanState>> = create<CrowdFanState>((set) => ({
  req: null,
  open: (req) => set({ req }),
  close: () => set({ req: null }),
}));
