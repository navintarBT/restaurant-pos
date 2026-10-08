import { useCallback, useEffect, useRef, useState } from "react";
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonButton,
  IonButtons,
  IonMenuButton,
  IonSpinner,
  IonSegment,
  IonSegmentButton,
  IonLabel,
  IonRefresher,
  IonRefresherContent,
} from "@ionic/react";
import { useAuth } from "../context/AuthContext";
import { subscribeToOpenOrders, advanceOrderStatus, getSalesByDateRange } from "../data/saleRepository";
import { playOrderAlert } from "../utils/notifySound";
import { todayStr } from "../components/DateRangeFilter";
import ShopHeaderTag from "../components/ShopHeaderTag";
import EmptyState from "../components/EmptyState";
import type { Sale } from "../data/types";

function timeAgo(d: Date): string {
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  if (mins < 1) return "ຫາກໍ່";
  if (mins < 60) return `${mins} ນາທີກ່ອນ`;
  return `${Math.floor(mins / 60)} ຊມ ${mins % 60} ນທ ກ່ອນ`;
}

function itemLine(item: Sale["items"][number]): string {
  const variant = item.variant.color && item.variant.color !== "__bundle__"
    ? ` (${item.variant.size}/${item.variant.color})`
    : item.variant.size ? ` (${item.variant.size})` : "";
  const flavors = item.selectedFlavors?.length ? ` · ${item.selectedFlavors.join("+")}` : "";
  const toppings = item.selectedToppings?.length ? ` · ${item.selectedToppings.join(", ")}` : "";
  return `${item.productName}${variant}${flavors}${toppings}`;
}

type Tab = "pending" | "inProgress" | "served" | "cancelled";

