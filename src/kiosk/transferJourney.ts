// UI navigation only; never authorizes real KYC, payment or transfer execution.
export const liveTransferScreens = new Set(['mt_start', 'mt_consent', 'mt_privacy', 'mt_id_method',
  'mt_pass_signup', 'mt_pass_signin', 'mt_id_front', 'mt_auth_expired', 'mt_auth_unverified', 'mt_support', 'mt_safe_exit', 'mt_end']);
export const previewOutcomes: Record<string, readonly (readonly [string, string])[]> = {
  mt_pass_wait: [['Identity confirmed', 'mt_share_id'], ['Request expired', 'mt_auth_expired'], ['Unverified account', 'mt_auth_unverified']],
  mt_return_wait: [['Sample registration valid', 'mt_returning_ready'], ['Update required', 'mt_kyc_update'], ['Request expired', 'mt_auth_expired']],
  mt_document_wait: [['Document matched', 'mt_identity_match'], ['Identity mismatch', 'mt_identity_mismatch'], ['Expired document', 'mt_id_expired'], ['Unreadable document', 'mt_id_unreadable']],
  mt_scan_wait: [['Document matched', 'mt_identity_match'], ['Identity mismatch', 'mt_identity_mismatch'], ['Unreadable scan', 'mt_id_unreadable']],
  mt_kyc_check: [['Sample approval', 'mt_ready'], ['Review pending', 'mt_kyc_pending'], ['Update required', 'mt_kyc_update'], ['Rejected', 'mt_kyc_rejected']],
  mt_kyc_pending: [['Sample approval', 'mt_ready'], ['Update required', 'mt_kyc_update'], ['Rejected', 'mt_kyc_rejected']],
  mt_pay_card: [['Sample payment confirmed', 'mt_processing'], ['Declined', 'mt_payment_declined'], ['Unknown outcome', 'mt_payment_unknown']],
  mt_pay_cash: [['Sample cash confirmed', 'mt_processing'], ['Unknown outcome', 'mt_payment_unknown']],
  mt_pay_qr: [['Sample payment confirmed', 'mt_processing'], ['Unknown outcome', 'mt_payment_unknown'], ['Cancelled', 'mt_cancelled']],
  mt_processing: [['Sample delivery confirmed', 'mt_success'], ['Ready for pickup', 'mt_cash_ready'], ['Delivery failed', 'mt_transfer_failed'], ['Refund pending', 'mt_refund_pending']],
  mt_cash_ready: [['Sample collection confirmed', 'mt_success']],
  mt_track: [['Sample delivery confirmed', 'mt_success'], ['Delivery failed', 'mt_transfer_failed']],
  mt_transfer_failed: [['Refund pending', 'mt_refund_pending']],
  mt_payment_unknown: [['Sample payment confirmed', 'mt_processing'], ['No payment', 'mt_cancelled']],
  mt_cancel_wait: [['Cancellation confirmed', 'mt_cancelled'], ['Sample payment received', 'mt_processing']],
  mt_quote: [['Quote expired', 'mt_quote_expired']], mt_review: [['Quote expired', 'mt_quote_expired']],
  mt_print_receipt: [['Printer failed', 'mt_print_failed']],
};
export function mayShowLiveTransferScreen(target: string, identityVerified: boolean) {
  return liveTransferScreens.has(target) || identityVerified && ['mt_kyc_pending', 'mt_kyc_check'].includes(target);
}
export function sampleAmountMinor(value: string): number | null {
  const entered = value.trim().replace(/^AED\s*/i, '');
  if (entered.includes(',') && !/^[1-9]\d{0,2}(,\d{3})+(\.\d{1,2})?$/.test(entered)) return null;
  const raw = entered.replaceAll(',', '');
  if (!/^(0|[1-9]\d{0,4})(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return minor > 0 && minor <= 9_999_999 ? minor : null;
}
export function sampleTransferAmounts(minor: number) {
  if (!Number.isSafeInteger(minor) || minor < 1 || minor > 9_999_999) throw new Error('Invalid sample amount');
  const money = (amount: number, currency = 'AED') => `${currency} ${(amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return { send: money(minor), fee: money(1000), total: money(minor + 1000), receive: money(Math.round(minor * 45 / 2), 'INR') };
}
