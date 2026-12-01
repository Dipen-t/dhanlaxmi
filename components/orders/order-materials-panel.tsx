"use client";

import { Check, GripVertical, Minus, Plus, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arraySwap,
  rectSwappingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { MaterialWithVendor } from "@/app/raw-materials/actions";
import { QtyStepper } from "@/components/orders/qty-stepper";
import { EventTimePicker } from "@/components/orders/event-time-picker";
import { formatEventTime } from "@/lib/orders/event-time";
import { allocationTotal, type VendorAllocation } from "@/lib/orders/vendor-allocations";

export type OrderMaterialDraft = {
  vendorAllocations?: VendorAllocation[] | null;
  rawMaterialId: number;
  unitQty: string;
  unitName: string;
  notes?: string;
  description?: string;
  timing?: string;
  vendorId: number | null;
};

const PREDEFINED_UNITS = [
  "kg",
  "liters",
  "units",
  "pieces",
  "boxes",
  "bottles",
  "plate",
  "persons",
] as const;

type OrderMaterialsPanelProps = {
  materials: MaterialWithVendor[];
  sortedMaterials: MaterialWithVendor[];
  selectedMaterials: OrderMaterialDraft[];
  onUpdate: (
    rawMaterialId: number,
    updates: Partial<OrderMaterialDraft>,
  ) => void;
  onReorder: (selectedIds: number[]) => void;
  isSavingOrder: boolean;
};

function SortableMaterialCard({
  id,
  name,
  detail,
  notes,
  description,
  timing,
  active,
  complete,
  partial,
  dragDisabled,
  onEdit,
}: {
  id: number;
  name: string;
  detail?: string;
  notes?: string;
  description?: string;
  timing?: string;
  active: boolean;
  complete: boolean;
  partial: boolean;
  dragDisabled: boolean;
  onEdit: () => void;
}) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled: dragDisabled });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex min-h-16 items-stretch rounded-xl border transition-colors ${
        isDragging
          ? "z-30 border-primary bg-background shadow-lg"
          : active
            ? "border-primary bg-primary text-primary-foreground"
            : complete
              ? "border-primary/40 bg-primary-soft/50 text-foreground"
              : partial
                ? "border-border bg-surface text-foreground"
                : "border-border bg-background text-foreground hover:border-primary/35 hover:bg-primary-soft/30"
      }`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={dragDisabled}
        className={`inline-flex w-10 shrink-0 touch-none items-center justify-center rounded-l-xl border-r focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
          active ? "border-primary-foreground/25 text-primary-foreground/80" : "border-border text-muted hover:bg-surface hover:text-foreground"
        } ${dragDisabled ? "cursor-default opacity-35" : "cursor-grab active:cursor-grabbing"}`}
        aria-label={`Drag ${name} to reorder`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-5" aria-hidden />
      </button>
      <button
        type="button"
        id={`order-material-${id}`}
        onClick={onEdit}
        aria-pressed={active}
        className="flex min-w-0 flex-1 touch-manipulation flex-col items-start justify-center px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className={`w-full truncate text-base font-semibold tracking-[-0.01em] ${active ? "text-primary-foreground" : "text-foreground"}`} title={name}>
          {name}
        </span>
        {detail ? (
          <span className={`mt-0.5 w-full truncate text-sm font-semibold tabular-nums ${active ? "text-primary-foreground/90" : complete ? "text-primary" : "text-muted"}`}>
            {detail}
          </span>
        ) : null}
        {description ? (
          <span className={`mt-0.5 w-full truncate text-xs ${active ? "text-primary-foreground/70" : "text-muted"}`}>
            {description}
          </span>
        ) : null}
        {notes ? (
          <span className={`mt-0.5 w-full truncate text-xs ${active ? "text-primary-foreground/70" : "text-muted"}`}>
            Hi-tea: {notes}
          </span>
        ) : null}
        {timing ? (
          <span className={`mt-0.5 w-full truncate text-xs ${active ? "text-primary-foreground/90" : "text-muted"}`} title={timing}>
            Timing: {formatEventTime(timing)}
          </span>
        ) : null}
      </button>
    </div>
  );
}

function isComplete(item: OrderMaterialDraft) {
  return (
    item.unitQty.trim() !== "" &&
    item.unitQty !== "0" &&
    item.unitName.trim() !== ""
  );
}

function hasQty(item: OrderMaterialDraft) {
  return item.unitQty.trim() !== "" && item.unitQty !== "0";
}

export function OrderMaterialsPanel({
  materials,
  sortedMaterials,
  selectedMaterials,
  onUpdate,
  onReorder,
  isSavingOrder,
}: OrderMaterialsPanelProps) {
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const selectedById = useMemo(() => {
    const map = new Map<number, OrderMaterialDraft>();
    for (const item of selectedMaterials) {
      map.set(item.rawMaterialId, item);
    }
    return map;
  }, [selectedMaterials]);

  const visibleMaterials = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return sortedMaterials.filter((material) => {
      const item = selectedById.get(material.id);
      if (!item) return false;
      if (!normalized) return true;

      const vendorNames = material.rawMaterialVendors
        .map((row) => row.vendor.name)
        .join(" ");
      return `${material.name} ${vendorNames}`.toLowerCase().includes(normalized);
    });
  }, [sortedMaterials, selectedById, query]);

  const editingMaterial = useMemo(
    () =>
      editingId === null
        ? null
        : (materials.find((material) => material.id === editingId) ?? null),
    [editingId, materials],
  );

  const editingItem =
    editingId === null ? null : (selectedById.get(editingId) ?? null);

  const editingVendors = [...(editingMaterial?.rawMaterialVendors.map(row => row.vendor) ?? [])];
  for (const allocation of editingItem?.vendorAllocations ?? []) {
    if (!editingVendors.some(vendor => vendor.id === allocation.vendorId)) editingVendors.push({ id: allocation.vendorId, name: allocation.vendorName || `Vendor ${allocation.vendorId} (unavailable)` });
  }

  function updateVendorQuantity(vendorId: number, unitQty: string) {
    if (!editingItem || editingId === null) return;
    const allocations = (editingItem.vendorAllocations ?? []).filter(item => item.vendorId !== vendorId);
    if (unitQty !== "" && Number(unitQty) > 0) allocations.push({ vendorId, unitQty });
    onUpdate(editingId, { vendorAllocations: allocations, unitQty: allocations.length ? allocationTotal(allocations) : "", vendorId: allocations[0]?.vendorId ?? null });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const materialIds = sortedMaterials.map((material) => material.id);
    const oldIndex = materialIds.indexOf(Number(active.id));
    const newIndex = materialIds.indexOf(Number(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    onReorder(arraySwap(materialIds, oldIndex, newIndex));
  }

  function openEditor(materialId: number) {
    if (!validateTiming()) return;
    setEditingId(materialId);
  }

  function validateTiming() {
    const invalidQuantity = editorRef.current?.querySelector<HTMLInputElement>("input[data-vendor-quantity]:invalid");
    if (invalidQuantity) { invalidQuantity.reportValidity(); return false; }
    const invalid = editorRef.current?.querySelector<HTMLSelectElement>("select:invalid");
    const details = invalid?.closest("details");
    if (details) details.open = true;
    return invalid ? invalid.reportValidity() : true;
  }

  function closeEditor() {
    if (!validateTiming()) return;
    setEditingId(null);
  }

  function clearEditingMaterial() {
    if (editingId === null) return;
    onUpdate(editingId, { unitQty: "", unitName: "", timing: "", notes: "", description: "", vendorAllocations: [] });
    setEditingId(null);
  }

  if (materials.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-border bg-background px-6 py-10">
        <p className="text-center text-base text-muted">
          No raw materials available. Please add some first.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="shrink-0 rounded-xl border border-border bg-background p-2.5 sm:p-3">
        <label className="relative block">
          <span className="sr-only">Search materials</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
            strokeWidth={1.75}
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search materials or vendors"
            className="min-h-12 w-full rounded-lg border border-border bg-background py-2.5 pr-11 pl-11 text-base text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-ring/30"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 touch-manipulation items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
          ) : null}
        </label>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-border bg-background">
        {visibleMaterials.length === 0 ? (
          <div className="flex h-full items-center justify-center px-6 py-10">
            <p className="text-center text-base text-muted">
              No materials match “{query.trim()}”.
            </p>
          </div>
        ) : (
          <div className="h-full overflow-y-auto overscroll-contain p-2 sm:p-2.5">
            <p className="mb-2 px-1 text-xs text-muted">
              {isSavingOrder ? "Saving arrangement…" : query ? "Clear search to rearrange materials." : "Drag a card by its handle onto another card to swap their positions."}
            </p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={visibleMaterials.map((material) => material.id)} strategy={rectSwappingStrategy}>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-1.5">
              {visibleMaterials.map((material) => {
                const item = selectedById.get(material.id);
                if (!item) return null;

                const complete = isComplete(item);
                const partial = hasQty(item) && !complete;
                const active = editingId === material.id;
                const vendorName = item.vendorAllocations && item.vendorAllocations.length > 1 ? `${item.vendorAllocations.length} vendors` : item.vendorId
                  ? material.rawMaterialVendors.find(v => v.vendor.id === item.vendorId)?.vendor.name
                  : null;

                return (
                  <SortableMaterialCard
                    key={material.id}
                    id={material.id}
                    name={material.name}
                    detail={complete ? `${item.unitQty} ${item.unitName}${vendorName ? ` ${vendorName}` : ""}` : partial ? `${item.unitQty} · need unit` : undefined}
                    notes={item.notes}
                    description={item.description}
                    timing={item.timing}
                    active={active}
                    complete={complete}
                    partial={partial}
                    dragDisabled={Boolean(query) || isSavingOrder}
                    onEdit={() => openEditor(material.id)}
                  />
                );
              })}
                </div>
              </SortableContext>
            </DndContext>
          </div>
        )}

        {editingMaterial && editingItem ? (
          <div
            ref={editorRef}
            data-material-editor
            role="dialog"
            aria-modal="true"
            aria-label={`Edit ${editingMaterial.name}`}
            className="absolute inset-2 z-20 mx-auto flex max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-lg sm:inset-3"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h3 className="break-words text-lg font-semibold text-foreground">{editingMaterial.name}</h3>
                <p className="mt-1 text-sm text-muted">{editingVendors.length ? "Enter a quantity beside each vendor you need." : "Enter the quantity you need."}</p>
              </div>
              <button type="button" onClick={closeEditor} aria-label="Done editing item" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-5" aria-hidden /></button>
            </div>

            <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-border bg-surface/40 px-4 py-3 sm:px-5">
              <label className="min-w-0 flex-1 space-y-1 sm:max-w-56">
                <span className="block text-sm font-medium text-foreground">Unit</span>
                <select aria-label="Quantity unit" value={editingItem.unitName} required={hasQty(editingItem)} onChange={event => onUpdate(editingMaterial.id, { unitName: event.target.value })} className="min-h-12 w-full rounded-lg border border-border bg-background px-3 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/30">
                  <option value="">Select unit</option>
                  {editingItem.unitName && !PREDEFINED_UNITS.some(unit => unit === editingItem.unitName) ? <option value={editingItem.unitName}>{editingItem.unitName}</option> : null}
                  {PREDEFINED_UNITS.map(unit => <option key={unit} value={unit}>{unit === "persons" ? "Persons" : unit.charAt(0).toUpperCase() + unit.slice(1)}</option>)}
                </select>
              </label>
              {editingVendors.length > 0 ? <div className="pb-1 text-right" role="status" aria-live="polite">
                <p className="text-sm text-muted">Total from vendors</p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">{editingItem.unitQty || "0"} {editingItem.unitName}</p>
                <p className="text-xs text-muted">{editingItem.vendorAllocations?.length || 0} vendor{editingItem.vendorAllocations?.length === 1 ? "" : "s"} selected</p>
              </div> : null}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5">
              {editingVendors.length ? <fieldset>
                <legend className="sr-only">Vendor quantities</legend>
                <div className="divide-y divide-border">
                  {editingVendors.map(vendor => {
                    const quantity = editingItem.vendorAllocations?.find(item => item.vendorId === vendor.id)?.unitQty ?? "";
                    const selected = Number(quantity) > 0;
                    const step = (change: number) => updateVendorQuantity(vendor.id, String(Math.max(0, Math.min(1000000000, Math.round((Number(quantity || 0) + change) * 1000) / 1000))));
                    return <div key={vendor.id} className={"grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 " + (selected ? "bg-primary-soft/30" : "")}>
                      <label htmlFor={"vendor-quantity-" + vendor.id} className="min-w-0 cursor-pointer py-1 pr-1">
                        <span className="flex items-start gap-1.5 break-words text-sm font-semibold text-foreground">{selected ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> : null}{vendor.name}</span>
                        <span className="mt-1 block text-xs text-muted">{selected ? (quantity + " " + (editingItem.unitName || "selected")) : "Not selected"}</span>
                      </label>
                      <div className="flex items-center gap-1" role="group" aria-label={"Quantity from " + vendor.name}>
                        <button type="button" onClick={() => step(-1)} disabled={!selected} aria-label={"Decrease quantity from " + vendor.name} className="inline-flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-border bg-background hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35"><Minus className="size-4" aria-hidden /></button>
                        <input id={"vendor-quantity-" + vendor.id} data-vendor-quantity type="number" min="0" max="1000000000" step="0.001" inputMode="decimal" aria-label={"Quantity from " + vendor.name} placeholder="0" value={quantity} onChange={event => updateVendorQuantity(vendor.id, event.target.value)} onFocus={event => event.target.select()} className="min-h-12 w-20 rounded-lg border border-border bg-background px-1 text-center text-lg font-semibold tabular-nums text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/30" />
                        <button type="button" onClick={() => step(1)} aria-label={"Increase quantity from " + vendor.name} className="inline-flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-border bg-background hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-4" aria-hidden /></button>
                      </div>
                    </div>;
                  })}
                </div>
              </fieldset> : <div className="py-4">
                <p className="mb-3 text-sm text-muted">No vendors linked. You can still add the item.</p>
                <label htmlFor={"edit-qty-" + editingMaterial.id} className="mb-2 block text-sm font-medium">Quantity</label>
                <QtyStepper key={editingMaterial.id} id={"edit-qty-" + editingMaterial.id} value={editingItem.unitQty} aria-label={"Quantity for " + editingMaterial.name} onChange={unitQty => onUpdate(editingMaterial.id, { unitQty })} />
              </div>}

              <details key={editingMaterial.id} className="border-t border-border pt-2">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-foreground">Delivery timing & notes <span className="font-normal text-muted">{editingItem.timing || editingItem.description || editingItem.notes ? "(added)" : "(optional)"}</span></summary>
              <div className="min-w-0 mt-3">
                <EventTimePicker
                  key={editingMaterial.id}
                  defaultValue={editingItem.timing}
                  label="Delivery timing (optional)"
                  required={false}
                  onChange={(timing) => onUpdate(editingMaterial.id, { timing })}
                />
              </div>
              <div className="min-w-0 mt-3">
                <label
                  htmlFor={`edit-description-${editingMaterial.id}`}
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Description <span className="font-normal text-muted">(optional)</span>
                </label>
                <textarea
                  id={`edit-description-${editingMaterial.id}`}
                  rows={2}
                  value={editingItem.description ?? ""}
                  onChange={(e) => onUpdate(editingMaterial.id, { description: e.target.value })}
                  placeholder="e.g. cut thin, serve hot, deliver early…"
                  className="w-full min-h-16 rounded-xl border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
                />
              </div>
              <div className="min-w-0 mt-3">
                <label
                  htmlFor={`edit-notes-${editingMaterial.id}`}
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Hi-tea <span className="font-normal text-muted">(optional)</span>
                </label>
                <input
                  id={`edit-notes-${editingMaterial.id}`}
                  type="text"
                  value={editingItem.notes ?? ""}
                  onChange={(e) => onUpdate(editingMaterial.id, { notes: e.target.value })}
                  placeholder="e.g. 50 samosas, milk for masala tea…"
                  className="w-full min-h-12 rounded-xl border border-border bg-background px-3 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
                />
              </div>

              </details>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-background px-4 py-3 sm:px-5">
              <button type="button" onClick={clearEditingMaterial} disabled={!hasQty(editingItem) && !editingItem.unitName && !editingItem.description && !editingItem.notes && !editingItem.timing} className="inline-flex min-h-12 items-center rounded-lg px-2 text-sm font-medium text-error hover:bg-error-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35">Remove item</button>
              <button type="button" onClick={closeEditor} className="inline-flex min-h-12 touch-manipulation items-center gap-2 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Check className="size-5" aria-hidden />Done</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
