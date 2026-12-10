"use client";

import {
  Coffee,
  Moon,
  Package,
  Sun,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { listReturnTo } from "@/lib/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  createOrder,
  updateOrder,
  type MealType,
  type OrderRecord,
} from "@/app/orders/actions";
import { saveOrderMaterialArrangement, type MaterialWithVendor } from "@/app/raw-materials/actions";
import type { CategoryWithDishes } from "@/app/menus/actions";
import { OrderDishesPanel } from "@/components/orders/order-menu-panel";
import {
  OrderMaterialsPanel,
  type OrderMaterialDraft,
} from "@/components/orders/order-materials-panel";
import { PersonsStepper } from "@/components/orders/persons-stepper";
import { calculateOrderTotal, calculateTotalWithExtraPlates, calculateVediTotal } from "@/lib/orders/pricing";
import { eventDateString } from "@/lib/orders/event-date";
import { buildOrderDishCatalog } from "@/lib/orders/dish-category-order";
import { normalizeMaterialUnit } from "@/lib/orders/vendor-allocations";

type OrderFormProps = {
  order: OrderRecord | null;
  suggestedOrderId: string;
  rawMaterials: MaterialWithVendor[];
  menuCatalog: CategoryWithDishes[];
};

type OrderFormSection = "details" | "materials" | "dishes";

const mealOptions: {
  value: MealType;
  label: string;
  icon: LucideIcon;
}[] = [
  { value: "breakfast", label: "Breakfast", icon: Coffee },
  { value: "lunch", label: "Lunch", icon: Sun },
  { value: "dinner", label: "Dinner", icon: Moon },
];

