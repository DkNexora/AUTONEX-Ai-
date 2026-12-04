import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, MessageCircle, Search, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { formatInr, formatUsd, getOrderDualPrices } from '../../lib/currency.ts';
import {
  deleteOrderFromFirestore,
  downloadOrdersCsv,
  fetchAdminOrdersFromFirestore,
  updateOrderInFirestore,
} from '../../lib/firebase-store.ts';
import type { Order } from '../../types.ts';

const STATUS_OPTIONS = ['Pending', 'Confirmed', 'In Progress', 'Completed', 'Cancelled'];

export function AdminOrdersTab({ onStatsChange }: { onStatsChange?: () => void }) {
  const { notify, settings } = useApp();
  const [orders, setOrders] = useState<Array<Order & { firestoreId?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState<(Order & { firestoreId?: string }) | null>(null);
  const [editStatus, setEditStatus] = useState('Pending');
  const [editPaidAmount, setEditPaidAmount] = useState(0);
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminOrdersFromFirestore();
      setOrders(data);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.fullName.toLowerCase().includes(q) ||
        (o.email || '').toLowerCase().includes(q) ||
        (o.mobileNumber || '').toLowerCase().includes(q) ||
        o.productTitle.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const openOrderDetail = (o: Order & { firestoreId?: string }) => {
    setSelectedOrder(o);
    setEditStatus(o.status);
    setEditPaidAmount(o.paidAmount);
    setEditNotes(o.adminNotes || '');
  };

  const handleUpdateOrder = async (overrideStatus?: string) => {
    if (!selectedOrder || saving) return;
    setSaving(true);
    const nextStatus = overrideStatus || editStatus;
    try {
      const updated = await updateOrderInFirestore(
        selectedOrder.firestoreId || selectedOrder.orderNumber.toLowerCase(),
        {
          status: nextStatus,
          paidAmount: Number(editPaidAmount) || 0,
          adminNotes: editNotes,
        }
      );
      setSelectedOrder(updated);
      setEditStatus(updated.status);
      notify(`Order ${updated.orderNumber} updated to ${updated.status}.`, 'success');
      await loadOrders();
      if (onStatsChange) onStatsChange();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrder = async (o: Order & { firestoreId?: string }) => {
    try {
      await deleteOrderFromFirestore(o.firestoreId || o.orderNumber.toLowerCase());
      setConfirmDeleteId(null);
      if (selectedOrder?.id === o.id) setSelectedOrder(null);
      notify('Order deleted.', 'info');
      await loadOrders();
      if (onStatsChange) onStatsChange();
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete order.', 'error');
    }
  };

  const handleExportCsv = () => {
    downloadOrdersCsv(filteredOrders);
  };

  const customerWhatsAppUrl = (o: Order) => {
    const digits = o.whatsappNumber.replace(/\D/g, '');
    const normalized = digits.length === 10 ? `91${digits}` : digits;
    const msg = `Hello ${o.fullName}, regarding your AUTONEX AI Order ${o.orderNumber} (${o.productTitle}) — current status: ${o.status}.`;
    return `https://wa.me/${normalized}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Order Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Search orders, record confirmed payments, update statuses, or export to CSV.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-500"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Orders CSV</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Order ID, customer name, email, mobile, or product..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="all">All Statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading orders...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No orders match your filter criteria.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#F4F7FF] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order ID</th>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Product</th>
                    <th className="px-4 py-3 text-right font-semibold">Price</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredOrders.map((o) => {
                    const dual = getOrderDualPrices(o, settings.usdToInrRate);
                    return (
                      <tr
                        key={o.id}
                        onClick={() => openOrderDetail(o)}
                        className={`cursor-pointer transition-colors hover:bg-blue-50/40 dark:hover:bg-slate-800/50 ${
                          selectedOrder?.id === o.id ? 'bg-blue-50/60 dark:bg-slate-800/70' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                            {o.orderNumber}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(o.createdAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172554] dark:text-slate-100">
                            {o.fullName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {o.mobileNumber}
                          </div>
                        </td>
                        <td className="max-w-[180px] px-4 py-3 text-slate-700 dark:text-slate-300">
                          <div className="truncate font-medium">{o.productTitle}</div>
                          {o.productId && (
                            <div className="font-mono text-[10px] text-slate-400">
                              ID #{o.productId}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#172554] dark:text-slate-100">
                          <div>{formatUsd(dual.usd)}</div>
                          <div className="text-[11px] text-[#2563EB] dark:text-blue-400">
                            {formatInr(dual.inr)}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">
                          {o.status}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          {selectedOrder ? (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <div className="font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400">
                    {selectedOrder.orderNumber}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {new Date(selectedOrder.createdAt).toLocaleString('en-IN')}
                  </div>
                </div>
                {confirmDeleteId === selectedOrder.id ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteOrder(selectedOrder)}
                    className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Confirm Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedOrder.id)}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">
                    Customer Name:
                  </span>{' '}
                  {selectedOrder.fullName}
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">
                    Mobile Number:
                  </span>{' '}
                  <span className="font-mono">{selectedOrder.mobileNumber}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">
                    WhatsApp Number:
                  </span>{' '}
                  <span className="font-mono">{selectedOrder.whatsappNumber}</span>
                </div>
                {selectedOrder.email && (
                  <div>
                    <span className="font-semibold text-[#172554] dark:text-slate-100">
                      Email Address:
                    </span>{' '}
                    {selectedOrder.email}
                  </div>
                )}
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">Product:</span>{' '}
                  {selectedOrder.productTitle}{' '}
                  {selectedOrder.productId && (
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      (#{selectedOrder.productId})
                    </span>
                  )}
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">
                    Order Price:
                  </span>{' '}
                  {(() => {
                    const dual = getOrderDualPrices(selectedOrder, settings.usdToInrRate);
                    return (
                      <span className="font-mono font-semibold text-[#172554] dark:text-slate-100">
                        {formatUsd(dual.usd)} / {formatInr(dual.inr)}
                      </span>
                    );
                  })()}
                </div>
                {(selectedOrder.fullAddress || selectedOrder.city || selectedOrder.state) && (
                  <div>
                    <span className="font-semibold text-[#172554] dark:text-slate-100">
                      Address:
                    </span>{' '}
                    {[
                      selectedOrder.fullAddress,
                      selectedOrder.city,
                      selectedOrder.state,
                      selectedOrder.pinCode,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
                {selectedOrder.additionalRequirements && (
                  <div>
                    <span className="font-semibold text-[#172554] dark:text-slate-100">
                      Requirements:
                    </span>{' '}
                    {selectedOrder.additionalRequirements}
                  </div>
                )}
              </div>

              <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Order Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Recorded Payment Amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editPaidAmount}
                    onChange={(e) => setEditPaidAmount(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Dashboard Total Revenue sums only recorded payments from non-cancelled orders.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Internal Admin Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Payment reference, delivery notes..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleUpdateOrder('Confirmed')}
                    disabled={saving || selectedOrder.status === 'Confirmed'}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300"
                  >
                    Confirm Order
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateOrder('Cancelled')}
                    disabled={saving || selectedOrder.status === 'Cancelled'}
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                  >
                    Cancel Order
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleUpdateOrder()}
                    disabled={saving}
                    className="btn-gradient flex-1 rounded-lg px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Order Update'}
                  </button>
                  <a
                    href={customerWhatsAppUrl(selectedOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>WhatsApp Customer</span>
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Select an order row to inspect full customer address, update status, record payment,
              or message on WhatsApp.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
