import { createElement, type ReactNode, type KeyboardEvent } from 'react';
import design from './transferDesign.json';
type Attributes = Record<string, string | number | boolean>;
type VectorNode = [string, Attributes, VectorNode[] | string | null];
export type TransferScreen = keyof typeof design.screens;
export const transferInventory = design.inventory;
export const isTransferScreen = (value: string): value is TransferScreen => Object.hasOwn(design.screens, value);
interface Props {
  screen: TransferScreen; preview: boolean; busy: boolean;
  values: Record<string, string>; pairs: Record<string, string>; amounts: Record<string, string>; quoteSeconds: number;
  onNavigate: (target: string, label: string) => void; onEdit: (field: string, label: string) => void;
}
export function TransferStage(props: Props) {
  function render(node: VectorNode, key: number): ReactNode {
    const [tag, original, children] = node;
    const attributes: Attributes = { ...original };
    const target = String(attributes['data-go'] ?? ''), action = String(attributes['data-action'] ?? '');
    const label = String(attributes['aria-label'] ?? '');
    let text = typeof children === 'string' ? children : null;
    const field = String(attributes['data-value'] ?? ''), pair = String(attributes['data-pair-value'] ?? '');
    const amount = String(attributes['data-money'] ?? '');
    if (field && props.values[field] !== undefined) {
      const value = props.values[field]; attributes['aria-label'] = value;
      text = value.length > 58 ? value.slice(0, 55) + '…' : value;
    }
    if (pair && props.pairs[pair] !== undefined) {
      const value = props.pairs[pair]; attributes['aria-label'] = value;
      text = value.length > 30 ? value.slice(0, 27) + '…' : value;
    }
    if (amount && props.amounts[amount]) text = props.amounts[amount];
    if (text?.startsWith('Total payable')) text = `Total payable • ${props.amounts.total}`;
    if (text?.startsWith('For A. Recipient')) text = `For ${props.values.recipient_name || 'A. Recipient'}`;
    if (props.screen.startsWith('mt_pay_') && text && /^AED [\d,.]+$/.test(text)) text = props.amounts.total;
    if (text?.startsWith('Use the supported payment request to pay')) text = text.replace(/AED [\d,.]+/, props.amounts.total);
    if (text && /^Quote (valid|time remaining)/.test(text)) text = text.replace(/\d{2}:\d{2}/,
      `${String(Math.floor(props.quoteSeconds / 60)).padStart(2, '0')}:${String(props.quoteSeconds % 60).padStart(2, '0')}`);
    if (!props.preview) {
      const liveCopy: Record<string, string> = {
        'Your registration has been saved. You can sign in again to check the result. If': 'Your UAE PASS identity check is complete. Additional documents are still needed.',
        'the review needs more information, we will show what to do next.': 'No registration has been approved. Payments and transfers remain disabled.',
        'Any submitted registration, payment or transfer stays recorded. Keep your': 'This identity sandbox has not created a payment or money transfer.',
        'reference so you can sign in and check it later.': 'End session to clear your customer session and sign out of UAE PASS.',
        'kiosk. A recorded transaction can be checked after you sign in again.': 'kiosk. No payment or money transfer has been created.',
      };
      if (text && liveCopy[text]) text = liveCopy[text];
      if (pair) { text = pair === 'Registration' ? 'Pending approval' : 'Not provided'; attributes['aria-label'] = text; }
      if (text?.includes('Sample Customer')) text = text.replaceAll('Sample Customer', 'Customer');
      if (text?.includes('NK-TR-000241')) text = 'No transfer has been created';
      if (text === 'Continuing records your agreement to the service registration notice.') text = 'Registration consent will be requested when this service is enabled.';
      if (props.screen === 'mt_kyc_pending') {
        if (tag === 'svg') attributes['aria-label'] = 'UAE PASS identity verified; KYC pending';
        if (text === 'Your registration is under review') text = 'Your identity is verified';
      }
    }
    const interactive = Boolean(target || action);
    if (interactive && props.busy) { attributes['aria-disabled'] = true; attributes.tabIndex = -1; }
    const activate = () => {
      if (props.busy) return;
      if (target) props.onNavigate(target, label);
      else if (action.startsWith('edit:')) props.onEdit(action.slice(5), label);
    };
    return createElement(tag, { ...attributes, key, ...(interactive && {
      onClick: activate, onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
      },
    }) }, Array.isArray(children) ? children.map((child, index) => render(child, index)) : text);
  }
  return render(design.screens[props.screen] as unknown as VectorNode, 0);
}
