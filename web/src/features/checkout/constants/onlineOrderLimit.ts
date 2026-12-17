export const ONLINE_ORDER_LIMIT_INR = 500_000;
export const ONLINE_ORDER_LIMIT_MESSAGE =
  "Online checkout is available for orders up to ₹5,00,000. Please enquire or book a showroom appointment.";

export function isAboveOnlineOrderLimit(total: number): boolean {
  return Number.isFinite(total) && total > ONLINE_ORDER_LIMIT_INR;
}