export function OrderForm({
  order,
  suggestedOrderId,
  rawMaterials,
  menuCatalog,
}: OrderFormProps) {
  const router = useRouter();
  const params = useSearchParams();
  const returnTo = listReturnTo(params.get("returnTo"), "/orders");
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** Blocks accidental submits when a footer button swaps under the same tap (common on Android). */
  const ignoreSubmitRef = useRef(false);
  const [footerLocked, setFooterLocked] = useState(false);
  const footerUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isEditing = order !== null;

  const [mealType, setMealType] = useState<MealType>(order?.mealType ?? "lunch");
  const [activeTab, setActiveTab] = useState<OrderFormSection>("details");
  const initialPlateCount = order?.numberOfPersons ?? 1;
  const [plateCount, setPlateCount] = useState(initialPlateCount);
  const [perPlateAmountDisplay, setPerPlateAmountDisplay] = useState(() => {
    if (order?.perPlateAmount) return order.perPlateAmount.toLocaleString("en-IN");
    if (order?.totalAmount && order.totalAmount % initialPlateCount === 0) {
      return (order.totalAmount / initialPlateCount).toLocaleString("en-IN");
    }
    return "";
  });
  const [vediPlatesDisplay, setVediPlatesDisplay] = useState(order?.vediPlates ? String(order.vediPlates) : "");
  const [vediRateDisplay, setVediRateDisplay] = useState(order?.vediPerPlateAmount ? order.vediPerPlateAmount.toLocaleString("en-IN") : "");
  const vediPlates = Number(vediPlatesDisplay);
  const vediPerPlateAmount = Number(vediRateDisplay.replace(/\D/g, ""));
  const vediTotal = calculateVediTotal(vediPlates, vediPerPlateAmount);
  const perPlateAmount = Number(perPlateAmountDisplay.replace(/\D/g, ""));
  const extraPlates = order?.extraPlates ?? 0;
  const totalPlateCount = plateCount + extraPlates;
  const platesSubtotal = calculateTotalWithExtraPlates(plateCount, extraPlates, perPlateAmount);
  const calculatedTotal = calculateOrderTotal(plateCount, extraPlates, perPlateAmount, vediPlates, vediPerPlateAmount);
  const [selectedDishIds, setSelectedDishIds] = useState<number[]>(order?.dishIds ?? []);
  const [hiTeaNotes, setHiTeaNotes] = useState(order?.hiTeaNotes ?? "");
  const orderedMenuCatalog = useMemo(() => buildOrderDishCatalog(menuCatalog), [menuCatalog]);

  const [selectedMaterials, setSelectedMaterials] = useState<OrderMaterialDraft[]>(
    () => {
      return rawMaterials.map((rm) => {
        const existing = order?.rawMaterials?.find(
          (m) => m.rawMaterialId === rm.id,
        );
        const defaultVendorId =
          rm.rawMaterialVendors.length > 0
            ? rm.rawMaterialVendors[0].vendor.id
            : null;
        const selectedVendorId = existing?.vendorId ?? defaultVendorId;

        return {
          rawMaterialId: rm.id,
          unitQty: existing?.unitQty ?? "",
          unitName: normalizeMaterialUnit(existing?.unitName ?? ""),
          notes: existing?.notes ?? "",
          description: existing?.description ?? "",
          timing: existing?.timing ?? "",
          vendorId: selectedVendorId,
          vendorAllocations: existing?.vendorAllocations?.length ? existing.vendorAllocations : selectedVendorId && existing?.unitQty ? [{ vendorId: selectedVendorId, unitQty: existing.unitQty }] : [],
        };
      });
    },
  );

  const [orderedMaterialIds, setOrderedMaterialIds] = useState<number[]>(() =>
    rawMaterials.map((material) => material.id),
  );
  const [isSavingMaterialOrder, setIsSavingMaterialOrder] = useState(false);
  const materialOrderSavingRef = useRef(false);

  async function reorderSelectedMaterials(selectedIds: number[]) {
    if (materialOrderSavingRef.current) return;
    const previous = orderedMaterialIds;
    const next = [
      ...selectedIds,
      ...previous.filter((id) => !selectedIds.includes(id)),
    ];
    materialOrderSavingRef.current = true;
    setIsSavingMaterialOrder(true);
    setOrderedMaterialIds(next);
    try {
      const result = await saveOrderMaterialArrangement(next);
      if (result.error) throw new Error(result.error);
    } catch (error) {
      setOrderedMaterialIds(previous);
      toast.error(error instanceof Error ? error.message : "Could not save the kitchen item arrangement. Try again.");
    } finally {
      materialOrderSavingRef.current = false;
      setIsSavingMaterialOrder(false);
    }
  }

  const sortedMaterials = useMemo(() => {
    const byId = new Map(
      rawMaterials.map((material) => [material.id, material]),
    );
    return orderedMaterialIds
      .map((id) => byId.get(id))
      .filter((material): material is MaterialWithVendor => Boolean(material));
  }, [orderedMaterialIds, rawMaterials]);

  function switchTab(tab: OrderFormSection) {
    // Ignore submit / residual clicks while the footer primary action swaps roles.
    ignoreSubmitRef.current = true;
    setFooterLocked(true);
    if (footerUnlockTimerRef.current) {
      clearTimeout(footerUnlockTimerRef.current);
    }
    footerUnlockTimerRef.current = setTimeout(() => {
      ignoreSubmitRef.current = false;
      setFooterLocked(false);
      footerUnlockTimerRef.current = null;
    }, 500);

    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function requestTabSwitch(tab: OrderFormSection) {
    // Defer the swap until after the current click/touch fully settles so the
    // new footer button (often type=submit) is not hit by the same gesture.
    window.setTimeout(() => switchTab(tab), 0);
  }

  useEffect(() => {
    return () => {
      if (footerUnlockTimerRef.current) {
        clearTimeout(footerUnlockTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const warnBeforeLink = (event: MouseEvent) => {
      if (!dirtyRef.current || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.download || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      if (savingRef.current || !window.confirm("Discard your unsaved order changes?")) {
        event.preventDefault();
        event.stopPropagation();
      } else dirtyRef.current = false;
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    document.addEventListener("click", warnBeforeLink, true);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      document.removeEventListener("click", warnBeforeLink, true);
    };
  }, []);

  function handleCancel() {
    if (savingRef.current) return;
    if (dirtyRef.current && !window.confirm("Discard your unsaved order changes?")) return;
    dirtyRef.current = false;
    router.push(returnTo);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;

    if (ignoreSubmitRef.current || footerLocked) {
      return;
    }

    const form = event.currentTarget;
    if (!form.checkValidity()) {
      const invalidTiming = form.querySelector("[data-delivery-timing] select:invalid");
      setError(invalidTiming ? "Complete the delivery timing or clear it to use the meal name." : "Please complete the required order details highlighted below.");
      switchTab(invalidTiming ? "materials" : "details");
      window.setTimeout(() => form.reportValidity(), 50);
      return;
    }

    const selectedById = new Map(selectedMaterials.map((item) => [item.rawMaterialId, item]));
    const itemsToSubmit = orderedMaterialIds
      .map((id) => selectedById.get(id))
      .filter((item): item is OrderMaterialDraft => Boolean(item))
      .filter((item) => item.unitQty.trim() !== "" && item.unitQty !== "0");

    if (itemsToSubmit.some((item) => item.unitName.trim() === "")) {
      setError("Please specify a unit for all selected materials.");
      switchTab("materials");
      return;
    }

    const formData = new FormData(event.currentTarget);
    const rawDiscount = String(formData.get("discount") || "").trim();
    const discountType = String(formData.get("discountType") || "rupees");
    const finalDiscount = rawDiscount ? (discountType === "percentage" ? `${rawDiscount}%` : rawDiscount) : "";

    const data = {
      id: order?.id,
      orderId: String(formData.get("orderId") || ""),
      date: String(formData.get("date") || ""),
      venue: String(formData.get("venue") || ""),
      numberOfPersons: Number(formData.get("numberOfPersons")),
      perPlateAmount,
      vediPlates,
      vediPerPlateAmount,
      mealType,
      discount: finalDiscount,
      customerName: String(formData.get("customerName") || "").trim(),
      customerPhone: String(formData.get("customerPhone") || "").trim(),
      customer2Name: String(formData.get("customer2Name") || "").trim(),
      customer2Phone: String(formData.get("customer2Phone") || "").trim(),
      rawMaterials: itemsToSubmit,
      hiTeaNotes,
      materialOrder: orderedMaterialIds,
      dishIds: orderedMenuCatalog
        .flatMap((category) => category.dishes)
        .map((dish) => dish.id)
        .filter((dishId) => selectedDishIds.includes(dishId)),
    };

    savingRef.current = true;
    startTransition(async () => {
      try {
        const result = isEditing
          ? await updateOrder(data)
          : await createOrder(data);

        if (result.error) {
          setError(result.error);
          switchTab("details");
          return;
        }

        if ("whatsappError" in result && result.whatsappError) {
          toast.error(`Order saved. Customer WhatsApp failed: ${result.whatsappError}`, { duration: Infinity, closeButton: true });
        }
        if ("whatsappWarning" in result && result.whatsappWarning) {
          toast.warning(`Order saved. ${result.whatsappWarning}`, { duration: Infinity, closeButton: true });
        }
        if ("whatsappQueued" in result && result.whatsappQueued) toast.info("Order saved. WhatsApp messages are queued; check each recipient's status from the order's WhatsApp button.");

        toast.success(isEditing ? "Order updated" : "Order created");
        dirtyRef.current = false;
        router.push(returnTo);
        router.refresh();
      } catch {
        setError("The order could not be saved. Check your connection and try again. If this continues, check the server log.");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } finally {
        savingRef.current = false;
      }
    });
  }

  function updateMaterial(
    rawMaterialId: number,
    updates: Partial<OrderMaterialDraft>,
  ) {
    dirtyRef.current = true;
    setSelectedMaterials((prev) => {
      const next = prev.map((item) =>
        item.rawMaterialId === rawMaterialId ? { ...item, ...updates } : item,
      );
      return next;
    });
  }

  const fullScreenMode = activeTab !== "details";

  return (
    <form
      onSubmit={handleSubmit}
      onChangeCapture={event => { const field = event.target; if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) && field.name) dirtyRef.current = true; }}
      noValidate
      className={
        fullScreenMode
          ? "fixed inset-0 z-40 flex flex-col gap-2 overflow-hidden bg-background px-4 pt-2.5 pb-19 sm:px-6"
          : "flex flex-col gap-5 pb-28"
      }
    >
      <nav aria-label="Order sections" className="shrink-0 rounded-xl border border-border bg-background p-1.5">
        <div className="grid grid-cols-3 gap-1">
          {([
            { id: "details" as const, label: "Details", icon: UserRound },
            { id: "materials" as const, label: "Kitchen items", icon: Package },
            { id: "dishes" as const, label: "Dishes", icon: UtensilsCrossed },
          ]).map((section) => {
            const Icon = section.icon;
            const selected = activeTab === section.id;
            return (
              <button
                key={section.id}
                type="button"
                aria-current={selected ? "step" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  requestTabSwitch(section.id);
                }}
                className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? "bg-primary text-primary-foreground" : "text-muted hover:bg-surface hover:text-foreground"}`}
              >
                <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                <span className="truncate">{section.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {error ? (
        <div
          role="alert"
          className="shrink-0 rounded-lg border border-error/20 bg-error-soft p-4 text-sm text-error"
        >
          {error}
        </div>
      ) : null}

      <div
        hidden={activeTab !== "details"}
        className={activeTab === "details" ? "block" : "hidden"}
      >
        <div className="rounded-xl border border-border bg-background p-5 sm:p-6">
          <h2 className="mb-5 text-lg font-semibold text-foreground">
            Order details
          </h2>

          {isEditing ? <input type="hidden" name="id" value={order.id} /> : null}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6">
            <div className="min-w-0">
              <label
                htmlFor="order-id"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Order ID
              </label>
              <input
                id="order-id"
                name="orderId"
                type="text"
                maxLength={32}
                defaultValue={order?.orderId ?? suggestedOrderId}
                autoComplete="off"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. ORD-001"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="order-date"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Event date
              </label>
              <input
                id="order-date"
                name="date"
                type="date"
                required
                defaultValue={order?.date ?? eventDateString(new Date())}
                className="w-full min-w-0 max-w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="customer-name"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Customer 1 Name
              </label>
              <input
                id="customer-name"
                name="customerName"
                type="text"
                required
                maxLength={200}
                defaultValue={order?.customerName ?? ""}
                autoComplete="name"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. John Doe"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="customer-phone"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Customer 1 Phone (Optional)
              </label>
              <input
                id="customer-phone"
                name="customerPhone"
                type="tel"
                maxLength={20}
                defaultValue={order?.customerPhone ?? ""}
                autoComplete="tel"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. 9876543210"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="customer2-name"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Customer 2 Name (Optional)
              </label>
              <input
                id="customer2-name"
                name="customer2Name"
                type="text"
                maxLength={200}
                defaultValue={order?.customer2Name ?? ""}
                autoComplete="name"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. Jane Doe"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="customer2-phone"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Customer 2 Phone (Optional)
              </label>
              <input
                id="customer2-phone"
                name="customer2Phone"
                type="tel"
                maxLength={20}
                defaultValue={order?.customer2Phone ?? ""}
                autoComplete="tel"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. 9876543210"
              />
            </div>

            <div className="min-w-0 sm:col-span-2">
              <label
                htmlFor="order-venue"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Venue
              </label>
              <input
                id="order-venue"
                name="venue"
                type="text"
                maxLength={200}
                defaultValue={order?.venue ?? ""}
                autoComplete="off"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. Grand Ballroom"
              />
            </div>

            <div className="min-w-0">
              <label
                htmlFor="order-persons"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                {extraPlates > 0 ? "Original plates" : "Number of plates"}
              </label>
              <PersonsStepper
                id="order-persons"
                name="numberOfPersons"
                defaultValue={order?.numberOfPersons ?? 1}
                min={1}
                max={100000}
                label="number of plates"
                onValueChange={value => { dirtyRef.current = true; setPlateCount(value); }}
              />
            </div>

            <div className="min-w-0">
              <div>
                <label
                  htmlFor="order-per-plate-amount"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Per-plate amount
                </label>
                <input
                  id="order-per-plate-amount"
                  type="text"
                  inputMode="numeric"
                  required
                  value={perPlateAmountDisplay}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    const raw = e.target.value.replace(/\D/g, "");
                    setPerPlateAmountDisplay(raw ? Number(raw).toLocaleString("en-IN") : "");
                  }}
                  className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                  placeholder="e.g. 800"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label htmlFor="order-vedi-plates" className="mb-1.5 block text-sm font-medium text-foreground">
                VEDI No. of plates (Optional)
              </label>
              <input
                id="order-vedi-plates"
                name="vediPlates"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000}
                step={1}
                value={vediPlatesDisplay}
                onChange={event => { dirtyRef.current = true; setVediPlatesDisplay(event.target.value); }}
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. 50"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="order-vedi-per-plate" className="mb-1.5 block text-sm font-medium text-foreground">
                VEDI per plate (₹)
              </label>
              <input
                id="order-vedi-per-plate"
                name="vediPerPlateAmount"
                type="text"
                inputMode="numeric"
                required={vediPlates > 0}
                value={vediRateDisplay}
                onChange={event => {
                  dirtyRef.current = true;
                  const raw = event.target.value.replace(/\D/g, "");
                  setVediRateDisplay(raw ? Number(raw).toLocaleString("en-IN") : "");
                }}
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
                placeholder="e.g. 200"
              />
            </div>

            <div className="grid min-w-0 gap-3 sm:col-span-2 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-background px-4 py-3">
                <p className="text-xs font-medium text-muted">Plates Total</p>
                <output
                  htmlFor="order-persons order-per-plate-amount"
                  aria-live="polite"
                  className="mt-1 block text-2xl font-semibold tabular-nums text-foreground"
                >
                  {platesSubtotal === null ? "—" : `₹${platesSubtotal.toLocaleString("en-IN")}`}
                </output>
                <p className="mt-1 text-xs text-muted">
                  {totalPlateCount.toLocaleString("en-IN")} plates
                  {extraPlates > 0 ? ` (${plateCount.toLocaleString("en-IN")} original + ${extraPlates.toLocaleString("en-IN")} extra)` : ""}
                  {" × "}{perPlateAmount > 0 ? `₹${perPlateAmount.toLocaleString("en-IN")}` : "rate required"}
                </p>
              </div>

              <div className="rounded-xl border border-border bg-background px-4 py-3">
                <p className="text-xs font-medium text-muted">VEDI Total</p>
                <output htmlFor="order-vedi-plates order-vedi-per-plate" aria-live="polite" className="mt-1 block text-2xl font-semibold tabular-nums text-foreground">
                  {vediTotal === null ? "—" : `₹${vediTotal.toLocaleString("en-IN")}`}
                </output>
                <p className="mt-1 text-xs text-muted">
                  {vediPlates.toLocaleString("en-IN")} VEDI plates × {vediPerPlateAmount > 0 ? `₹${vediPerPlateAmount.toLocaleString("en-IN")}` : vediPlates > 0 ? "rate required" : "₹0"}
                </p>
              </div>

              <div className="rounded-xl border border-primary/30 bg-primary-soft/50 px-4 py-3">
                <p className="text-xs font-medium text-muted">Total Amount</p>
                <output
                  htmlFor="order-persons order-per-plate-amount order-vedi-plates order-vedi-per-plate"
                  aria-live="polite"
                  className="mt-1 block text-2xl font-bold tabular-nums text-foreground"
                >
                  {calculatedTotal === null ? "—" : `₹${calculatedTotal.toLocaleString("en-IN")}`}
                </output>
                <p className="mt-1 text-xs text-muted">Plates Total + VEDI Total</p>
              </div>
            </div>

            <div className="min-w-0 sm:max-w-md">
              <div>
                <label
                  htmlFor="order-discount"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Discount (Optional)
                </label>
                <div className="flex w-full items-center rounded-lg border border-border bg-background focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/30 overflow-hidden transition-colors">
                  <input
                    id="order-discount"
                    name="discount"
                    type="text"
                    inputMode="numeric"
                    defaultValue={order?.discount ? (order.discount.includes("%") ? order.discount.replace(/\D/g, "") : Number(order.discount.replace(/\D/g, "")).toLocaleString("en-IN")) : ""}
                    onChange={(e) => {
                      const typeSelect = e.target.closest('.flex')?.querySelector('select[name="discountType"]') as HTMLSelectElement;
                      if (typeSelect?.value === "rupees") {
                        const raw = e.target.value.replace(/\D/g, "");
                        e.target.value = raw ? Number(raw).toLocaleString("en-IN") : "";
                      }
                    }}
                    className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-base text-foreground outline-none placeholder:text-muted"
                    placeholder="Amount"
                  />
                  <div className="w-px h-6 bg-border shrink-0" />
                  <select 
                    name="discountType" 
                    defaultValue={order?.discount?.trim().endsWith("%") ? "percentage" : "rupees"}
                    className="h-full bg-transparent pl-3 pr-2 py-2.5 text-base font-medium text-foreground outline-none border-none focus:ring-0 cursor-pointer"
                  >
                    <option value="rupees">₹ (Rupees)</option>
                    <option value="percentage">% (Percent)</option>
                  </select>
                </div>
              </div>
            </div>

            <fieldset className="min-w-0 sm:col-span-2">
              <legend className="mb-2.5 block text-sm font-medium text-foreground">
                Meal type
              </legend>
              <div
                role="radiogroup"
                aria-label="Meal type"
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              >
                {mealOptions.map((option) => {
                  const selected = mealType === option.value;
                  const Icon = option.icon;

                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => { dirtyRef.current = true; setMealType(option.value); }}
                      className={`inline-flex min-h-14 touch-manipulation flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-16 ${
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-foreground hover:border-primary/40 hover:bg-primary-soft"
                      }`}
                    >
                      <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>
      </div>

      <div
        hidden={activeTab !== "materials"}
        className={
          activeTab === "materials"
            ? "flex min-h-0 flex-1 flex-col"
            : "hidden"
        }
      >
        <OrderMaterialsPanel
          materials={rawMaterials}
          sortedMaterials={sortedMaterials}
          selectedMaterials={selectedMaterials}
          onUpdate={updateMaterial}
          onReorder={reorderSelectedMaterials}
          isSavingOrder={isSavingMaterialOrder}
        />
      </div>

      <div
        hidden={activeTab !== "dishes"}
        className={activeTab === "dishes" ? "flex min-h-0 flex-1 flex-col" : "hidden"}
      >
        <OrderDishesPanel
          catalog={orderedMenuCatalog}
          hiTeaNotes={hiTeaNotes}
          onHiTeaNotesChange={notes => { dirtyRef.current = true; setHiTeaNotes(notes); }}
          selectedDishIds={selectedDishIds}
          onDishChange={ids => { dirtyRef.current = true; setSelectedDishIds(ids); }}
        />
      </div>

      {/* Leave room on the left for the global Back FAB so Cancel never overlaps it. */}
      <div
        className={`fixed inset-x-0 bottom-0 z-50 border-t border-border/80 bg-background/95 px-4 py-3 backdrop-blur-sm pl-[calc(4.5rem+env(safe-area-inset-left))] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:rounded-2xl sm:border sm:px-3 sm:py-3 sm:pl-3 sm:shadow-lg ${
          footerLocked ? "pointer-events-none" : ""
        }`}
      >
        <div
          key={activeTab}
          className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-2 sm:mx-0"
        >
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              handleCancel();
            }}
            className="inline-flex min-h-11 touch-manipulation items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Cancel
          </button>

          {activeTab === "details" ? (
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                requestTabSwitch("materials");
              }}
              className="inline-flex min-h-11 flex-1 touch-manipulation items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
            >
              Continue to materials (optional)
              <Package className="size-4" strokeWidth={1.75} aria-hidden />
            </button>
          ) : activeTab === "materials" ? (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  requestTabSwitch("details");
                }}
                className="inline-flex min-h-11 touch-manipulation items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Back to details
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  requestTabSwitch("dishes");
                }}
                className="inline-flex min-h-11 flex-1 touch-manipulation items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:flex-none"
              >
                Continue to dishes (optional)
                <UtensilsCrossed className="ml-2 size-4" strokeWidth={1.75} aria-hidden />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  requestTabSwitch("materials");
                }}
                className="inline-flex min-h-11 touch-manipulation items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Back to kitchen items
              </button>
              <button
                type="submit"
                disabled={isPending || footerLocked}
                className="inline-flex min-h-11 flex-1 touch-manipulation items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:flex-none"
              >
                {isPending ? "Saving…" : isEditing ? "Save changes" : "Create order"}
              </button>
            </>
          )}
        </div>
      </div>
    </form>
  );
}