// Replaces Kitchen.tsx + Expedite.tsx — same subscribeToOpenOrders/
// advanceOrderStatus calls, merged into one 4-stage board so staff don't
// need to bounce between two separate pages to follow one ticket through.
const OrderManagement: React.FC = () => {
  const { shopId, permissions } = useAuth();
  const [tab, setTab] = useState<Tab>("pending");

  const [pending, setPending] = useState<Sale[]>([]);
  const [inProgress, setInProgress] = useState<Sale[]>([]); // cooking + ready
  const [served, setServed] = useState<Sale[]>([]);
  const [cancelled, setCancelled] = useState<Sale[]>([]);
  const [liveLoading, setLiveLoading] = useState(true);
  const [todayLoading, setTodayLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // null until the first snapshot lands — lets us tell "new ticket arrived
  // while watching" (play a sound) apart from "just loaded the existing
  // queue" (stay quiet) — same trick Kitchen.tsx/Expedite.tsx each used.
  const knownPendingIds = useRef<Set<string> | null>(null);
  const knownReadyIds = useRef<Set<string> | null>(null);

  // Tab 1 display + its own new-ticket sound (mirrors Kitchen.tsx exactly —
  // one subscription serves both, since nothing else feeds into "pending").
  useEffect(() => {
    if (!shopId) return;
    setLiveLoading(true);
    knownPendingIds.current = null;
    const unsubscribe = subscribeToOpenOrders(shopId, ["pending"], (orders) => {
      const ids = new Set(orders.map((o) => o.id));
      if (knownPendingIds.current !== null && [...ids].some((id) => !knownPendingIds.current!.has(id))) {
        playOrderAlert();
      }
      knownPendingIds.current = ids;
      setPending(orders);
      setLiveLoading(false);
    });
    return unsubscribe;
  }, [shopId]);

  // Tab 2 display (cooking + ready combined).
  useEffect(() => {
    if (!shopId) return;
    const unsubscribe = subscribeToOpenOrders(shopId, ["cooking", "ready"], setInProgress);
    return unsubscribe;
  }, [shopId]);

  // Separate "ready" sound tracker, independent of tab 2's combined display
  // subscription above — a ticket merely advancing pending→cooking would
  // otherwise look like a "new" entrant to the cooking+ready set and wrongly
  // trigger the ready-ticket chime.
  useEffect(() => {
    if (!shopId) return;
    knownReadyIds.current = null;
    const unsubscribe = subscribeToOpenOrders(shopId, ["ready"], (orders) => {
      const ids = new Set(orders.map((o) => o.id));
      if (knownReadyIds.current !== null && [...ids].some((id) => !knownReadyIds.current!.has(id))) {
        playOrderAlert();
      }
      knownReadyIds.current = ids;
    });
    return unsubscribe;
  }, [shopId]);

  // Tabs 3-4: one-shot, today-scoped (not realtime — served/cancelled only
  // grow over a long day, unlike tabs 1-2 which naturally stay small since
  // tickets leave the moment they're advanced).
  const loadToday = useCallback(async () => {
    if (!shopId) return;
    setTodayLoading(true);
    try {
      const today = new Date(todayStr());
      const all = await getSalesByDateRange(shopId, today, today);
      setServed(all.filter((s) => s.status === "served"));
      setCancelled(all.filter((s) => s.status === "cancelled"));
    } finally {
      setTodayLoading(false);
    }
  }, [shopId]);

  useEffect(() => { loadToday(); }, [loadToday]);

  async function handleRefresh(e: CustomEvent) {
    await loadToday();
    (e.target as HTMLIonRefresherElement).complete();
  }

  async function advance(order: Sale, next: "cooking" | "ready" | "served") {
    if (!shopId) return;
    setBusyId(order.id);
    try {
      await advanceOrderStatus(shopId, order.id, next);
    } finally {
      setBusyId(null);
    }
  }

  function TicketCard({ order, badge, action }: {
    order: Sale;
    badge: { text: string; color: string; bg: string };
    action?: { label: string; onClick: () => void };
  }) {
    return (
      <div style={{
        background: "var(--app-surface)", borderRadius: 16, padding: "14px 16px",
        boxShadow: "0 2px 10px rgba(0,0,0,0.07)", border: `1.5px solid ${badge.color}`,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontWeight: 800, fontSize: "1rem", color: "var(--ion-text-color)" }}>
            {order.tableLabel || "ຂາຍໜ້າຮ້ານ"}
          </span>
          <span style={{
            fontSize: "0.7rem", fontWeight: 700, padding: "2px 10px", borderRadius: 20,
            background: badge.bg, color: badge.color,
          }}>
            {badge.text} · {timeAgo(order.createdAt)}
          </span>
        </div>
        <div style={{ display: "grid", gap: 4, marginBottom: action ? 12 : 0 }}>
          {order.items.map((item, idx) => (
            <div key={idx} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.88rem" }}>
              <span style={{ color: "var(--ion-text-color)" }}>{itemLine(item)}</span>
              <span style={{ fontWeight: 700, color: "var(--ion-color-primary)" }}>×{item.quantity}</span>
            </div>
          ))}
        </div>
        {order.status === "cancelled" && order.cancelReason && (
          <p style={{ margin: "8px 0 0", fontSize: "0.82rem", color: "var(--ion-text-color)" }}>
            ເຫດຜົນ: {order.cancelReason}
          </p>
        )}
        {order.status === "cancelled" && (
          <p style={{ margin: "4px 0 0", fontSize: "0.72rem", color: "var(--app-text-muted)" }}>
            ຍົກເລີກໂດຍ {order.cancelledByName || "-"}{order.cancelledAt ? ` · ${timeAgo(order.cancelledAt)}` : ""}
          </p>
        )}
        {action && (
          <IonButton
            expand="block" color="success" disabled={busyId === order.id}
            onClick={action.onClick} style={{ "--border-radius": "10px", height: 42, marginTop: 12 }}
          >
            {busyId === order.id ? <IonSpinner name="dots" style={{ width: 18, height: 18 }} /> : action.label}
          </IonButton>
        )}
      </div>
    );
  }

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar className="has-shop-tag">
          <IonButtons slot="start">
            <IonMenuButton autoHide={false} />
          </IonButtons>
          <div slot="start"><ShopHeaderTag /></div>
          <IonTitle>ຈັດການອໍເດີ້</IonTitle>
        </IonToolbar>
        <IonToolbar>
          <IonSegment value={tab} onIonChange={(e) => setTab(e.detail.value as Tab)} scrollable>
            <IonSegmentButton value="pending"><IonLabel>ລໍຖ້າສົ່ງຄົວ</IonLabel></IonSegmentButton>
            <IonSegmentButton value="inProgress"><IonLabel>ສົ່ງຄົວແລ້ວ</IonLabel></IonSegmentButton>
            <IonSegmentButton value="served"><IonLabel>ເສີບແລ້ວ</IonLabel></IonSegmentButton>
            <IonSegmentButton value="cancelled"><IonLabel>ຍົກເລີກ</IonLabel></IonSegmentButton>
          </IonSegment>
        </IonToolbar>
      </IonHeader>

      <IonContent>
        {(tab === "served" || tab === "cancelled") && (
          <IonRefresher slot="fixed" onIonRefresh={handleRefresh}>
            <IonRefresherContent />
          </IonRefresher>
        )}

        {tab === "pending" && (
          <>
            {liveLoading && (
              <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
                <IonSpinner name="crescent" color="primary" />
              </div>
            )}
            {!liveLoading && pending.length === 0 && <EmptyState icon="👨‍🍳" title="ບໍ່ມີອໍເດີ້ຄ້າງ" />}
            <div style={{ padding: "12px 16px 28px", display: "grid", gap: 12 }}>
              {pending.map((order) => (
                <TicketCard
                  key={order.id}
                  order={order}
                  badge={{ text: "ລໍຖ້າ", color: "var(--app-border)", bg: "var(--app-surface-alt)" }}
                  action={permissions.canCook ? { label: "ເລີ່ມເຮັດ", onClick: () => advance(order, "cooking") } : undefined}
                />
              ))}
            </div>
          </>
        )}

        {tab === "inProgress" && (
          <>
            {!liveLoading && inProgress.length === 0 && <EmptyState icon="🍽️" title="ບໍ່ມີອາຫານກຳລັງກະກຽມ" />}
            <div style={{ padding: "12px 16px 28px", display: "grid", gap: 12 }}>
              {inProgress.map((order) => {
                const isReady = order.status === "ready";
                const action = isReady
                  ? (permissions.canExpedite ? { label: "ເສີບແລ້ວ", onClick: () => advance(order, "served") } : undefined)
                  : (permissions.canCook ? { label: "ພ້ອມເສີບແລ້ວ", onClick: () => advance(order, "ready") } : undefined);
                return (
                  <TicketCard
                    key={order.id}
                    order={order}
                    badge={isReady
                      ? { text: "ພ້ອມເສີບ", color: "var(--ion-color-primary)", bg: "var(--app-accent-surface)" }
                      : { text: "ກຳລັງເຮັດ", color: "var(--app-warning)", bg: "var(--app-warning-surface)" }}
                    action={action}
                  />
                );
              })}
            </div>
          </>
        )}

        {tab === "served" && (
          <>
            {todayLoading && (
              <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
                <IonSpinner name="crescent" color="primary" />
              </div>
            )}
            {!todayLoading && served.length === 0 && <EmptyState icon="✅" title="ບໍ່ມີອໍເດີ້ທີ່ເສີບແລ້ວມື້ນີ້" />}
            <div style={{ padding: "12px 16px 28px", display: "grid", gap: 12 }}>
              {served.map((order) => (
                <TicketCard
                  key={order.id}
                  order={order}
                  badge={{ text: "ເສີບແລ້ວ", color: "var(--app-success)", bg: "var(--app-success-surface)" }}
                />
              ))}
            </div>
          </>
        )}

        {tab === "cancelled" && (
          <>
            {todayLoading && (
              <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
                <IonSpinner name="crescent" color="primary" />
              </div>
            )}
            {!todayLoading && cancelled.length === 0 && <EmptyState icon="🗒️" title="ບໍ່ມີອໍເດີ້ທີ່ຍົກເລີກມື້ນີ້" />}
            <div style={{ padding: "12px 16px 28px", display: "grid", gap: 12 }}>
              {cancelled.map((order) => (
                <TicketCard
                  key={order.id}
                  order={order}
                  badge={{ text: "ຍົກເລີກ", color: "var(--app-danger)", bg: "var(--app-danger-surface)" }}
                />
              ))}
            </div>
          </>
        )}
      </IonContent>
    </IonPage>
  );
};

export default OrderManagement;
